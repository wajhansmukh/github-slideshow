import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Device command channel: `WS /v1/devices/ws?token=...`.
///
/// iOS suspends sockets shortly after the app leaves the foreground, so this client is only
/// started while the app is active (see README "Real-time"). In the background, commands arrive
/// via APNs and the app fetches `/v1/devices/policy`.
public actor DeviceWebSocketClient {
    public enum State: Equatable, Sendable {
        case idle
        case connecting
        case connected
        case waitingToReconnect(attempt: Int, delay: TimeInterval)
        /// The server rejected the token (HTTP 401 on upgrade). The device must re-pair.
        case unauthorized
        case stopped
    }

    public nonisolated let commands: AsyncStream<Command>
    public nonisolated let states: AsyncStream<State>
    private let commandContinuation: AsyncStream<Command>.Continuation
    private let stateContinuation: AsyncStream<State>.Continuation

    private let config: APIConfiguration
    private let tokenProvider: @Sendable () -> String?
    private let session: URLSession
    private let backoff: Backoff
    private let pingInterval: TimeInterval

    private var task: URLSessionWebSocketTask?
    private var loop: Task<Void, Never>?
    private var sleeper: Task<Void, Error>?
    public private(set) var state: State = .idle {
        didSet { if state != oldValue { stateContinuation.yield(state) } }
    }

    public init(config: APIConfiguration, tokenProvider: @escaping @Sendable () -> String?,
                session: URLSession = URLSession(configuration: .default),
                backoff: Backoff = .default, pingInterval: TimeInterval = 25) {
        self.config = config
        self.tokenProvider = tokenProvider
        self.session = session
        self.backoff = backoff
        self.pingInterval = pingInterval
        var cc: AsyncStream<Command>.Continuation!
        self.commands = AsyncStream(bufferingPolicy: .bufferingNewest(100)) { cc = $0 }
        self.commandContinuation = cc
        var sc: AsyncStream<State>.Continuation!
        self.states = AsyncStream(bufferingPolicy: .bufferingNewest(10)) { sc = $0 }
        self.stateContinuation = sc
    }

    public var isConnected: Bool { state == .connected }

    public func start() {
        guard loop == nil else { wake(); return }
        loop = Task { [weak self] in await self?.run() }
    }

    public func stop() {
        loop?.cancel(); loop = nil
        sleeper?.cancel(); sleeper = nil
        task?.cancel(with: .goingAway, reason: nil); task = nil
        state = .stopped
    }

    /// Skip the current backoff wait (e.g. network became reachable or app came to foreground).
    public func wake() { sleeper?.cancel() }

    public func send(_ event: Event) async throws {
        try await sendJSON(event)
    }

    public func sendAck(commandId: String) async throws {
        try await sendJSON(CommandAck(commandId: commandId))
    }

    // MARK: - Internals

    private func sendJSON<T: Encodable>(_ value: T) async throws {
        guard let task = task, state == .connected else { throw APIError.transport("socket not connected") }
        let data = try KGJSON.makeEncoder().encode(value)
        try await task.send(.string(String(decoding: data, as: UTF8.self)))
    }

    func makeURL(token: String) -> URL {
        var c = URLComponents(url: config.webSocketURLBase.appendingPathComponent("v1/devices/ws"), resolvingAgainstBaseURL: false)!
        c.queryItems = [URLQueryItem(name: "token", value: token)]
        return c.url!
    }

    private func run() async {
        var attempt = 0
        while !Task.isCancelled {
            guard let token = tokenProvider() else { state = .stopped; break }
            state = .connecting
            let t = session.webSocketTask(with: makeURL(token: token))
            task = t
            t.resume()
            let startedAt = Date()
            var pinger: Task<Void, Never>?
            do {
                // URLSessionWebSocketTask has no async "opened" signal; a successful ping proves the upgrade.
                try await Self.ping(t)
                state = .connected
                attempt = 0
                let interval = pingInterval
                pinger = Task { await Self.pingLoop(t, interval: interval) }
                while !Task.isCancelled {
                    let message = try await t.receive()
                    handle(message)
                }
            } catch {
                // fall through to reconnect
            }
            pinger?.cancel()
            let status = (t.response as? HTTPURLResponse)?.statusCode
            t.cancel(with: .goingAway, reason: nil)
            task = nil
            if Task.isCancelled { break }
            if status == 401 || status == 403 { state = .unauthorized; break }
            if Date().timeIntervalSince(startedAt) > 60 { attempt = 0 }
            let delay = backoff.delay(forAttempt: attempt, random: Double.random(in: 0...1))
            attempt += 1
            state = .waitingToReconnect(attempt: attempt, delay: delay)
            let s = Task { try await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000)) }
            sleeper = s
            _ = try? await s.value
            sleeper = nil
        }
        loop = nil
    }

    private func handle(_ message: URLSessionWebSocketTask.Message) {
        let data: Data
        switch message {
        case .string(let s): data = Data(s.utf8)
        case .data(let d): data = d
        @unknown default: return
        }
        if let command = try? KGJSON.makeDecoder().decode(Command.self, from: data) {
            commandContinuation.yield(command)
        }
    }

    private static func ping(_ task: URLSessionWebSocketTask) async throws {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
            task.sendPing { error in
                if let error = error { cont.resume(throwing: error) } else { cont.resume() }
            }
        }
    }

    private static func pingLoop(_ task: URLSessionWebSocketTask, interval: TimeInterval) async {
        while !Task.isCancelled {
            try? await Task.sleep(nanoseconds: UInt64(interval * 1_000_000_000))
            if Task.isCancelled { return }
            do { try await ping(task) } catch {
                task.cancel(with: .goingAway, reason: nil) // makes receive() throw -> reconnect
                return
            }
        }
    }
}
