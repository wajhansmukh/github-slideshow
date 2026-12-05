package com.kinguard.agent.flavor

import android.content.Context
import com.kinguard.agent.location.LocationSource
import com.kinguard.agent.location.PlatformLocationSource
import com.kinguard.agent.push.NoPush
import com.kinguard.agent.push.PushBridge

/** Fire OS: no Google Play Services. LocationManager + WebSocket only. */
class FlavorServices(context: Context) {
    val location: LocationSource = PlatformLocationSource(context)
    val push: PushBridge = NoPush
}
