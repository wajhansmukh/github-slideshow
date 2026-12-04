import Foundation

public enum FlushResult: Equatable, Sendable {
    case flushed(sent: Int, remaining: Int)
    /// Stopped early; events are kept for a later retry.
    case retryLater(sent: Int, error: APIError)
    /// Token rejected; device must re-pair. Events are kept.
    case unauthorized(sent: Int)
}

/// Durable offline event queue.
///
/// One file per event in a spool directory inside the App Group container. Every process (app,
/// DeviceActivityMonitor, ShieldAction) can enqueue without cross-process locking, because each
/// write is an atomic create of a uniquely named file. File names sort chronologically:
/// `<15-digit epoch ms>-<type>-<uuid>.json`.
public final class EventSpool: @unchecked Sendable {
    public let directory: URL
    public let maxEvents: Int
    private let fileManager: FileManager
    /// Lower-priority types dropped first when the spool overflows.
    static let droppableTypes: Set<String> = ["heartbeat", "location", "app_usage"]

    public init(directory: URL, maxEvents: Int = 5_000, fileManager: FileManager = .default) {
        self.directory = directory
        self.maxEvents = maxEvents
        self.fileManager = fileManager
        try? fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    public func enqueue(_ event: Event) throws {
        let ms = Int64(event.occurredAt.timeIntervalSince1970 * 1000)
        let name = String(format: "%015lld", ms) + "-\(event.type)-\(event.id).json"
        let data = try KGJSON.makeEncoder().encode(event)
        try data.write(to: directory.appendingPathComponent(name), options: [.atomic])
        trimIfNeeded()
    }

    public var count: Int { fileNames().count }

    /// Oldest-first pending events (unreadable files are deleted).
    public func peek(limit: Int) -> [(url: URL, event: Event)] {
        let decoder = KGJSON.makeDecoder()
        var result: [(URL, Event)] = []
        for name in fileNames() {
            if result.count >= limit { break }
            let url = directory.appendingPathComponent(name)
            guard let data = try? Data(contentsOf: url) else { continue }
            if let event = try? decoder.decode(Event.self, from: data) { result.append((url, event)) }
            else { try? fileManager.removeItem(at: url) }
        }
        return result
    }

    public func remove(_ urls: [URL]) {
        for url in urls { try? fileManager.removeItem(at: url) }
    }

    /// Uploads in batches until empty or an error occurs. A non-retryable 4xx drops the batch to
    /// avoid a poisoned queue; the server dedupes by event id, so re-sending is safe.
    public func flush(batchSize: Int = 100, upload: ([Event]) async throws -> Int) async -> FlushResult {
        var sent = 0
        while true {
            let batch = peek(limit: batchSize)
            if batch.isEmpty { return .flushed(sent: sent, remaining: 0) }
            do {
                _ = try await upload(batch.map(\.event))
                remove(batch.map(\.url))
                sent += batch.count
            } catch let error as APIError {
                switch error {
                case .unauthorized, .notPaired: return .unauthorized(sent: sent)
                case _ where error.isRetryable: return .retryLater(sent: sent, error: error)
                default:
                    remove(batch.map(\.url)) // malformed batch; drop
                }
            } catch {
                return .retryLater(sent: sent, error: .transport(String(describing: error)))
            }
        }
    }

    // MARK: - Private

    private func fileNames() -> [String] {
        ((try? fileManager.contentsOfDirectory(atPath: directory.path)) ?? [])
            .filter { $0.hasSuffix(".json") }
            .sorted()
    }

    private func trimIfNeeded() {
        var names = fileNames()
        guard names.count > maxEvents else { return }
        var excess = names.count - maxEvents
        // Drop oldest low-priority events first, then oldest of anything.
        for name in names where excess > 0 {
            let parts = name.split(separator: "-", maxSplits: 2)
            if parts.count > 1, Self.droppableTypes.contains(String(parts[1])) {
                try? fileManager.removeItem(at: directory.appendingPathComponent(name))
                excess -= 1
            }
        }
        names = fileNames()
        for name in names.prefix(max(0, names.count - maxEvents)) {
            try? fileManager.removeItem(at: directory.appendingPathComponent(name))
        }
    }
}
