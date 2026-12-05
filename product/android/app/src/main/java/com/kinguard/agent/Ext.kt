package com.kinguard.agent

import android.content.Context

/** Non-null system service lookup (all services used here exist on every supported device). */
inline fun <reified T : Any> Context.systemService(): T =
    checkNotNull(getSystemService(T::class.java)) { "missing system service ${T::class.java.simpleName}" }
