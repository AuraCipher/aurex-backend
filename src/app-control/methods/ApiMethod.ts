import { AppControlBase, AppControlResult } from "../AppControlBase";

// API method — controls apps that have official APIs (Telegram Bot API, Discord API).
//
// Phase 3 implementation will:
// 1. Store API keys/tokens per service in the vault (encrypted)
// 2. Use official SDKs or REST calls to perform actions
// 3. Support actions like: send_message, read_messages, join_channel, set_status
// 4. Telegram: via Bot API or Telethon (user-mode)
// 5. Discord: via Discord.js or direct REST with user token
//
// For now this is a skeleton that returns a "not yet implemented" response.

export class ApiMethod extends AppControlBase {
  async execute(
    _action: string,
    _params: Record<string, unknown>
  ): Promise<AppControlResult> {
    return {
      success: false,
      data: null,
      error: "API control not yet implemented — coming in Phase 3",
    };
  }
}
