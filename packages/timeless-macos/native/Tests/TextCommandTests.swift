import Cocoa
import JavaScriptCore
import XCTest
@testable import TimelessMacOS

final class TextCommandTests: XCTestCase {
    func testFieldEditorDispatchesNavigationAndHonorsPreventDefault() throws {
        _ = NSApplication.shared
        let context = try XCTUnwrap(JSContext())
        let node = try XCTUnwrap(context.evaluateScript("""
            var handled = true, keys = [];
            ({ _dispatchNativeEvent(type, event) { keys.push(event.key); return handled; } })
        """))
        let field = StyledTextField(frame: NSRect(x: 0, y: 0, width: 240, height: 32))
        field.isEditable = true
        field.stringValue = "search text"
        let delegate = LiveTextFieldInputDelegate(jsValue: node)
        field.delegate = delegate
        let window = NSWindow(contentRect: field.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = field
        defer { window.makeFirstResponder(nil); window.orderOut(nil); withExtendedLifetime(delegate) {} }
        XCTAssertTrue(window.makeFirstResponder(field))
        let editor = try XCTUnwrap(field.currentEditor() as? NSTextView)
        let caret = NSRange(location: 4, length: 0)
        editor.setSelectedRange(caret)
        func press(_ code: UInt16, _ character: unichar) throws {
            let event = try XCTUnwrap(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0,
                windowNumber: window.windowNumber, context: nil, characters: String(utf16CodeUnits: [character], count: 1),
                charactersIgnoringModifiers: String(utf16CodeUnits: [character], count: 1), isARepeat: false, keyCode: code))
            editor.keyDown(with: event)
        }
        try press(125, unichar(NSDownArrowFunctionKey))
        try press(126, unichar(NSUpArrowFunctionKey))
        XCTAssertEqual(context.evaluateScript("keys.join(',')")?.toString(), "ArrowDown,ArrowUp")
        XCTAssertEqual(editor.selectedRange(), caret, "Handled navigation must not move the native caret")
        context.evaluateScript("handled = false")
        try press(125, unichar(NSDownArrowFunctionKey))
        XCTAssertEqual(editor.selectedRange().location, field.stringValue.utf16.count, "Unconsumed arrows retain normal editing")
        try press(126, unichar(NSUpArrowFunctionKey))
        XCTAssertEqual(editor.selectedRange().location, 0)
        XCTAssertNil(context.exception)
    }

    func testTextCommandsKeepIMEAndUnhandledEditingNative() throws {
        _ = NSApplication.shared
        let context = try XCTUnwrap(JSContext())
        let node = try XCTUnwrap(context.evaluateScript("""
            var keys = [];
            ({ _dispatchNativeEvent(type, event) { keys.push(event.key); return true; } })
        """))
        let editor = NSTextView(frame: NSRect(x: 0, y: 0, width: 240, height: 100))
        let delegate = LiveTextViewInputDelegate(placeholder: "", jsValue: node)
        XCTAssertTrue(delegate.textView(editor, doCommandBy: NSSelectorFromString("insertNewline:")))
        XCTAssertTrue(delegate.textView(editor, doCommandBy: NSSelectorFromString("cancelOperation:")))
        XCTAssertFalse(delegate.textView(editor, doCommandBy: NSSelectorFromString("deleteBackward:")))
        editor.setMarkedText("候选", selectedRange: NSRange(location: 1, length: 0), replacementRange: NSRange(location: NSNotFound, length: 0))
        XCTAssertTrue(editor.hasMarkedText())
        XCTAssertFalse(delegate.textView(editor, doCommandBy: NSSelectorFromString("moveDown:")))
        XCTAssertFalse(delegate.textView(editor, doCommandBy: NSSelectorFromString("insertNewline:")))
        XCTAssertEqual(context.evaluateScript("keys.join(',')")?.toString(), "Enter,Escape")
        XCTAssertNil(context.exception)
    }
}
