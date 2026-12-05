package com.kinguard.agent.ui

import android.content.Intent
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import com.google.android.material.button.MaterialButton
import com.google.android.material.checkbox.MaterialCheckBox
import com.kinguard.agent.KinGuardApp
import com.kinguard.agent.R

/**
 * First screen: plain-language disclosure of everything KinGuard does and does not do,
 * shown to the child before anything is collected. Requires an affirmative action and a
 * confirmation that a parent is present.
 */
class DisclosureActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_disclosure)
        val accept = requireViewById<MaterialButton>(R.id.accept)
        requireViewById<MaterialCheckBox>(R.id.parentPresent).setOnCheckedChangeListener { _, checked -> accept.isEnabled = checked }
        accept.setOnClickListener {
            KinGuardApp.graph.prefs.disclosureAccepted = true
            startActivity(Intent(this, PairingActivity::class.java))
            finish()
        }
        requireViewById<MaterialButton>(R.id.decline).setOnClickListener { finish() }
    }
}
