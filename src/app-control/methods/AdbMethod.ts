import { AppControlBase, AppControlResult } from "../AppControlBase";
import { getAndroidPackage } from "../androidRegistry";

// ADB (Android Debug Bridge) method — controls apps on the user's Android phone.
//
// In the unified architecture, this method generates PLATFORM_INTENT directives
// which the Flutter app executes locally using a platform channel.
export class AdbMethod extends AppControlBase {
  async execute(
    action: string,
    params: Record<string, unknown>
  ): Promise<AppControlResult> {
    const appName = params.app as string;
    if (!appName) {
      return {
        success: false,
        data: null,
        error: "App name is required for ADB control",
      };
    }

    const packageName = getAndroidPackage(appName);

    if (!packageName) {
      return {
        success: false,
        data: null,
        error: `Unknown Android package for app: ${appName}`,
      };
    }

    // Map high-level actions to specific directive actions
    let directiveAction = "OPEN_APP";
    if (action === "camera") directiveAction = "LAUNCH_CAMERA";
    if (action === "send_message") directiveAction = "SEND_INTENT_MESSAGE";

    return {
      success: true,
      data: {
        package: packageName,
        action: directiveAction,
      },
      error: null,
      directive: {
        type: "PLATFORM_INTENT",
        action: directiveAction,
        target: packageName,
        params: params,
      },
    };
  }
}
