// Result returned by every app control method — uniform shape so the
// controller and Flutter can handle all methods identically.
export interface AppControlResult {
  success: boolean;
  data: unknown | null;
  error: string | null;
  directive?: {
    type: "PLATFORM_INTENT" | "WEB_LINK" | "API_CALLBACK";
    action: string;
    target: string;
    params?: Record<string, unknown>;
  };
}

// Abstract base class for all app control methods.
// Each control strategy (ADB, API, Selenium) extends this and implements
// execute(). The controller never talks to a method directly — it gets
// the right subclass from the registry and calls execute().
export abstract class AppControlBase {
  abstract execute(
    action: string,
    params: Record<string, unknown>
  ): Promise<AppControlResult>;
}
