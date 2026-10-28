import AppKit
import ApplicationServices
import Foundation

// One invocation performs at most one movement. No background daemon is created.
func respond(_ status: String, _ message: String, app: String = "", moved: Bool = false) -> Never {
    let payload: [String: Any] = ["status": status, "message": message, "app": app, "moved": moved]
    let data = try! JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys])
    print(String(data: data, encoding: .utf8)!)
    exit(0)
}

let arguments = Array(CommandLine.arguments.dropFirst())
let move = arguments.first == "--move"
guard (move && arguments.count == 2) || arguments == ["--check"] else {
    respond("error", "Usage: horizon-mouse --check | --move <idle-seconds>")
}
let idleRequired = move ? Double(arguments.dropFirst().first ?? "60") ?? -1 : 0
guard !move || (idleRequired.isFinite && idleRequired >= 5 && idleRequired <= 3600 && idleRequired.rounded() == idleRequired) else {
    respond("error", "閒置秒數須為 5–3600 的整數。")
}

let trusted = AXIsProcessTrusted()
if !trusted {
    // Diagnostic checks never prompt. Starting the TUI explicitly requests permission.
    if move {
        let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(options)
    }
    respond("permission", "需要輔助使用權限：系統設定 → 隱私權與安全性 → 輔助使用。授權終端機或 horizon-mouse 後重新開始。")
}

guard let front = NSWorkspace.shared.frontmostApplication else {
    respond("waiting", "無法取得前景應用程式。")
}
let app = front.localizedName ?? "Unknown"
let bundle = front.bundleIdentifier ?? ""
let horizonIDs: Set<String> = [
    "com.omnissa.horizon.client.mac",
    "com.omnissa.horizon.protocol",
    "com.vmware.view",
    "com.vmware.horizon",
    "com.omnissa.horizon.client.mac.remotemks",
    "com.vmware.view.protocol"
]
guard horizonIDs.contains(bundle) else {
    respond("waiting", "等待 Horizon 位於前景（目前：\(app)）。", app: app)
}

guard let session = CGSessionCopyCurrentDictionary() as? [String: Any],
      session[kCGSessionOnConsoleKey as String] as? Bool == true,
      session["CGSSessionScreenIsLocked"] as? Bool != true else {
    respond("waiting", "Mac 已鎖定或目前工作階段不在前景。", app: app)
}

guard let current = CGEvent(source: nil)?.location else {
    respond("error", "無法取得游標位置。", app: app)
}

// Window bounds are in Quartz coordinates, matching CGEvent.location, including multiple displays.
func windowUnderPointer(_ point: CGPoint) -> (pid_t, CGRect)? {
    guard let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return nil }
    for window in windows {
        guard let alpha = window[kCGWindowAlpha as String] as? Double, alpha > 0,
              let bounds = window[kCGWindowBounds as String] as? [String: Any],
              let rect = CGRect(dictionaryRepresentation: bounds as CFDictionary), rect.contains(point),
              let owner = window[kCGWindowOwnerPID as String] as? Int32 else { continue }
        return (owner, rect)
    }
    return nil
}

guard let (owner, bounds) = windowUnderPointer(current), owner == front.processIdentifier else {
    respond("waiting", "請將游標移入 Horizon 視窗；其他視窗遮擋時不移動。", app: app)
}
// Keep away from title bars, window borders and system menus.
let interior = CGRect(x: bounds.minX + 8, y: bounds.minY + 40,
                      width: max(0, bounds.width - 16), height: max(0, bounds.height - 48))
let target = CGPoint(x: current.x + (current.x + 1 < interior.maxX ? 1 : -1), y: current.y)
guard interior.contains(current), interior.contains(target) else {
    respond("waiting", "請將游標移至遠端桌面內容區域。", app: app)
}

let activityEvents: [CGEventType] = [.mouseMoved, .leftMouseDown, .leftMouseUp, .rightMouseDown, .rightMouseUp, .otherMouseDown, .otherMouseUp, .leftMouseDragged, .rightMouseDragged, .otherMouseDragged, .keyDown, .keyUp, .flagsChanged, .scrollWheel]
let idle = activityEvents.map { CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: $0) }.min() ?? 0
guard idle >= idleRequired else {
    respond("active", "偵測到近期操作，等待閒置 \(Int(ceil(idleRequired - idle))) 秒。", app: app)
}
guard (0..<32).allSatisfy({ !CGEventSource.buttonState(.combinedSessionState, button: CGMouseButton(rawValue: UInt32($0))!) }),
      (0..<128).allSatisfy({ !CGEventSource.keyState(.combinedSessionState, key: CGKeyCode($0)) }),
      CGEventSource.flagsState(.combinedSessionState).intersection([.maskShift, .maskControl, .maskAlternate, .maskCommand]).isEmpty else {
    respond("active", "有按鍵或滑鼠按鈕按住，略過移動。", app: app)
}

guard move else { respond("ready", "權限、前景視窗與游標檢查通過；未送出任何事件。", app: app) }
guard let source = CGEventSource(stateID: .privateState),
      let outward = CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: target, mouseButton: .left),
      let inward = CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: current, mouseButton: .left) else {
    respond("error", "無法建立滑鼠事件。", app: app)
}
outward.setIntegerValueField(.mouseEventDeltaX, value: Int64(target.x - current.x))
inward.setIntegerValueField(.mouseEventDeltaX, value: Int64(current.x - target.x))
// Recheck immediately before posting; never activate or focus Horizon ourselves.
guard NSWorkspace.shared.frontmostApplication?.processIdentifier == front.processIdentifier else {
    respond("waiting", "前景應用程式已切換，略過移動。", app: app)
}
outward.post(tap: .cghidEventTap)
Thread.sleep(forTimeInterval: 0.05)
// Do not pull the pointer back if the user moved it or switched applications meanwhile.
if let now = CGEvent(source: nil)?.location,
   abs(now.x - target.x) < 0.5, abs(now.y - target.y) < 0.5,
   !CGEventSource.buttonState(.combinedSessionState, button: .left),
   !CGEventSource.buttonState(.combinedSessionState, button: .right),
   NSWorkspace.shared.frontmostApplication?.processIdentifier == front.processIdentifier {
    inward.post(tap: .cghidEventTap)
}
respond("moved", "已送出 1 點微幅移動；遠端是否接收需於 Horizon 實測。", app: app, moved: true)
