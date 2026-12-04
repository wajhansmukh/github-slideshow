import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public enum APIError: Error, Equatable {
    case notPaired
    case unauthorized               // 401: device token revoked -> re-pair
    case http(status: Int, body: String)
    case decoding(String)
    case transport(String)
    case invalidResponse

    /// Whether retrying later may succeed (used by the event spool).
    public var isRetryable: Bool {
        switch self {
        case .transport, .invalidResponse: return true
        case .http(let status, _): return status == 408 || status == 429 || status >= 500
        case .notPaired, .unauthorized, .decoding: return false
        }
    }
}

/// Abstraction over URLSession for testability.
public protocol HTTPTransport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

public struct URLSessionTransport: HTTPTransport {
    public let session: URLSession
    public init(session: URLSession = .shared) { self.session = session }

    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw APIError.invalidResponse }
        return (data, http)
    }
}

public struct APIConfiguration: Sendable {
    /// e.g. https://api.kinguard.example (no trailing /v1).
    public var baseURL: URL
    public var timeout: TimeInterval
    public init(baseURL: URL, timeout: TimeInterval = 15) { self.baseURL = baseURL; self.timeout = timeout }

    public var webSocketURLBase: URL {
        var c = URLComponents(url: baseURL, resolvingAgainstBaseURL: false)!
        c.scheme = (c.scheme == "http") ? "ws" : "wss"
        return c.url!
    }
}

/// Device-side REST client for the `/v1/devices/*` endpoints.
public final class KinGuardAPIClient: Sendable {
    public let config: APIConfiguration
    private let transport: HTTPTransport
    private let tokenProvider: @Sendable () -> String?

    public init(config: APIConfiguration, transport: HTTPTransport = URLSessionTransport(),
                tokenProvider: @escaping @Sendable () -> String?) {
        self.config = config; self.transport = transport; self.tokenProvider = tokenProvider
    }

    /// POST /v1/devices/pair (no auth; the pairing code is the credential).
    public func pair(_ request: PairRequest) async throws -> PairResponse {
        try await send("POST", "v1/devices/pair", body: request, authenticated: false)
    }

    /// POST /v1/devices/events -> accepted count.
    public func postEvents(_ events: [Event]) async throws -> Int {
        let r: EventBatchResponse = try await send("POST", "v1/devices/events", body: EventBatch(events: events))
        return r.accepted
    }

    /// GET /v1/devices/policy
    public func fetchPolicy() async throws -> Policy {
        try await send("GET", "v1/devices/policy", body: Optional<String>.none)
    }

    /// PROPOSED, not in contract: POST /v1/devices/push-token. See CONTRACT-NOTES.md.
    public func registerPushToken(_ request: PushTokenRequest) async throws {
        let _: EmptyResponse = try await send("POST", "v1/devices/push-token", body: request)
    }

    // MARK: - Internals

    struct EmptyResponse: Decodable {}

    func makeRequest<Body: Encodable>(_ method: String, _ path: String, body: Body?, authenticated: Bool) throws -> URLRequest {
        var request = URLRequest(url: config.baseURL.appendingPathComponent(path), timeoutInterval: config.timeout)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if authenticated {
            guard let token = tokenProvider() else { throw APIError.notPaired }
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body = body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try KGJSON.makeEncoder().encode(body)
        }
        return request
    }

    private func send<Body: Encodable, Response: Decodable>(_ method: String, _ path: String, body: Body?,
                                                            authenticated: Bool = true) async throws -> Response {
        let request = try makeRequest(method, path, body: body, authenticated: authenticated)
        let data: Data
        let response: HTTPURLResponse
        do {
            (data, response) = try await transport.send(request)
        } catch let e as APIError {
            throw e
        } catch {
            throw APIError.transport(String(describing: error))
        }
        switch response.statusCode {
        case 200..<300:
            if Response.self == EmptyResponse.self || data.isEmpty, let empty = EmptyResponse() as? Response { return empty }
            do { return try KGJSON.makeDecoder().decode(Response.self, from: data) }
            catch { throw APIError.decoding(String(describing: error)) }
        case 401:
            throw APIError.unauthorized
        default:
            throw APIError.http(status: response.statusCode, body: String(decoding: data.prefix(512), as: UTF8.self))
        }
    }
}
