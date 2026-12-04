package com.kinguard.core.util

import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeParseException

/** Injectable time source so all logic is deterministic in tests. */
fun interface TimeSource {
    fun now(): Instant
}

object SystemTimeSource : TimeSource {
    override fun now(): Instant = Instant.now()
}

object TimeUtil {
    private val HHMM = Regex("""^([01]\d|2[0-3]):([0-5]\d)$""")

    /** Parses contract "HH:MM" (24h). Returns null if malformed. "24:00" is accepted as end of day. */
    fun parseHhMm(s: String): LocalTime? {
        if (s == "24:00") return LocalTime.MAX
        val m = HHMM.matchEntire(s) ?: return null
        return LocalTime.of(m.groupValues[1].toInt(), m.groupValues[2].toInt())
    }

    fun parseInstant(s: String?): Instant? = try {
        s?.let { Instant.parse(it) }
    } catch (_: DateTimeParseException) {
        null
    }

    /** Contract day numbering: 0 = Sunday ... 6 = Saturday. */
    fun contractDay(d: DayOfWeek): Int = d.value % 7

    fun localDate(now: Instant, zone: ZoneId): LocalDate = now.atZone(zone).toLocalDate()

    fun startOfNextDay(now: Instant, zone: ZoneId): Instant =
        localDate(now, zone).plusDays(1).atStartOfDay(zone).toInstant()
}
