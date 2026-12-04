package com.kinguard.core

import com.kinguard.core.model.AppAction
import com.kinguard.core.model.AppRule
import com.kinguard.core.model.Platform
import com.kinguard.core.model.Policy
import com.kinguard.core.model.Schedule
import com.kinguard.core.model.ScheduleMode
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

object Fx {
    val ZONE: ZoneId = ZoneId.of("America/New_York")
    const val CHILD = "6f1c1f3e-1b7a-4c51-9a55-0c2b8d0e7a11"

    /** Local wall time in [ZONE] -> Instant. 2026-12-04 is a Friday. */
    fun at(local: String): Instant = LocalDateTime.parse(local).atZone(ZONE).toInstant()

    fun policy(
        version: Long = 1,
        updatedAt: String = "2026-12-04T05:00:00Z",
        paused: Boolean = false,
        pausedUntil: String? = null,
        budget: Int? = null,
        bonus: Int = 0,
        schedules: List<Schedule> = emptyList(),
        rules: List<AppRule> = emptyList(),
    ) = Policy(
        childId = CHILD, version = version, updatedAt = updatedAt, paused = paused, pausedUntil = pausedUntil,
        dailyBudgetMinutes = budget, schedules = schedules, appRules = rules, bonusMinutesToday = bonus,
    )

    fun schedule(start: String, end: String, days: List<Int> = (0..6).toList(), mode: ScheduleMode = ScheduleMode.BLOCK_ALL, name: String = "Bedtime") =
        Schedule(id = "s-$name", name = name, days = days, start = start, end = end, mode = mode)

    fun rule(app: String, action: AppAction, limit: Int? = null, approval: Boolean? = null, platform: Platform = Platform.ANDROID) =
        AppRule(appId = app, platform = platform, action = action, dailyLimitMinutes = limit, requiresApproval = approval)
}
