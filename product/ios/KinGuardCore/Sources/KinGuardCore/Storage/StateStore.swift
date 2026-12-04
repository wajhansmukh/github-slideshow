import Foundation

/// JSON file persisted atomically. On Apple platforms, reads/writes are wrapped in
/// `NSFileCoordinator` so the app and its extensions (separate processes sharing the App Group
/// container) do not interleave a read-modify-write.
public final class JSONFileStore<Value: Codable>: @unchecked Sendable {
    public let url: URL
    private let lock = NSLock()

    public init(url: URL) {
        self.url = url
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    }

    public func read() -> Value? {
        lock.lock(); defer { lock.unlock() }
        var result: Value?
        coordinate(writing: false) { u in
            if let data = try? Data(contentsOf: u) { result = try? KGJSON.makeDecoder().decode(Value.self, from: data) }
        }
        return result
    }

    public func write(_ value: Value) throws {
        lock.lock(); defer { lock.unlock() }
        var thrown: Error?
        coordinate(writing: true) { u in
            do { try KGJSON.makeEncoder().encode(value).write(to: u, options: [.atomic]) } catch { thrown = error }
        }
        if let e = thrown { throw e }
    }

    /// Atomic read-modify-write across processes.
    @discardableResult
    public func update(default makeDefault: () -> Value, _ body: (inout Value) throws -> Void) throws -> Value {
        lock.lock(); defer { lock.unlock() }
        var thrown: Error?
        var output: Value?
        coordinate(writing: true) { u in
            do {
                var value = (try? Data(contentsOf: u)).flatMap { try? KGJSON.makeDecoder().decode(Value.self, from: $0) } ?? makeDefault()
                try body(&value)
                try KGJSON.makeEncoder().encode(value).write(to: u, options: [.atomic])
                output = value
            } catch { thrown = error }
        }
        if let e = thrown { throw e }
        return output!
    }

    private func coordinate(writing: Bool, _ body: (URL) -> Void) {
        #if canImport(Darwin)
        let coordinator = NSFileCoordinator(filePresenter: nil)
        var error: NSError?
        if writing {
            coordinator.coordinate(writingItemAt: url, options: [], error: &error) { body($0) }
        } else {
            coordinator.coordinate(readingItemAt: url, options: [], error: &error) { body($0) }
        }
        if error != nil { body(url) }
        #else
        body(url)
        #endif
    }
}

public typealias AgentStateStore = JSONFileStore<AgentState>

public extension JSONFileStore where Value == AgentState {
    func readState() -> AgentState { read() ?? AgentState() }

    @discardableResult
    func updateState(_ body: (inout AgentState) throws -> Void) throws -> AgentState {
        try update(default: AgentState.init, body)
    }
}
