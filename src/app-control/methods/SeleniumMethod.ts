import { AppControlBase, AppControlResult } from "../AppControlBase";

// Selenium method — controls desktop web apps via browser automation.
//
// Phase 3 implementation will:
// 1. Launch a headless or headed Chrome/Firefox instance via Selenium WebDriver
// 2. Navigate to web apps, fill forms, click buttons, scrape content
// 3. Support actions like: open_url, click, type, screenshot, extract_text
// 4. Useful for apps that have no API and no mobile-only interface
//    (e.g. university portals, banking dashboards, web-based tools)
//
// For now this is a skeleton that returns a "not yet implemented" response.

export class SeleniumMethod extends AppControlBase {
  async execute(
    _action: string,
    _params: Record<string, unknown>
  ): Promise<AppControlResult> {
    return {
      success: false,
      data: null,
      error: "Selenium control not yet implemented — coming in Phase 3",
    };
  }
}
