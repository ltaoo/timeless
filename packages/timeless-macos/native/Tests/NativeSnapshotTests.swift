import Cocoa
import JavaScriptCore
import XCTest
@testable import TimelessMacOS

final class NativeSnapshotTests: XCTestCase {
    func testSnapshotsReuseUnchangedBranchesAndPruneDetachedNodes() throws {
        let context = try XCTUnwrap(JSContext())
        context.evaluateScript("""
            function leaf(name) { return {type:'text',value:name,style:{},_nativeSubtreeRevision:1,attrs:{n:name}}; }
            var changed=leaf('changed'), stable=leaf('stable');
            var branch={type:'view',style:{},attrs:{n:'branch'},_nativeSubtreeRevision:1,children:[changed]};
            var scene={type:'view',style:{},attrs:{n:'scene'},_nativeSubtreeRevision:1,children:[branch,stable]};
        """)
        let bridge = JSBridge()
        let root = try XCTUnwrap(context.objectForKeyedSubscript("scene"))
        XCTAssertNotNil(bridge.parseNode(root))
        let count = bridge.parsedNodeCount
        XCTAssertNotNil(bridge.parseNode(root))
        XCTAssertEqual(bridge.parsedNodeCount, count, "An unchanged root must reuse its snapshot")
        context.evaluateScript("changed.value='Updated'; changed._nativeSubtreeRevision=branch._nativeSubtreeRevision=scene._nativeSubtreeRevision=2")
        let node = try XCTUnwrap(bridge.parseNode(root))
        XCTAssertEqual(bridge.parsedNodeCount, count + 3, "Only the changed leaf and its ancestors are decoded")
        guard case .view(_, let children, _) = node, case .view(_, let leaves, _) = children[0], case .text(let value, _, _) = leaves[0] else { return XCTFail("Expected the changed text") }
        XCTAssertEqual(value, "Updated")
        bridge.pruneParsedNodes(retaining: [root.jsValueRef])
        let stableNode = try XCTUnwrap(context.objectForKeyedSubscript("stable"))
        XCTAssertNotNil(bridge.parseNode(stableNode))
        XCTAssertEqual(bridge.parsedNodeCount, count + 4, "Detached snapshots must not retain obsolete nodes")
    }
}
