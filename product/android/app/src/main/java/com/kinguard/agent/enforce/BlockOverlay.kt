package com.kinguard.agent.enforce

import com.kinguard.agent.systemService
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.PixelFormat
import android.view.Gravity
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import com.kinguard.agent.KinGuardApp
import com.kinguard.agent.R
import com.kinguard.core.model.RequestKind
import com.kinguard.core.policy.BlockReason
import com.kinguard.core.policy.Decision
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

/**
 * Full-screen block screen drawn as TYPE_ACCESSIBILITY_OVERLAY (no SYSTEM_ALERT_WINDOW needed).
 * Layout uses start/end and the app's locale, so it mirrors correctly in Arabic (RTL).
 * Always offers an emergency-call button on devices with telephony.
 */
class BlockOverlay(private val service: KinAccessibilityService) {
    private val wm = service.systemService<WindowManager>()
    private var view: View? = null
    private var shownFor: Pair<BlockReason, String?>? = null

    fun show(d: Decision.Block, app: String?, zone: ZoneId) {
        val key = d.reason to app
        val v = view ?: inflate().also { view = it }
        if (shownFor == key && v.isAttachedToWindow) return
        shownFor = key
        bind(v, d, app, zone)
        if (!v.isAttachedToWindow) wm.addView(v, params())
    }

    fun hide() {
        view?.let { if (it.isAttachedToWindow) wm.removeViewImmediate(it) }
        shownFor = null
    }

    private fun inflate(): View {
        val root = LayoutInflater.from(service).inflate(R.layout.overlay_block, null)
        // Intercept Back so the blocked app underneath cannot be reached with it.
        root.isFocusableInTouchMode = true
        root.setOnKeyListener { _, keyCode, ev ->
            if (keyCode == KeyEvent.KEYCODE_BACK && ev.action == KeyEvent.ACTION_UP) { service.goHome(); true } else keyCode == KeyEvent.KEYCODE_BACK
        }
        return root
    }

    private fun bind(v: View, d: Decision.Block, app: String?, zone: ZoneId) {
        val ctx = service
        v.requireViewById<TextView>(R.id.message).text = when (d.reason) {
            BlockReason.LOCKED -> ctx.getString(R.string.block_locked)
            BlockReason.PAUSED -> ctx.getString(R.string.block_paused)
            BlockReason.SCHEDULE_BLOCK_ALL -> ctx.getString(R.string.block_schedule, d.detail.orEmpty())
            BlockReason.SCHEDULE_ALLOW_LIST -> ctx.getString(R.string.block_allow_list, d.detail.orEmpty())
            BlockReason.APP_BLOCKED -> ctx.getString(R.string.block_app)
            BlockReason.NEEDS_APPROVAL -> ctx.getString(R.string.block_approval)
            BlockReason.APP_LIMIT_REACHED -> ctx.getString(R.string.block_app_limit)
            BlockReason.DAILY_BUDGET_REACHED -> ctx.getString(R.string.block_budget)
        }
        v.requireViewById<TextView>(R.id.until).apply {
            val until = d.until
            if (until != null) {
                val fmt = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).withLocale(ctx.resources.configuration.locales[0])
                text = ctx.getString(R.string.block_until, until.atZone(zone).format(fmt))
                visibility = View.VISIBLE
            } else visibility = View.GONE
        }

        val ask = v.requireViewById<Button>(R.id.ask)
        val agent = KinGuardApp.graph.agent
        val (label, request) = when (d.reason) {
            BlockReason.APP_BLOCKED, BlockReason.NEEDS_APPROVAL, BlockReason.SCHEDULE_ALLOW_LIST ->
                R.string.block_ask_unblock to app?.let { pkg -> fun() { agent.sendRequest(RequestKind.UNBLOCK_APP, target = pkg) } }
            BlockReason.APP_LIMIT_REACHED ->
                R.string.block_ask_more to fun() { agent.sendRequest(RequestKind.MORE_TIME, target = app, minutes = 15) }
            BlockReason.DAILY_BUDGET_REACHED ->
                R.string.block_ask_more to fun() { agent.sendRequest(RequestKind.MORE_TIME, minutes = 15) }
            // Pause / lock / bedtime: the parent decides; no request button.
            BlockReason.LOCKED, BlockReason.PAUSED, BlockReason.SCHEDULE_BLOCK_ALL -> R.string.block_ask_more to null
        }
        ask.setText(label)
        ask.isEnabled = true
        ask.visibility = if (request != null) View.VISIBLE else View.GONE
        ask.setOnClickListener {
            request?.invoke()
            ask.isEnabled = false
            ask.setText(R.string.main_request_sent)
        }

        v.requireViewById<Button>(R.id.home).setOnClickListener { service.goHome() }

        val emergency = v.requireViewById<Button>(R.id.emergency)
        val hasPhone = ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
        emergency.visibility = if (hasPhone) View.VISIBLE else View.GONE
        emergency.setOnClickListener {
            ctx.startActivity(Intent(Intent.ACTION_DIAL).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
        v.requestFocus()
    }

    private fun params() = WindowManager.LayoutParams(
        WindowManager.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
        PixelFormat.TRANSLUCENT,
    ).apply { gravity = Gravity.TOP or Gravity.START }
}
