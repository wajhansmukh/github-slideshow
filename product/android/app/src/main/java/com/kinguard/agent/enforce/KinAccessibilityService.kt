package com.kinguard.agent.enforce

import android.accessibilityservice.AccessibilityService
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import com.kinguard.agent.KinGuardApp
import com.kinguard.core.policy.Decision
import java.time.ZoneId

/**
 * Foreground-app detection + block screen.
 *
 * Privacy scope (Play Accessibility policy): only TYPE_WINDOW_STATE_CHANGED is subscribed and
 * only `packageName`/`className` of the event are read. canRetrieveWindowContent=false, so the
 * service cannot read text, input fields or messages. The only action it performs is drawing
 * the block overlay and, when the child taps "Go to home screen", GLOBAL_ACTION_HOME.
 */
class KinAccessibilityService : AccessibilityService() {
    private val main = Handler(Looper.getMainLooper())
    private var overlay: BlockOverlay? = null

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        overlay = BlockOverlay(this)
        KinGuardApp.graph.enforcer.evaluate(refreshUsage = true)
        KinGuardApp.graph.enforcer.checkProtections()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        if (event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        KinGuardApp.graph.enforcer.onForeground(event.packageName?.toString(), event.className?.toString())
    }

    override fun onInterrupt() = Unit

    override fun onDestroy() {
        instance = null
        overlay?.hide()
        overlay = null
        // Disabling the service is reported by the protection check as permission_revoked.
        KinGuardApp.graph.enforcer.checkProtections()
        super.onDestroy()
    }

    fun goHome() { performGlobalAction(GLOBAL_ACTION_HOME) }

    companion object {
        @Volatile private var instance: KinAccessibilityService? = null

        val isRunning: Boolean get() = instance != null

        fun showBlock(d: Decision.Block, app: String?, zone: ZoneId) {
            val s = instance ?: return
            s.main.post { s.overlay?.show(d, app, zone) }
        }

        fun hideBlock() {
            val s = instance ?: return
            s.main.post { s.overlay?.hide() }
        }
    }
}
