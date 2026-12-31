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
guard (move && [2, 4].contains(arguments.count)) || arguments == ["--check"] else {
    respond("error", "Usage: horizon-mouse --check | --move <idle-seconds> [<points> <hold-ms>]")
}
let idleRequired = move ? Double(arguments.dropFirst().first ?? "60") ?? -1 : 0
guard !move || (idleRequired.isFinite && idleRequired >= 5 && idleRequired <= 3600 && idleRequired.rounded() == idleRequired) else {
    respond("error", "閒置秒數須為 5–3600 的整數。")
}

let distance = arguments.count == 4 ? Int(arguments[2]) ?? 0 : 12
let hold = arguments.count == 4 ? Int(arguments[3]) ?? 0 : 500
guard (1...100).contains(distance), (50...2000).contains(hold) else {
    respond("error", "距離須為 1–100 點，停留時間須為 50–2000 毫秒。")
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
let direction = current.x + CGFloat(distance) < interior.maxX ? 1 : -1
func position(_ offset: Int) -> CGPoint {
    CGPoint(x: current.x + CGFloat(direction * offset), y: current.y)
}
let target = position(distance)
guard interior.contains(current), interior.contains(target) else {
    respond("waiting", "請將游標移至遠端桌面內容區域。", app: app)
}

let activityEvents: [CGEventType] = [.mouseMoved, .leftMouseDown, .leftMouseUp, .rightMouseDown, .rightMouseUp, .otherMouseDown, .otherMouseUp, .leftMouseDragged, .rightMouseDragged, .otherMouseDragged, .keyDown, .keyUp, .flagsChanged, .scrollWheel]
let idle = activityEvents.map { CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: $0) }.min() ?? 0
guard idle >= idleRequired else {
    respond("active", "偵測到近期操作，等待閒置 \(Int(ceil(idleRequired - idle))) 秒。", app: app)
}
func inputsReleased() -> Bool {
    return (0..<32).allSatisfy({ !CGEventSource.buttonState(.combinedSessionState, button: CGMouseButton(rawValue: UInt32($0))!) }) &&
      (0..<128).allSatisfy({ !CGEventSource.keyState(.combinedSessionState, key: CGKeyCode($0)) }) &&
      CGEventSource.flagsState(.combinedSessionState).intersection([.maskShift, .maskControl, .maskAlternate, .maskCommand]).isEmpty
}
guard inputsReleased() else {
    respond("active", "有按鍵或滑鼠按鈕按住，略過移動。", app: app)
}

guard move else { respond("ready", "權限、前景視窗與游標檢查通過；未送出任何事件。", app: app) }
guard let source = CGEventSource(stateID: .privateState) else {
    respond("error", "無法建立滑鼠事件來源。", app: app)
}

func pointerMatches(_ point: CGPoint) -> Bool {
    guard let now = CGEvent(source: nil)?.location else { return false }
    return abs(now.x - point.x) < 0.5 && abs(now.y - point.y) < 0.5
}

let steps = min(4, distance)
let offsets = (0...steps).map { $0 * distance / steps }
let started = ProcessInfo.processInfo.systemUptime
var previous = 0
let path: [Int] = Array(offsets.dropFirst()) + Array(offsets.dropLast().reversed())
for offset in path {
    if previous == distance {
        Thread.sleep(forTimeInterval: Double(hold) / 1000)
    }
    let point = position(offset)
    // Our own moves count as activity, so monitor other input separately.
    let elapsed = ProcessInfo.processInfo.systemUptime - started
    guard let (pid, rect) = windowUnderPointer(point), pid == owner, rect == bounds,
          NSWorkspace.shared.frontmostApplication?.processIdentifier == owner,
          inputsReleased(), pointerMatches(position(previous)),
          activityEvents.allSatisfy({ $0 == .mouseMoved ||
              CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: $0) >= elapsed }) else {
        let sent = previous != 0
        respond(sent ? "moved" : "waiting", "偵測到操作或視窗變動，停止本次移動。", app: app, moved: sent)
    }
    guard let event = CGEvent(mouseEventSource: source, mouseType: .mouseMoved,
                              mouseCursorPosition: point, mouseButton: .left) else {
        respond("error", "無法建立滑鼠事件。", app: app)
    }
    event.setIntegerValueField(.mouseEventDeltaX, value: Int64(direction * (offset - previous)))
    event.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.04)
    guard pointerMatches(point) else {
        respond("moved", "已送出事件，但 Mac 游標位置與預期不符，停止本次移動。", app: app, moved: true)
    }
    previous = offset
}
respond("moved", "Mac 已確認移動 \(distance) 點並返回；遠端接收狀態未知。", app: app, moved: true)
