package com.kinguard.agent

import android.app.Application
import com.kinguard.agent.service.Notifications

class KinGuardApp : Application() {
    lateinit var graph: AppGraph
        private set

    override fun onCreate() {
        super.onCreate()
        instance = this
        Notifications.createChannels(this)
        graph = AppGraph(this)
        graph.agent.onProcessStart()
    }

    companion object {
        @Volatile private var instance: KinGuardApp? = null
        val graph: AppGraph get() = checkNotNull(instance) { "Application not created" }.graph
    }
}
