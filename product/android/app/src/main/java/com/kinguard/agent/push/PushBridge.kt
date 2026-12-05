package com.kinguard.agent.push

/**
 * Optional wake-up channel. The WebSocket is the primary (and for personal installs the only
 * required) command channel. gms: FCM if google-services.json is configured; fire: none
 * (Amazon Device Messaging is a future option).
 */
interface PushBridge {
    fun ensureRegistered()
}

object NoPush : PushBridge {
    override fun ensureRegistered() = Unit
}
