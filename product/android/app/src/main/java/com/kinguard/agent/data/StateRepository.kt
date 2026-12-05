package com.kinguard.agent.data

import android.content.Context
import android.util.AtomicFile
import com.kinguard.core.command.DeviceState
import com.kinguard.core.model.KinJson
import com.kinguard.core.tamper.TimeAnchor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File

/**
 * Persists [DeviceState] (policy, locks, grants, pending requests) atomically so enforcement
 * survives process death, reboot and long offline periods.
 */
class StateRepository(context: Context) {
    private val stateFile = AtomicFile(File(context.filesDir, "device_state.json"))
    private val anchorFile = AtomicFile(File(context.filesDir, "time_anchor.json"))

    private val _state = MutableStateFlow(load())
    val state: StateFlow<DeviceState> = _state.asStateFlow()

    /** Atomically transforms and persists the state; returns the new value. */
    @Synchronized
    fun update(transform: (DeviceState) -> DeviceState): DeviceState {
        val next = transform(_state.value)
        if (next != _state.value) {
            write(stateFile, KinJson.encodeToString(DeviceState.serializer(), next))
            _state.value = next
        }
        return next
    }

    @Synchronized
    fun clear() {
        stateFile.delete()
        _state.value = DeviceState()
    }

    fun loadAnchor(): TimeAnchor? = read(anchorFile)?.let {
        runCatching { KinJson.decodeFromString(TimeAnchor.serializer(), it) }.getOrNull()
    }

    fun saveAnchor(a: TimeAnchor) = write(anchorFile, KinJson.encodeToString(TimeAnchor.serializer(), a))

    private fun load(): DeviceState = read(stateFile)?.let {
        runCatching { KinJson.decodeFromString(DeviceState.serializer(), it) }.getOrNull()
    } ?: DeviceState()

    companion object {
        fun read(f: AtomicFile): String? = runCatching { String(f.readFully(), Charsets.UTF_8) }.getOrNull()

        @Synchronized
        fun write(f: AtomicFile, text: String) {
            val out = f.startWrite()
            try {
                out.write(text.toByteArray(Charsets.UTF_8))
                f.finishWrite(out)
            } catch (e: Exception) {
                f.failWrite(out)
                throw e
            }
        }
    }
}
