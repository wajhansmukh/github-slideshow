import Foundation

/// Exponential backoff with full-range proportional jitter. Pure; `random` is injected for tests.
public struct Backoff: Equatable, Sendable {
    public var initial: TimeInterval
    public var maximum: TimeInterval
    public var multiplier: Double
    /// 0...1: fraction of the delay that is randomized (0.2 => +/-20%).
    public var jitter: Double

    public init(initial: TimeInterval = 1, maximum: TimeInterval = 60, multiplier: Double = 2, jitter: Double = 0.2) {
        self.initial = initial; self.maximum = maximum; self.multiplier = multiplier; self.jitter = jitter
    }

    public static let `default` = Backoff()

    /// Delay before reconnect attempt `attempt` (0-based). `random` must be in 0...1.
    public func delay(forAttempt attempt: Int, random: Double) -> TimeInterval {
        let exp = initial * pow(multiplier, Double(max(0, min(attempt, 30))))
        let base = min(maximum, exp)
        let r = min(1, max(0, random))
        let factor = 1 + jitter * (2 * r - 1)
        return min(maximum, max(0, base * factor))
    }
}
