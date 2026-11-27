import Cocoa
import JavaScriptCore
import XCTest
import yoga
@testable import TimelessMacOS

final class RetainedYogaTreeTests: XCTestCase {
    func testRetainedLayoutsMatchFreshLayoutsAcrossGeometryAndStructureChanges() throws {
        _ = NSApplication.shared
        let context = try XCTUnwrap(JSContext())
        context.evaluateScript("""
            var label = {type:'text', value:'A wrapping label that can grow', style:{'font-size':'14px'}, attrs:{n:'label'}};
            var cells = Array.from({length:12}, (_,i) => ({type:'text',value:'Cell '+i,style:{},attrs:{n:'cell-'+i}}));
            var grid = {type:'view',style:{display:'grid','grid-template-columns':'repeat(3, 1fr)',gap:'4px'},children:cells,attrs:{n:'grid'}};
            var scroll = {type:'scroll-view',horizontal:'auto',vertical:'auto',style:{height:'80px','flex-shrink':'0'},children:[grid],attrs:{n:'scroll'}};
            var scene = {type:'view',style:{width:'100%',height:'100%',gap:'4px'},children:[label,scroll],attrs:{n:'scene'}};
        """)
        let bridge = JSBridge()
        let tree = RetainedYogaTree()
        func check(_ mutation: String, width: Float = 320, height: Float = 240) throws {
            context.evaluateScript(mutation)
            XCTAssertNil(context.exception)
            let node = try XCTUnwrap(context.objectForKeyedSubscript("scene").flatMap { bridge.parseNode($0) })
            let retained = tree.layout(node, width: width, height: height)
            let fresh = YogaLayoutEngine.buildYogaTree(from: node)
            defer { YogaLayoutEngine.freeTree(fresh) }
            YogaLayoutEngine.calculateLayout(fresh, width: width, height: height)
            func compare(_ left: YGNodeRef, _ right: YGNodeRef) {
                XCTAssertEqual(YogaLayoutEngine.frame(of: left), YogaLayoutEngine.frame(of: right), mutation)
                if YGNodeStyleGetDisplay(right) == .none { return }
                XCTAssertEqual(YGNodeGetChildCount(left), YGNodeGetChildCount(right), mutation)
                for index in 0..<YGNodeGetChildCount(right) {
                    if let a = YGNodeGetChild(left, index), let b = YGNodeGetChild(right, index) { compare(a, b) }
                }
            }
            compare(retained, fresh)
        }
        try check("")
        let creations = RetainedYogaTree.nodeCreations
        let calculations = tree.calculations
        try check("label.style.color='#f00'")
        XCTAssertEqual(RetainedYogaTree.nodeCreations, creations)
        XCTAssertEqual(tree.calculations, calculations, "Paint updates must reuse layout")
        try check("label.value='More text '.repeat(30)")
        try check("label.style['font-size']='22px'")
        try check("cells.reverse()")
        try check("cells.splice(2,3)")
        try check("cells.push({type:'text',value:'New cell',style:{},attrs:{n:'new-cell'}})")
        try check("grid.style['grid-template-columns']='repeat(2, 1fr)'")
        try check("grid.style.display='none'")
        try check("grid.style.display='flex'; grid.style['flex-direction']='column'")
        try check("scroll.contentHeight=1000; scroll.scrollTop=30")
        try check("scroll.contentHeight=10; scroll.scrollTop=0", width: 500, height: 400)
        try check("delete label.style['font-size']; label.value=''")
    }
}
