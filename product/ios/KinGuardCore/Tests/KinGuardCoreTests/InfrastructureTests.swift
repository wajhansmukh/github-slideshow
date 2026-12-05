import XCTest
@testable import KinGuardCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

final class BackoffTests: XCTestCase {
    func testExponentialGrowthAndCap() {
        let b = Backoff(initial: 1, maximum: 60, multiplier: 2, jitter: 0)
        XCTAssertEqual(b.delay(forAttempt: 0, random: 0.5), 1)
        XCTAssertEqual(b.delay(forAttempt: 1, random: 0.5), 2)
        XCTAssertEqual(b.delay(forAttempt: 5, random: 0.5), 32)
        XCTAssertEqual(b.delay(forAttempt: 6, random: 0.5), 60)
        XCTAssertEqual(b.delay(forAttempt: 1000, random: 0.5), 60)
    }

    func testJitterBounds() {
        let b = Backoff(initial: 10, maximum: 600, multiplier: 2, jitter: 0.2)
        XCTAssertEqual(b.delay(forAttempt: 0, random: 0), 8, accuracy: 0.0001)
        XCTAssertEqual(b.delay(forAttempt: 0, random: 1), 12, accuracy: 0.0001)
        XCTAssertEqual(b.delay(forAttempt: 0, random: 0.5), 10, accuracy: 0.0001)
    }
}

final class EventSpoolTests: XCTestCase {
    var dir: URL!

    override func setUp() {
        dir = FileManager.default.temporaryDirectory.appendingPathComponent("spool-\(UUID().uuidString)")
    }

    override func tearDown() { try? FileManager.default.removeItem(at: dir) }

    func event(_ t: TimeInterval, _ payload: EventPayload = .policyApplied(PolicyAppliedData(version: 1))) -> Event {
        Event(deviceId: "d", occurredAt: Date(timeIntervalSince1970: t), payload: payload)
    }

    func testFIFOOrderAndFlush() async throws {
        let spool = EventSpool(directory: dir)
        let events = [event(3), event(1), event(2)]
        for e in events { try spool.enqueue(e) }
        XCTAssertEqual(spool.peek(limit: 10).map(\.event.occurredAt.timeIntervalSince1970), [1, 2, 3])

        var uploaded: [[Event]] = []
        let result = await spool.flush(batchSize: 2) { batch in uploaded.append(batch); return batch.count }
        XCTAssertEqual(result, .flushed(sent: 3, remaining: 0))
        XCTAssertEqual(uploaded.map(\.count), [2, 1])
        XCTAssertEqual(spool.count, 0)
    }

    func testRetryableErrorKeepsEvents() async throws {
        let spool = EventSpool(directory: dir)
        try spool.enqueue(event(1))
        let result = await spool.flush { _ in throw APIError.http(status: 503, body: "") }
        XCTAssertEqual(result, .retryLater(sent: 0, error: .http(status: 503, body: "")))
        XCTAssertEqual(spool.count, 1)
    }

    func testUnauthorizedKeepsEvents() async throws {
        let spool = EventSpool(directory: dir)
        try spool.enqueue(event(1))
        let result = await spool.flush { _ in throw APIError.unauthorized }
        XCTAssertEqual(result, .unauthorized(sent: 0))
        XCTAssertEqual(spool.count, 1)
    }

    func testBadRequestDropsBatch() async throws {
        let spool = EventSpool(directory: dir)
        try spool.enqueue(event(1))
        let result = await spool.flush { _ in throw APIError.http(status: 400, body: "bad") }
        XCTAssertEqual(result, .flushed(sent: 0, remaining: 0))
        XCTAssertEqual(spool.count, 0)
    }

    func testOverflowDropsLowPriorityFirst() throws {
        let spool = EventSpool(directory: dir, maxEvents: 3)
        try spool.enqueue(event(1, .heartbeat(HeartbeatData(batteryPct: 50, appliedPolicyVersion: 1))))
        try spool.enqueue(event(2, .tamper(TamperData(kind: .clockChanged))))
        try spool.enqueue(event(3, .location(LocationData(lat: 0, lng: 0, accuracyMeters: 5))))
        try spool.enqueue(event(4, .request(RequestData(kind: .moreTime))))
        let types = spool.peek(limit: 10).map(\.event.type)
        XCTAssertEqual(types, ["tamper", "location", "request"])
    }
}

final class GeofencePlannerTests: XCTestCase {
    let fences = [
        Geofence(id: "far", name: "Grandma", lat: 41.0, lng: -74.0, radiusMeters: 50, notifyOn: [.enter]),
        Geofence(id: "near", name: "School", lat: 40.71, lng: -74.0, radiusMeters: 200, notifyOn: [.enter, .exit]),
        Geofence(id: "silent", name: "X", lat: 40.7, lng: -74.0, radiusMeters: 200, notifyOn: []),
    ]

