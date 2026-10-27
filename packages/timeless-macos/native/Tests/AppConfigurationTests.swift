import XCTest
@testable import TimelessMacOS

final class AppConfigurationTests: XCTestCase {
    func testGeneratedWindowSettingsAndFallbacks() {
        let config = AppConfiguration(data: Data(#"{"window":{"width":1200,"height":800,"minWidth":640,"minHeight":480,"resizable":false}}"#.utf8))
        XCTAssertEqual(config.width, 1200)
        XCTAssertEqual(config.height, 800)
        XCTAssertEqual(config.minWidth, 640)
        XCTAssertFalse(config.resizable)
        let invalid = AppConfiguration(data: Data(#"{"window":{"width":-1,"height":0}}"#.utf8))
        XCTAssertEqual(invalid.width, 800)
        XCTAssertEqual(invalid.height, 560)
        XCTAssertEqual(AppConfiguration(data: Data("invalid".utf8)).width, 800)
    }

    func testDevelopmentBundlePaths() {
        XCTAssertNil(AppConfiguration.devScript(arguments: ["app"], directory: "/project"))
        XCTAssertEqual(AppConfiguration.devScript(arguments: ["app", "--dev"], directory: "/project"), "/project/dist/app.js")
        XCTAssertEqual(AppConfiguration.devScript(arguments: ["app", "--dev", "dist/macos/app.js"], directory: "/project"), "/project/dist/macos/app.js")
        XCTAssertEqual(AppConfiguration.devScript(arguments: ["app", "--dev", "/other/app.js"], directory: "/project"), "/other/app.js")
    }
}
