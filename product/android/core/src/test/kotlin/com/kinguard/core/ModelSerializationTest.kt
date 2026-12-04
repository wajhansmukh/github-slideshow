package com.kinguard.core

import com.kinguard.core.model.AppAction
import com.kinguard.core.model.Command
import com.kinguard.core.model.Event
import com.kinguard.core.model.EventData
import com.kinguard.core.model.GeofenceTransition
import com.kinguard.core.model.KinJson
import com.kinguard.core.model.PairResponse
import com.kinguard.core.model.ParsedCommand
import com.kinguard.core.model.Platform
import com.kinguard.core.model.Policy
import com.kinguard.core.model.RequestKind
import com.kinguard.core.model.ScheduleMode
import com.kinguard.core.model.TamperKind
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ModelSerializationTest {
    private val contractPolicyJson = """
        {
          "childId": "6f1c1f3e-1b7a-4c51-9a55-0c2b8d0e7a11",
          "version": 7,
          "updatedAt": "2026-12-04T18:00:00Z",
          "paused": false,
          "dailyBudgetMinutes": 120,
          "schedules": [
            {"id":"a1","name":"Bedtime","days":[0,1,2,3,4],"start":"21:00","end":"07:00","mode":"block_all"},
            {"id":"a2","name":"School","days":[1,2,3,4,5],"start":"08:00","end":"15:00","mode":"allow_list_only"}
          ],
          "appRules": [
            {"appId":"com.android.chrome","platform":"android","action":"limit","dailyLimitMinutes":30},
            {"appId":"com.tiktok","platform":"fire","action":"block","requiresApproval":true}
          ],
          "web": {"blockedCategories":["adult","gambling"],"allowDomains":["khanacademy.org"],"blockDomains":["example.bad"],
                  "safeSearch":true,"youtubeRestricted":true,"blockVpnAndProxyApps":true},
          "location": {"enabled": true, "geofences":[{"id":"g1","name":"Home","lat":40.7,"lng":-74.0,"radiusMeters":150,"notifyOn":["enter","exit"]}]},
          "bonusMinutesToday": 15,
          "someFutureField": {"nested": true}
        }
    """.trimIndent()

    @Test fun `decodes contract policy and ignores unknown fields`() {
        val p = KinJson.decodeFromString<Policy>(contractPolicyJson)
        assertEquals(7, p.version)
        assertEquals(120, p.dailyBudgetMinutes)
        assertNull(p.pausedUntil)
        assertEquals(ScheduleMode.BLOCK_ALL, p.schedules[0].mode)
        assertEquals(ScheduleMode.ALLOW_LIST_ONLY, p.schedules[1].mode)
        assertEquals(AppAction.LIMIT, p.appRules[0].action)
        assertEquals(Platform.FIRE, p.appRules[1].platform)
        assertEquals(true, p.appRules[1].requiresApproval)
        assertTrue(p.web.safeSearch && p.web.youtubeRestricted && p.web.blockVpnAndProxyApps)
        assertEquals(listOf(GeofenceTransition.ENTER, GeofenceTransition.EXIT), p.location.geofences[0].notifyOn)
        assertEquals(15, p.bonusMinutesToday)
    }

    @Test fun `round trips and omits null optionals`() {
        val p = KinJson.decodeFromString<Policy>(contractPolicyJson)
        val encoded = KinJson.encodeToString(Policy.serializer(), p)
        assertFalse(encoded.contains("pausedUntil"), "explicitNulls=false must drop null optionals")
        assertEquals(p, KinJson.decodeFromString<Policy>(encoded))
        assertTrue(encoded.contains("\"mode\":\"allow_list_only\""))
    }

    @Test fun `minimal policy uses defaults`() {
        val p = KinJson.decodeFromString<Policy>("""{"childId":"c","version":1,"updatedAt":"2026-12-04T00:00:00Z"}""")
        assertFalse(p.paused)
        assertTrue(p.schedules.isEmpty())
        assertFalse(p.web.safeSearch)
        assertEquals(0, p.bonusMinutesToday)
    }

    @Test fun `pair response decodes`() {
        val r = KinJson.decodeFromString<PairResponse>(
            """{"deviceId":"d","deviceToken":"t","childId":"c","policy":$contractPolicyJson}""",
        )
        assertEquals("d", r.deviceId)
        assertEquals(7, r.policy.version)
    }

    @Test fun `events encode with contract type strings and snake_case enums`() {
        val e = Event.of("e1", "d1", "2026-12-04T18:00:00Z", EventData.Tamper(TamperKind.CLOCK_CHANGED, "x"))
        assertEquals("tamper", e.type)
        val json = KinJson.encodeToJsonElement(Event.serializer(), e).jsonObject
        assertEquals("clock_changed", json["data"]!!.jsonObject["kind"]!!.jsonPrimitive.content)

        val r = Event.of("e2", "d1", "2026-12-04T18:00:00Z", EventData.Request(RequestKind.MORE_TIME, minutes = 30))
        assertEquals("more_time", r.data["kind"]!!.jsonPrimitive.content)
        assertEquals(30, r.data["minutes"]!!.jsonPrimitive.int)
        assertFalse("target" in r.data)

        val w = Event.of("e3", "d1", "2026-12-04T18:00:00Z", EventData.WebVisit("example.com", null, true))
        assertEquals(setOf("domain", "blocked"), w.data.keys)
    }

    @Test fun `commands parse into typed variants`() {
        fun cmd(type: String, data: String) = KinJson.decodeFromString<Command>(
            """{"id":"c1","type":"$type","issuedAt":"2026-12-04T18:00:00Z","data":$data}""",
        )
        assertIs<ParsedCommand.PolicyUpdate>(ParsedCommand.parse(cmd("policy_update", """{"policy":$contractPolicyJson}""")))
        assertEquals("2026-12-04T19:00:00Z", (ParsedCommand.parse(cmd("lock_now", """{"until":"2026-12-04T19:00:00Z"}""")) as ParsedCommand.LockNow).until)
        assertNull((ParsedCommand.parse(cmd("lock_now", "{}")) as ParsedCommand.LockNow).until)
        assertIs<ParsedCommand.Unlock>(ParsedCommand.parse(cmd("unlock", "{}")))
        assertIs<ParsedCommand.LocateNow>(ParsedCommand.parse(cmd("locate_now", "{}")))
        val ra = ParsedCommand.parse(cmd("request_answer", """{"requestId":"r1","approved":true,"minutes":20}""")) as ParsedCommand.RequestAnswer
        assertEquals(20, ra.data.minutes)
        assertIs<ParsedCommand.Unknown>(ParsedCommand.parse(cmd("self_destruct", "{}")))
        assertIs<ParsedCommand.Malformed>(ParsedCommand.parse(cmd("policy_update", """{"policy":{"version":"x"}}""")))
        // data omitted entirely
        val noData = KinJson.decodeFromString<Command>("""{"id":"c2","type":"unlock","issuedAt":"2026-12-04T18:00:00Z"}""")
        assertIs<ParsedCommand.Unlock>(ParsedCommand.parse(noData))
    }
}
