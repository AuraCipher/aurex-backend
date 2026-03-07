import { AppControlBase, AppControlResult } from "../AppControlBase";

// ADB (Android Debug Bridge) method — controls apps on the user's Android phone.
//
// Phase 3 implementation will:
// 1. Connect to the phone via ADB over USB or TCP/IP
// 2. Use adb shell commands to launch apps, tap coordinates, input text
// 3. Use UIAutomator/Accessibility services for reading screen state
// 4. Support actions like: open_app, send_message, scroll, tap, screenshot
//
// For now this is a skeleton that returns a "not yet implemented" response
// so the architecture is testable end-to-end.

export class AdbMethod extends AppControlBase {
  async execute(
    _action: string,
    _params: Record<string, unknown>
  ): Promise<AppControlResult> {
    return {
      success: false,
      data: null,
      error: "ADB control not yet implemented — coming in Phase 3",
    };
  }
}
