package com.kinguard.agent.ui

import android.content.Intent
import android.os.Bundle
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.google.android.material.button.MaterialButton
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.kinguard.agent.KinGuardApp
import com.kinguard.agent.R
import com.kinguard.agent.net.AgentSocket
import com.kinguard.core.model.RequestKind
import com.kinguard.core.policy.Decision
import com.kinguard.core.web.Domains
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch

/**
 * Child-facing home screen (visible launcher icon). Routes to onboarding until paired, then
 * shows what is shared, current status, and "ask your parent" buttons.
 */
class MainActivity : AppCompatActivity() {
    private val g get() = KinGuardApp.graph

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (route()) return
        setContentView(R.layout.activity_main)

        val status = requireViewById<TextView>(R.id.status)
        val connection = requireViewById<TextView>(R.id.connection)
        requireViewById<MaterialButton>(R.id.askTime).setOnClickListener { askTime() }
        requireViewById<MaterialButton>(R.id.askSite).setOnClickListener { askSite() }

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                combine(g.enforcer.decision, g.socket.status) { d, s -> d to s }.collect { (d, s) ->
                    status.text = when (d) {
                        is Decision.Allow -> d.remainingBudgetMinutes?.let { getString(R.string.main_status_remaining, it) }
                            ?: getString(R.string.main_status_allowed)
                        is Decision.Block -> getString(R.string.block_title)
                    }
                    connection.setText(if (s == AgentSocket.Status.CONNECTED) R.string.main_connected else R.string.main_offline)
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (!route()) g.enforcer.evaluate(refreshUsage = true)
    }

    /** Returns true if we navigated to an onboarding step instead. */
    private fun route(): Boolean {
        val next = when {
            !g.prefs.disclosureAccepted -> DisclosureActivity::class.java
            !g.prefs.isPaired -> PairingActivity::class.java
            !g.prefs.onboardingComplete -> PermissionsActivity::class.java
            else -> return false
        }
        startActivity(Intent(this, next))
        finish()
        return true
    }

    private fun askTime() {
        val options = intArrayOf(15, 30, 60)
        val labels = arrayOf(getString(R.string.minutes_15), getString(R.string.minutes_30), getString(R.string.minutes_60))
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.main_ask_time)
            .setItems(labels) { _, i ->
                g.agent.sendRequest(RequestKind.MORE_TIME, minutes = options[i])
                Toast.makeText(this, R.string.main_request_sent, Toast.LENGTH_SHORT).show()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun askSite() {
        val input = EditText(this).apply {
            hint = getString(R.string.main_ask_site_hint)
            textDirection = android.view.View.TEXT_DIRECTION_LTR // domain names are LTR in Arabic UI too
        }
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.main_ask_site)
            .setView(input)
            .setPositiveButton(R.string.send) { _, _ ->
                Domains.normalize(input.text.toString())?.let {
                    g.agent.sendRequest(RequestKind.UNBLOCK_SITE, target = it)
                    Toast.makeText(this, R.string.main_request_sent, Toast.LENGTH_SHORT).show()
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }
}
