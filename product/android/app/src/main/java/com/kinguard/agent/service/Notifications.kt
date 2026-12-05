package com.kinguard.agent.service

import com.kinguard.agent.systemService
import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.kinguard.agent.R
import com.kinguard.agent.ui.MainActivity

object Notifications {
    const val CHANNEL_STATUS = "status"
    const val CHANNEL_ALERTS = "alerts"
    const val ID_STATUS = 1
    private const val ID_MINUTES = 2
    private const val ID_REQUEST = 3
    private const val ID_UNPAIRED = 4

    fun createChannels(ctx: Context) {
        val nm = ctx.systemService<NotificationManager>()
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_STATUS, ctx.getString(R.string.channel_status), NotificationManager.IMPORTANCE_LOW).apply {
                setShowBadge(false)
            },
        )
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ALERTS, ctx.getString(R.string.channel_alerts), NotificationManager.IMPORTANCE_DEFAULT),
        )
    }

    private fun openApp(ctx: Context): PendingIntent = PendingIntent.getActivity(
        ctx, 0, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    /** The persistent disclosure notification required for monitoring apps. Ongoing, never hidden. */
    fun status(ctx: Context, locked: Boolean = false): Notification =
        NotificationCompat.Builder(ctx, CHANNEL_STATUS)
            .setSmallIcon(R.drawable.ic_shield)
            .setContentTitle(ctx.getString(R.string.notif_title))
            .setContentText(ctx.getString(if (locked) R.string.notif_text_locked else R.string.notif_text))
            .setStyle(NotificationCompat.BigTextStyle().bigText(ctx.getString(if (locked) R.string.notif_text_locked else R.string.notif_text)))
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openApp(ctx))
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()

    fun minutesLeft(ctx: Context, minutes: Int) =
        post(ctx, ID_MINUTES, alert(ctx, ctx.getString(R.string.notif_minutes_left, minutes)))

    fun requestAnswered(ctx: Context, approved: Boolean) =
        post(ctx, ID_REQUEST, alert(ctx, ctx.getString(if (approved) R.string.notif_request_approved else R.string.notif_request_denied)))

    /** Shown after release / revocation: monitoring is fully removed and the app can be uninstalled. */
    fun monitoringRemoved(ctx: Context) {
        NotificationManagerCompat.from(ctx).cancel(ID_STATUS)
        post(ctx, ID_UNPAIRED, alert(ctx, ctx.getString(R.string.notif_unpaired)))
    }

    private fun alert(ctx: Context, text: String) = NotificationCompat.Builder(ctx, CHANNEL_ALERTS)
        .setSmallIcon(R.drawable.ic_shield)
        .setContentTitle(ctx.getString(R.string.app_name))
        .setContentText(text)
        .setAutoCancel(true)
        .setContentIntent(openApp(ctx))
        .build()

    private fun post(ctx: Context, id: Int, n: Notification) {
        if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
            android.os.Build.VERSION.SDK_INT >= 33
        ) return
        NotificationManagerCompat.from(ctx).notify(id, n)
    }
}
