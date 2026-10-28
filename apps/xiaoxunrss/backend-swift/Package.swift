// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "XiaoxunBackend",
    platforms: [.macOS(.v13)],
    products: [.library(name: "timeless_rpc", type: .dynamic, targets: ["XiaoxunBackend"])],
    targets: [
        .target(name: "XiaoxunBackend"),
        .testTarget(name: "XiaoxunBackendTests", dependencies: ["XiaoxunBackend"]),
    ]
)
