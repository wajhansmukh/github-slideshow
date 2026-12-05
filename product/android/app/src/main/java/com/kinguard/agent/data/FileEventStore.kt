package com.kinguard.agent.data

import android.util.AtomicFile
import com.kinguard.core.model.Event
import com.kinguard.core.model.KinJson
import com.kinguard.core.queue.EventStore
import kotlinx.serialization.builtins.ListSerializer
import java.io.File

/** JSON-file backed queue storage (bounded by EventQueue capacity, so a file is enough). */
class FileEventStore(file: File) : EventStore {
    private val f = AtomicFile(file)
    private val ser = ListSerializer(Event.serializer())

    override fun load(): List<Event> =
        StateRepository.read(f)?.let { runCatching { KinJson.decodeFromString(ser, it) }.getOrNull() } ?: emptyList()

    override fun save(events: List<Event>) = StateRepository.write(f, KinJson.encodeToString(ser, events))
}
