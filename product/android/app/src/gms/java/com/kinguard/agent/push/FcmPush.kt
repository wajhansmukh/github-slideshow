package com.kinguard.agent.push

import android.content.Context
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.kinguard.agent.KinGuardApp
import com.kinguard.agent.net.ApiResult
import kotlinx.coroutines.launch

/**
 * OPTIONAL. Active only if the build includes google-services.json (Firebase initialised).
 * Without it this is a no-op and the WebSocket remains the only channel, which is the
 * supported configuration for personal installs.
 */
class FcmPushBridge(private val ctx: Context) : PushBridge {
    private fun firebaseReady() = FirebaseApp.getApps(ctx).isNotEmpty()

    override fun ensureRegistered() {
        if (!firebaseReady()) return
        FirebaseMessaging.getInstance().token.addOnSuccessListener { register(it) }
    }

    companion object {
        fun register(token: String) {
            val g = KinGuardApp.graph
            if (g.prefs.pushToken == token) return
            g.scope.launch {
                when (val r = g.api.registerPushToken("fcm", token)) {
                    is ApiResult.Ok -> g.prefs.pushToken = token
                    is ApiResult.Rejected -> Log.i("FCM", "push-token endpoint not available (${r.code}); WebSocket only")
                    else -> Unit
                }
            }
        }
    }
}

/** High-priority data message = "wake up": reconnect the socket; commands still arrive over WS. */
class KinMessagingService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        val g = KinGuardApp.graph
        if (!g.prefs.isPaired) return
        if (!com.kinguard.agent.service.AgentService.running) runCatching { g.agent.startAgentService() }
        g.socket.reconnectNow()
    }

    override fun onNewToken(token: String) = FcmPushBridge.register(token)
}
