import XCTest
@testable import KinGuardCore

final class CodingTests: XCTestCase {
    let decoder = KGJSON.makeDecoder()
    let encoder = KGJSON.makeEncoder()

    let policyJSON = """
    {
      "childId": "6f1c2b6e-0a8e-4c8e-9b1e-1f1f1f1f1f1f",
      "version": 7,
      "updatedAt": "2026-12-04T10:15:30.123Z",
      "paused": false,
      "dailyBudgetMinutes": 120,
      "schedules": [
        {"id": "s1", "name": "Bedtime", "days": [0,1,2,3,4], "start": "21:00", "end": "07:00", "mode": "block_all"},
        {"id": "s2", "name": "Future", "days": [6], "start": "10:00", "end": "11:00", "mode": "something_new"}
      ],
      "appRules": [
        {"appId": "com.google.ios.youtube", "platform": "ios", "action": "limit", "dailyLimitMinutes": 30},
        {"appId": "com.roblox.client", "platform": "android", "action": "block", "requiresApproval": true},
        {"appId": "x", "platform": "playstation", "action": "teleport"}
      ],
      "web": {"blockedCategories": ["adult","gambling"], "allowDomains": [], "blockDomains": ["example.com"],
              "safeSearch": true, "youtubeRestricted": false, "blockVpnAndProxyApps": true},
      "location": {"enabled": true, "geofences": [
        {"id": "g1", "name": "School", "lat": 40.7, "lng": -74.0, "radiusMeters": 150, "notifyOn": ["enter","exit"]}
      ]},
      "bonusMinutesToday": 15
    }
    """

    func testDecodePolicy() throws {
        let p = try decoder.decode(Policy.self, from: Data(policyJSON.utf8))
        XCTAssertEqual(p.version, 7)
        XCTAssertEqual(p.updatedAt, ISO8601.date(from: "2026-12-04T10:15:30.123Z"))
        XCTAssertNil(p.pausedUntil)
        XCTAssertEqual(p.schedules[0].mode, .blockAll)
        XCTAssertEqual(p.schedules[1].mode, .blockAll, "unknown modes fail safe to block_all")
        XCTAssertEqual(p.appRules[0].dailyLimitMinutes, 30)
        XCTAssertEqual(p.appRules[1].requiresApproval, true)
        XCTAssertEqual(p.appRules[2].platform, .unknown)
        XCTAssertEqual(p.appRules[2].action, .unknown)
        XCTAssertEqual(p.web.knownCategories, [.adult, .gambling])
        XCTAssertEqual(p.location.geofences.first?.notifyOn, [.enter, .exit])
        XCTAssertEqual(p.bonusMinutesToday, 15)
    }

    func testPolicyDefaultsForMissingCollections() throws {
        let minimal = #"{"childId":"c","version":1,"updatedAt":"2026-12-04T10:15:30Z","paused":true,"pausedUntil":"2026-12-04T11:00:00Z"}"#
        let p = try decoder.decode(Policy.self, from: Data(minimal.utf8))
        XCTAssertTrue(p.schedules.isEmpty)
        XCTAssertEqual(p.web, WebPolicy())
        XCTAssertEqual(p.pausedUntil, ISO8601.date(from: "2026-12-04T11:00:00Z"))
    }

    func testPolicyRoundTrip() throws {
        let p = try decoder.decode(Policy.self, from: Data(policyJSON.utf8))
        let again = try decoder.decode(Policy.self, from: encoder.encode(p))
        XCTAssertEqual(p, again)
    }

    func testEventEncodingMatchesContract() throws {
        let date = ISO8601.date(from: "2026-12-04T10:00:00Z")!
        let e = Event(id: "e1", deviceId: "d1", occurredAt: date,
                      payload: .request(RequestData(kind: .moreTime, minutes: 15)))
        let json = try JSONSerialization.jsonObject(with: encoder.encode(e)) as! [String: Any]
        XCTAssertEqual(json["type"] as? String, "request")
        XCTAssertEqual(json["occurredAt"] as? String, "2026-12-04T10:00:00.000Z")
        let data = json["data"] as! [String: Any]
        XCTAssertEqual(data["kind"] as? String, "more_time")
        XCTAssertEqual(data["minutes"] as? Int, 15)
        XCTAssertNil(data["target"], "nil optionals are omitted")
    }

