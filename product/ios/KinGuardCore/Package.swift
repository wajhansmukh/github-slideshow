// swift-tools-version:5.9
// KinGuardCore: platform-agnostic logic for the KinGuard iOS child agent.
// Contains NO Screen Time framework imports so it can be unit tested with `swift test` on macOS.
import PackageDescription

let package = Package(
    name: "KinGuardCore",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [
        .library(name: "KinGuardCore", targets: ["KinGuardCore"]),
    ],
    targets: [
        .target(name: "KinGuardCore"),
        .testTarget(name: "KinGuardCoreTests", dependencies: ["KinGuardCore"]),
    ]
)