    func testDisabledReturnsNothing() {
        XCTAssertTrue(GeofencePlanner.regions(for: LocationPolicy(enabled: false, geofences: fences), near: nil, maxRadius: 1000).isEmpty)
    }

    func testNearestFirstClampedAndLimited() {
        let regions = GeofencePlanner.regions(for: LocationPolicy(enabled: true, geofences: fences),
                                              near: Coordinate(lat: 40.7, lng: -74.0), maxRadius: 1000, limit: 1)
        XCTAssertEqual(regions.map(\.identifier), ["kg.geo.near"])
        XCTAssertTrue(regions[0].notifyOnExit)

        let all = GeofencePlanner.regions(for: LocationPolicy(enabled: true, geofences: fences), near: nil, maxRadius: 1000)
        XCTAssertEqual(all.first { $0.identifier == "kg.geo.far" }?.radiusMeters, GeofencePlanner.minimumRadius)
        XCTAssertNil(all.first { $0.identifier == "kg.geo.silent" })
        XCTAssertEqual(GeofencePlanner.geofenceId(fromRegionIdentifier: "kg.geo.near"), "near")
    }

    func testDistance() {
        // ~1.11 km per 0.01 degree latitude
        XCTAssertEqual(Coordinate(lat: 40.7, lng: -74).distance(to: Coordinate(lat: 40.71, lng: -74)), 1112, accuracy: 5)
    }
}

final class NamingAndMessagingTests: XCTestCase {
    func testActivityNamesRoundTrip() {
        for n in [ActivityName.daily, .wake, .schedule(id: "abc-123")] {
            XCTAssertEqual(ActivityName(rawValue: n.rawValue), n)
        }
        for e in [ActivityEventName.budget, .budgetWarning, .limit(ruleKey: "app:com.x.y")] {
            XCTAssertEqual(ActivityEventName(rawValue: e.rawValue), e)
        }
        XCTAssertNil(ActivityName(rawValue: "other"))
        XCTAssertEqual(RuleKey.appId(fromRuleKey: "app:com.x"), "com.x")
    }

    func testShieldCopy() {
        var plan = ShieldPlan.empty
        plan.reasons = [.paused(until: nil)]
        XCTAssertEqual(ShieldMessaging.copy(for: plan, appName: "Game", requestPending: false).title, "Device paused")
        XCTAssertFalse(ShieldMessaging.copy(for: plan, appName: "Game", requestPending: false).canAskForMoreTime)

        plan.reasons = [.budgetExhausted(minutes: 60)]
        let c = ShieldMessaging.copy(for: plan, appName: "Game", requestPending: true)
        XCTAssertEqual(c.title, "Screen time is up")
        XCTAssertFalse(c.canAskForMoreTime)
        XCTAssertTrue(c.subtitle.contains("Request sent"))
    }
}

final class APIClientTests: XCTestCase {
    final class MockTransport: HTTPTransport, @unchecked Sendable {
        var lastRequest: URLRequest?
        var status = 200
        var body = Data()
        func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
            lastRequest = request
            return (body, HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!)
        }
    }

    func testPostEventsBuildsAuthorizedRequest() async throws {
        let t = MockTransport()
        t.body = Data(#"{"accepted":1}"#.utf8)
        let client = KinGuardAPIClient(config: APIConfiguration(baseURL: URL(string: "https://api.example.com")!), transport: t) { "tok" }
        let n = try await client.postEvents([Event(deviceId: "d", payload: .policyApplied(PolicyAppliedData(version: 1)))])
        XCTAssertEqual(n, 1)
        XCTAssertEqual(t.lastRequest?.url?.absoluteString, "https://api.example.com/v1/devices/events")
        XCTAssertEqual(t.lastRequest?.value(forHTTPHeaderField: "Authorization"), "Bearer tok")
        XCTAssertEqual(t.lastRequest?.httpMethod, "POST")
    }

    func testUnauthorizedMapsToError() async {
        let t = MockTransport()
        t.status = 401
        let client = KinGuardAPIClient(config: APIConfiguration(baseURL: URL(string: "https://api.example.com")!), transport: t) { "tok" }
        do { _ = try await client.fetchPolicy(); XCTFail() } catch { XCTAssertEqual(error as? APIError, .unauthorized) }
    }

    func testNotPairedWithoutToken() async {
        let client = KinGuardAPIClient(config: APIConfiguration(baseURL: URL(string: "https://api.example.com")!), transport: MockTransport()) { nil }
        do { _ = try await client.fetchPolicy(); XCTFail() } catch { XCTAssertEqual(error as? APIError, .notPaired) }
    }

    func testWebSocketURL() async {
        let ws = DeviceWebSocketClient(config: APIConfiguration(baseURL: URL(string: "https://api.example.com")!)) { "a b" }
        let url = await ws.makeURL(token: "a b")
        XCTAssertEqual(url.absoluteString, "wss://api.example.com/v1/devices/ws?token=a%20b")
    }
}