    func testAllEventTypesRoundTrip() throws {
        let payloads: [EventPayload] = [
            .heartbeat(HeartbeatData(batteryPct: 80, appliedPolicyVersion: 3)),
            .appUsage(AppUsageData(appId: "com.x", minutes: 30, date: "2026-12-04")),
            .location(LocationData(lat: 1, lng: 2, accuracyMeters: 10)),
            .geofence(GeofenceEventData(geofenceId: "g", transition: .exit)),
            .tamper(TamperData(kind: .permissionRevoked, detail: "familycontrols")),
            .policyApplied(PolicyAppliedData(version: 9)),
            .request(RequestData(kind: .unblockApp, target: "com.x", message: "pls")),
        ]
        for p in payloads {
            let e = Event(deviceId: "d", occurredAt: ISO8601.date(from: "2026-12-04T10:00:00.250Z")!, payload: p)
            XCTAssertEqual(try decoder.decode(Event.self, from: encoder.encode(e)), e)
        }
    }

    func testDecodeCommands() throws {
        let lock = #"{"id":"c1","type":"lock_now","issuedAt":"2026-12-04T10:00:00Z","data":{"until":"2026-12-04T11:00:00Z"}}"#
        XCTAssertEqual(try decoder.decode(Command.self, from: Data(lock.utf8)).payload, .lockNow(until: ISO8601.date(from: "2026-12-04T11:00:00Z")))

        let unlock = #"{"id":"c2","type":"unlock","issuedAt":"2026-12-04T10:00:00Z","data":{}}"#
        XCTAssertEqual(try decoder.decode(Command.self, from: Data(unlock.utf8)).payload, .unlock)

        let answer = #"{"id":"c3","type":"request_answer","issuedAt":"2026-12-04T10:00:00Z","data":{"requestId":"r","approved":true,"minutes":10}}"#
        XCTAssertEqual(try decoder.decode(Command.self, from: Data(answer.utf8)).payload,
                       .requestAnswer(RequestAnswerData(requestId: "r", approved: true, minutes: 10)))

        let update = #"{"id":"c4","type":"policy_update","issuedAt":"2026-12-04T10:00:00Z","data":{"policy":\#(policyJSON)}}"#
        guard case .policyUpdate(let p) = try decoder.decode(Command.self, from: Data(update.utf8)).payload else { return XCTFail() }
        XCTAssertEqual(p.version, 7)

        let future = #"{"id":"c5","type":"self_destruct","issuedAt":"2026-12-04T10:00:00Z","data":{"x":1}}"#
        XCTAssertEqual(try decoder.decode(Command.self, from: Data(future.utf8)).payload,
                       .unknown(type: "self_destruct", data: .object(["x": .number(1)])))
    }

    func testAckWireFormat() throws {
        XCTAssertEqual(String(decoding: try encoder.encode(CommandAck(commandId: "abc")), as: UTF8.self), #"{"commandId":"abc"}"#)
    }

    func testPairResponse() throws {
        let json = #"{"deviceId":"d","deviceToken":"t","childId":"c","policy":\#(policyJSON)}"#
        let r = try decoder.decode(PairResponse.self, from: Data(json.utf8))
        XCTAssertEqual(r.deviceToken, "t")
    }

    func testAgentStateRoundTrip() throws {
        var s = TestSupport.state(try decoder.decode(Policy.self, from: Data(policyJSON.utf8)))
        s.grants = [Grant(id: "g", kind: .unblockRule(ruleKey: "app:x"), grantedAt: Date(timeIntervalSince1970: 1000), expiresAt: Date(timeIntervalSince1970: 2000))]
        s.lastPlan = ShieldPlanner(calendar: TestSupport.calendar()).plan(state: s, now: Date(timeIntervalSince1970: 1500), availableTokenKeys: ["app:x"])
        s.recordThreshold(.rule("app:x"), minutes: 10, dayKey: "1970-01-01")
        XCTAssertEqual(try decoder.decode(AgentState.self, from: encoder.encode(s)), s)
    }
}
