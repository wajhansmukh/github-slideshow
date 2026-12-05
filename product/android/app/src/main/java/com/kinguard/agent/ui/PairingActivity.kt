package com.kinguard.agent.ui

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.edit
import androidx.lifecycle.lifecycleScope
import com.google.android.material.button.MaterialButton
import com.google.android.material.textfield.TextInputEditText
import com.kinguard.agent.BuildConfig
import com.kinguard.agent.KinGuardApp
import com.kinguard.agent.R
import com.kinguard.agent.net.ApiResult
import com.kinguard.core.model.PairRequest
import kotlinx.coroutines.launch

/** Code entry -> POST /v1/devices/pair. Prefilled from the provisioning QR if present. */
class PairingActivity : AppCompatActivity() {
    private val g get() = KinGuardApp.graph

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_pairing)
        val code = requireViewById<TextInputEditText>(R.id.code)
        val error = requireViewById<TextView>(R.id.error)
        val progress = requireViewById<ProgressBar>(R.id.progress)
        val connect = requireViewById<MaterialButton>(R.id.connect)

        val sp = getSharedPreferences("agent", MODE_PRIVATE)
        sp.getString("pendingPairingCode", null)?.let { code.setText(it) }

        connect.setOnClickListener {
            val c = code.text?.toString().orEmpty().uppercase().replace(Regex("[\\s-]"), "")
            if (c.length != 8) { error.setText(R.string.pair_invalid); error.visibility = View.VISIBLE; return@setOnClickListener }
            error.visibility = View.GONE
            progress.visibility = View.VISIBLE
            connect.isEnabled = false
            lifecycleScope.launch {
                val r = g.api.pair(PairRequest(c, g.platform, "${Build.MANUFACTURER} ${Build.MODEL}", Build.VERSION.RELEASE, BuildConfig.VERSION_NAME))
                progress.visibility = View.GONE
                connect.isEnabled = true
                when (r) {
                    is ApiResult.Ok -> {
                        g.agent.onPaired(r.value)
                        sp.edit { remove("pendingPairingCode") }
                        Toast.makeText(this@PairingActivity, getString(R.string.pair_success, r.value.childDisplayName ?: ""), Toast.LENGTH_LONG).show()
                        startActivity(Intent(this@PairingActivity, PermissionsActivity::class.java))
                        finish()
                    }
                    is ApiResult.Rejected, ApiResult.Unauthorized -> { error.setText(R.string.pair_invalid); error.visibility = View.VISIBLE }
                    is ApiResult.Retryable -> { error.setText(R.string.pair_network); error.visibility = View.VISIBLE }
                }
            }
        }
    }
}