final class ChildTimeZoneTests: XCTestCase {
    func testResolutionOrderAndFallback() {
        XCTAssertEqual(ChildTimeZone.resolve("Europe/London", "Asia/Tokyo").identifier, "Europe/London")
        XCTAssertEqual(ChildTimeZone.resolve(nil, "Asia/Tokyo").identifier, "Asia/Tokyo")
        XCTAssertEqual(ChildTimeZone.resolve("Not/AZone", nil).identifier, "Asia/Dubai")
        XCTAssertEqual(ChildTimeZone.resolve(nil).identifier, ChildTimeZone.launchDefaultIdentifier)
        XCTAssertEqual(ChildTimeZone.resolve(nil, fallback: "UTC").identifier, "UTC")
    }

    func testStateAndPolicyZones() {
        var s = TestSupport.state(TestSupport.policy())
        XCTAssertEqual(ChildTimeZone.calendar(state: s).timeZone.identifier, "Asia/Dubai")
        s.policy?.childTimeZone = "Asia/Riyadh"
        XCTAssertEqual(ChildTimeZone.calendar(state: s).timeZone.identifier, "Asia/Riyadh")
        s.childTimeZone = "Europe/Paris"
        XCTAssertEqual(ChildTimeZone.calendar(state: s).timeZone.identifier, "Europe/Paris")
        XCTAssertEqual(ChildTimeZone.calendar(state: s).identifier, .gregorian)
    }

    func testPolicyUpdateStoresChildZone() {
        let p = CommandProcessor(calendar: TestSupport.calendar())
        var policy = TestSupport.policy(version: 2)
        policy.childTimeZone = "Asia/Dubai"
        let out = p.handle(Command(payload: .policyUpdate(policy)), state: AgentState(), now: Date())
        XCTAssertEqual(out.state.childTimeZone, "Asia/Dubai")
    }

    func testTodayIsEvaluatedInChildZone() {
        // 2026-12-07 21:30 UTC is already Tuesday 01:30 in Dubai (UTC+4).
        let dubai = ShieldPlanner(calendar: ChildTimeZone.calendar(for: TimeZone(identifier: "Asia/Dubai")!))
        let utc = ShieldPlanner(calendar: ChildTimeZone.calendar(for: TimeZone(identifier: "UTC")!))
        let instant = ISO8601.date(from: "2026-12-07T21:30:00Z")!
        XCTAssertEqual(dubai.evaluator.dayKey(for: instant), "2026-12-08")
        XCTAssertEqual(utc.evaluator.dayKey(for: instant), "2026-12-07")

        // Budget marks recorded for Dubai's Monday do not count on Dubai's Tuesday.
        var s = TestSupport.state(TestSupport.policy(budget: 60))
        s.recordThreshold(.budget, minutes: 60, dayKey: "2026-12-07")
        XCTAssertEqual(dubai.plan(state: s, now: instant, availableTokenKeys: []).restriction, .none)
        XCTAssertEqual(utc.plan(state: s, now: instant, availableTokenKeys: []).restriction, .allowListOnly)

        // UAE school-night bedtime Sun-Thu (0-4) 21:00-06:00 in Dubai: Monday 22:00 Dubai = 18:00 UTC.
        let bed = Schedule(id: "b", name: "Bedtime", days: [0, 1, 2, 3, 4], start: "21:00", end: "06:00", mode: .blockAll)
        XCTAssertTrue(dubai.evaluator.isActive(bed, at: ISO8601.date(from: "2026-12-07T18:00:00Z")!))
        XCTAssertFalse(utc.evaluator.isActive(bed, at: ISO8601.date(from: "2026-12-07T18:00:00Z")!))
    }
}

final class LocalizedMessagingTests: XCTestCase {
    func testArabicLocalizerAndDigits() {
        let ar: ShieldMessaging.Localizer = { key, english in
            ["shield.budget.title": "انتهى وقت الشاشة",
             "shield.budget.subtitle": "لقد استخدمت %@ دقيقة اليوم."][key] ?? english
        }
        var plan = ShieldPlan.empty
        plan.reasons = [.budgetExhausted(minutes: 60)]
        let c = ShieldMessaging.copy(for: plan, appName: nil, requestPending: false,
                                     locale: Locale(identifier: "ar_AE"), localize: ar)
        XCTAssertEqual(c.title, "انتهى وقت الشاشة")
        // ar_AE may use Latin or Arabic-Indic digits depending on OS data; either way not empty.
        XCTAssertTrue(c.subtitle.hasPrefix("لقد استخدمت"))
    }
}
