import Foundation
import CryptoKit
import Security

/// Local parent PIN that gates on-device parent screens (app picks, unpair). The child knows
/// the device passcode, so we cannot rely on it. Stored as salted SHA-256 in the Keychain; five
/// wrong attempts lock the screen for 5 minutes. Contract gap: a server-issued parent unlock
/// code would be stronger (see CONTRACT-NOTES.md).
enum ParentPIN {
    private struct Stored: Codable { var salt: Data; var hash: Data }
    private static let account = "parentPIN"
    private static let keychain = KeychainStore(service: "com.kinguard.parent", accessGroup: nil)
    private static let failuresKey = "kg.pin.failures"
    private static let lockedUntilKey = "kg.pin.lockedUntil"

    static var isSet: Bool { keychain.read(Stored.self, account: account) != nil }

    static func set(_ pin: String) throws {
        var salt = Data(count: 16)
        let ok = salt.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, 16, $0.baseAddress!) }
        guard ok == errSecSuccess else { throw NSError(domain: "ParentPIN", code: 1) }
        try keychain.write(Stored(salt: salt, hash: hash(pin, salt: salt)), account: account)
    }

    static var lockedUntil: Date? {
        let t = UserDefaults.standard.double(forKey: lockedUntilKey)
        return t > Date().timeIntervalSince1970 ? Date(timeIntervalSince1970: t) : nil
    }

    static func verify(_ pin: String) -> Bool {
        guard lockedUntil == nil, let stored = keychain.read(Stored.self, account: account) else { return false }
        if hash(pin, salt: stored.salt) == stored.hash {
            UserDefaults.standard.set(0, forKey: failuresKey)
            return true
        }
        let failures = UserDefaults.standard.integer(forKey: failuresKey) + 1
        UserDefaults.standard.set(failures, forKey: failuresKey)
        if failures >= 5 {
            UserDefaults.standard.set(Date().addingTimeInterval(300).timeIntervalSince1970, forKey: lockedUntilKey)
            UserDefaults.standard.set(0, forKey: failuresKey)
        }
        return false
    }

    private static func hash(_ pin: String, salt: Data) -> Data {
        Data(SHA256.hash(data: salt + Data(pin.utf8)))
    }
}
