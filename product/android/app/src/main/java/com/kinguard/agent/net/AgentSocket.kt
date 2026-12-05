package com.kinguard.agent.net

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.util.Log
import com.kinguard.agent.AppGraph
import com.kinguard.agent.BuildConfig
import com.kinguard.core.model.Command
import com.kinguard.core.model.CommandAck
import com.kinguard.core.model.KinJson
import com.kinguard.core.queue.ExponentialBackoff
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.time.Duration

/**
 * Device WebSocket (`WS /v1/devices/ws?token=...`): receives Commands, sends ack frames.
 * Reconnects with exponential backoff + jitter (1 s .. 2 min), resets on network change.
 * OkHttp's ping interval detects half-open connections within ~25-50 s.
 */
class AgentSocket(private val g: AppGraph) {
    enum class Status { DISCONNECTED, CONNECTING, CONNECTED }

    private val _status = MutableStateFlow(Status.DISCONNECTED)
    val status: StateFlow<Status> = _status

    private val backoff = ExponentialBackoff(Duration.ofSeconds(1), Duration.ofMinutes(2))
    private var ws: WebSocket? = null
    private var reconnectJob: Job? = null
    private var wanted = false
    private var networkCallbackRegistered = false

    @Synchronized
    fun start() {
        wanted = true
        registerNetworkCallback()
        if (ws == null) connect()
    }

    @Synchronized
    fun stop() {
        wanted = false
        reconnectJob?.cancel()
        ws?.close(1000, "agent stopping")
        ws = null
        _status.value = Status.DISCONNECTED
    }

    /** Push wake-up / network regained: connect now instead of waiting for backoff. */
    @Synchronized
    fun reconnectNow() {
        if (!wanted) return
        backoff.reset()
        reconnectJob?.cancel()
        if (_status.value != Status.CONNECTED) {
            ws?.cancel(); ws = null
            connect()
        }
    }

    fun sendAck(commandId: String): Boolean =
        ws?.send(KinJson.encodeToString(CommandAck.serializer(), CommandAck(commandId))) ?: false

    @Synchronized
    private fun connect() {
        val token = g.vault.deviceToken ?: return
        _status.value = Status.CONNECTING
        // NOTE: contract v1.1 plans a one-time ws-ticket instead of the long-lived token in the URL.
        val url = "${BuildConfig.WS_BASE_URL}/v1/devices/ws".replaceFirst("ws", "http").toHttpUrl()
            .newBuilder().addQueryParameter("token", token).build()
        ws = g.http.newWebSocket(Request.Builder().url(url).build(), Listener())
    }

    private inner class Listener : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            backoff.reset()
            _status.value = Status.CONNECTED
            response.headers.getDate("Date")?.let { g.agent.onServerTime(it.time) }
            g.agent.onSocketConnected()
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            val obj = runCatching { KinJson.parseToJsonElement(text).jsonObject }.getOrNull() ?: return
            if (obj.containsKey("error")) {
                Log.w(TAG, "server error frame: $text")
                return
            }
            if (obj.containsKey("type") && obj.containsKey("id")) {
                runCatching { KinJson.decodeFromJsonElement(Command.serializer(), obj as JsonObject) }
                    .onSuccess { g.agent.onCommand(it) }
                    .onFailure { Log.w(TAG, "bad command frame", it) }
            }
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            webSocket.close(1000, null)
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = onDown(webSocket, code, null)

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) =
            onDown(webSocket, response?.code ?: -1, t)
    }

    private fun onDown(socket: WebSocket, code: Int, t: Throwable?) {
        synchronized(this) {
            if (socket !== ws) return // stale socket
            ws = null
            _status.value = Status.DISCONNECTED
        }
        // 401 on upgrade or 4001 "device revoked" close code from the backend.
        if (code == 401 || code == 4001) {
            g.agent.onUnauthorized()
            return
        }
        Log.i(TAG, "socket down code=$code ${t?.message ?: ""}")
        scheduleReconnect()
    }

    @Synchronized
    private fun scheduleReconnect() {
        if (!wanted) return
        reconnectJob?.cancel()
        val d = backoff.nextDelay()
        reconnectJob = g.scope.launch {
            delay(d.toMillis())
            synchronized(this@AgentSocket) { if (wanted && ws == null) connect() }
        }
    }

    private fun registerNetworkCallback() {
        if (networkCallbackRegistered) return
        val cm = g.context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val req = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .addCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN) // ignore our own DNS VPN
            .build()
        cm.registerNetworkCallback(req, object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) = reconnectNow()
        })
        networkCallbackRegistered = true
    }

    private companion object { const val TAG = "AgentSocket" }
}
