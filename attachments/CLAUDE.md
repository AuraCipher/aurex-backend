## ⚠️ MANDATORY — EVERY AGENT MUST READ THIS FIRST

**This file MUST be read completely before any action.**

```bash
# FIRST COMMAND of every prompt — no exceptions:
cat /home/hasan/aurex/CLAUDE.md
```

---

# Aurex — Claude Code Master Instructions

## Project Identity
**Aurex** — A personal JARVIS-style AI assistant ecosystem built by Hasan, Rawalpindi, Pakistan.
- **Builder**: Hasan (18 years old, 1st-year college, Board exams May 2026).
- **Vision**: Voice-controlled, tool-aware AI that manages data (notes, passwords, memory), controls apps, and runs on device.
- **Status**: Phase 3 (App Control) is the current active milestone.
- **Goal**: Portfolio project for Germany scholarship path after college.

---

## STRICT SCOPE RULE — Most Important Rule
- **Do ONLY what the prompt explicitly asks. Nothing more.**
- If prompt says "add a tool" → add that tool only. Do NOT refactor other files.
- If you notice something broken outside the prompt scope → add a comment `# TODO: X noticed` and move on.
- **"Bakwas"** = Hasan strongly dislikes the output. Fix immediately without arguing.

---

## Environment Configuration

### Backend (Express)
Required environment variables in `/home/hasan/aurex/backend/.env`:
- `PORT`: Default 9000 (HTTP `0.0.0.0:9000` + mTLS `127.0.0.1:9443`)
- `DATABASE_URL`: Postgres connection string (`aurex_db`)
- `NODE_ENV`: `development` | `production` (gates `productionGate.ts`)
- `JWT_SECRET`: better-auth secret (min 32 bytes, checked by productionGate)
- `VAULT_ENCRYPTION_KEY`: 32-byte hex key for AES-256-GCM (`encryption.ts`)
- `AI_SERVICE_URL`: URL of the FastAPI AI service (`https://127.0.0.1:8000` via mTLS)
- `INTERNAL_API_KEY`: Service-auth capability token mint (`serviceAuthService.ts`)
- `CORS_ORIGIN`: Single origin string (e.g., `http://localhost:3000`)
- `BACKEND_PUBLIC_BASE_URL`: Public URL for file links (`http://192.168.0.107:9000` — must sync with Flutter `kBaseUrl`)
- `STORAGE_PROVIDER`: `local` | `s3`, `LOCAL_STORAGE_PATH`, `STORAGE_BASE_URL`
- `TRUST_PROXY`: `0` | `1` (required in production, affects `clientIp`/`rateLimitKey`)
- `GEOIP_MMDB_PATH`, `VPN_DATACENTER_LIST_PATH`/`VPN_LIST_PATH`, `TURNSTILE_SECRET_KEY`, `DEVICE_REGISTRATION_CAP`, `SESSION_TTL_SECONDS`/`SESSION_ABSOLUTE_MAX_SECONDS` (30d ceiling)

### AI Service (FastAPI)
Required environment variables in `/home/hasan/aurex/ai-service/.env`:
- `GROQ_API_KEY`: Primary LLM `openai/gpt-oss-120b` + Whisper `whisper-large-v3-turbo`
- `CEREBRAS_API_KEY`: Fallback priority 2 `gpt-oss-120b` via `https://api.cerebras.ai/v1`
- `GEMINI_API_KEY`: Fallback priority 3 `gemini-2.5-flash`
- `AI_SERVICE_PORT`: Default 8000
- `PYTHON_ENV`: `development` | `production`
- `BACKEND_URL`: Backend internal URL (`https://127.0.0.1:9443/api/v1`)
- `CERT_DIR`: Absolute path to `ai-service/certs` (overrides `./certs`)
- `INTERNAL_API_KEY`: Must match backend (capability token mint)

---

## Technical Stack & Architecture

### Backend (Node.js + TypeScript + Express)
- **Port**: 9000 (HTTP `0.0.0.0:9000` + mTLS `127.0.0.1:9443` via `src/shared/mtls/certs.ts`)
- **Database**: PostgreSQL with `pg` pool. **NO ORMs**. Raw SQL only. Pool default 10 `src/shared/db/pool.ts:4`.
- **Authentication**: `better-auth` bearer tokens (stored in `flutter_secure_storage`), verified by `jwtTokenVerifierMiddleware.ts` + `sessionMaxAge.ts` 30d absolute ceiling. Legacy `jsonwebtoken` only for RS256 service-auth.
- **Middleware**: `jwtTokenVerifier`, 19 rate limiters (`apiRateLimit.ts:15`, `authRateLimit.ts:70`), `helmet`, `cors` single origin, `globalErrorHandler.ts:6`, `productionGate.ts:28` fail-loud.
- **Storage**: `local` (`./uploads` served at `/files`) or `S3` presigned 1h `src/storage/index.ts:8`.

### AI Service (FastAPI + Python)
- **Port**: 8000 (binds to `0.0.0.0`, mTLS `python-server.pem` + `ca.pem` `main.py:222`)
- **LLM**: Primary Groq `openai/gpt-oss-120b` (priority 1) `model/model_config.py:8` + Fallback Cerebras `gpt-oss-120b` priority 2 + Gemini `gemini-2.5-flash` priority 3 `providers/registry.py:10`. Single source of truth `model_config.py`.
- **STT**: Groq `whisper-large-v3-turbo` `voice/engine.py:234`.
- **Voice Engine**: WeSpeaker ResNet221 (256-dim float32 embeddings) `voice/engine.py:27`, unpinned `wespeaker` in `requirements.txt:13`.
- **Preprocessing**: 
  - Audio: Mono, 16kHz resample, 3s minimum duration `voice/engine.py:73`.
  - Pipeline: Silero VAD (300ms/200ms) -> noisereduce `voice/engine.py:96`. CMVN not implemented (docs claim but code lacks it).
- **Retry Logic**: Per-provider `chat_completion_with_retry` — Groq 3 retries 5s,10s,20s `providers/groq_provider.py:38`, Cerebras 2 retries 3s,8s, Gemini 2 retries 3s,8s. Fallback via `_call_provider_chain` `chat/engine.py:767` (only `PROVIDER_RATE_LIMITED` continues).
- **STT Endpoint**: `POST /voice/stt` — accepts audio file, returns transcription. Used by `chatProvider` voice-note flow.

### Mobile Frontend (Flutter)
- **Device**: Android primary (Huawei STK L21 / TECNO test devices).
- **State**: Riverpod `StateNotifierProvider` (manual `_disposed` guards, **no `autoDispose`** — `grep autoDispose 0` matches) `chat_provider.dart:596`, `voice_provider.dart:212`.
- **Navigation**: GoRouter with `NoTransitionPage` for 6 voice routes `router.dart:80`, `refreshListenable` via `authProvider`.
- **Networking**: Dio singleton `dio_client.dart:14` + JWT + `X-Device-Id` `UuidDeviceFingerprintProvider`, `BaseOptions` `kBaseUrl` `constants.dart:6`.
- **Timeouts**: connect 30s, receive 120s, send 60s `dio_client.dart:14`.

---

## Database Schema & Migrations

### Migration Strategy
- **Consolidation**: `backend/src/database/migrations/B_migration/` contains `migrations_001_to_025.ts` (production merged schema).
- **Execution**: `AUREX_MIGRATION_MODE=production` runs the merged file + 026+ on fresh installs.
- **Current State**: 042 applied (`042_voice_note_columns` adds `messages.audio_url/duration_ms/transcription`). Next migration is **043**. `040_phone_intelligence_cache`, `041_user_activity_log` also applied.

### Core Tables
- **`users`**: `id`, `username`, `email`, `password_hash`, `first_name`, `last_name`, `dob`, `phone_number`, `is_admin`, `voice_lock_enabled`, `voice_registered`, `voice_threshold` (0.65), `first_login_completed`, `better_auth_user_id`, `pending_review`, `is_phone_verified` (040-041 add `pending_review/registration_fingerprint`).
- **`notes`**: `id`, `user_id`, `title`, `content`, `tags[]`, `is_pinned`, `folder`, `category`, `deleted_at` (soft delete), `copied_from`.
- **`passwords`**: `id`, `user_id`, `vault_id`, `site_name`, `site_url`, `username` (site login), `vault_email` (site login), `encrypted_password`, `confirm_password_hash`, `folder`, `category`, `copied_from`.
- **`vaults`**: `id`, `user_id`, `name`, `description`, `master_username`, `master_password_hash`.
- **`voice_registrations`**: `id`, `user_id`, `registered_at`, `status`, `engine` (default: `wespeaker-resnet221`).
- **`betterusers/sessions/verifications`**: better-auth tables (029).
- **`registration_sessions/registration_otps`, `trusted_devices/login_otps/device_session_links`, `login_risk_events`, `phone_intelligence_cache`, `user_activity_log`, `service_auth_nonces`**: Phase D hardening (030-041).

---

## UI/UX & Design System

### Cosmic Gold (ex-Onyx Protocol) — Neural Wave
- **Theme**: Premium Dark / Royal aesthetic. `docs/design-system.md` is canonical (Cosmic).
- **Palette (actual code `frontend/mobile/lib/core/constants.dart:30`)**: 
  - `kBgPrimary`: `#0A0A0D` (OLED Black) — alias `kBg`
  - `kSurface`/`kBgElevated`: `#121217` / `kSurfaceAlt #1E1E26`
  - `kAccentPrimary`/`kAccentGold`: `#FFD668` (Gold) — alias `kAccent` (was `#7C3AED` Violet in Onyx docs)
  - `kSuccess`: `#22C55E`, `kDanger`: `#EF4444`, `kBorder`: `#2A2A33`
  - Legacy Onyx tokens `kOnline #39FF14`/`kAlert #F43F5E`/`kCyan #00F0FF` map via aliases `constants.dart:103` but deprecated.
- **Fonts (actual `shared/theme/theme.dart:25`)**:
  - `Poppins`: HUD, logo, headings, wordmark (`aurexWordmarkStyle` spacing 4.0).
  - `Inter`: General UI, buttons, body text.
  - `Jost`/`Outfit`: Only in `wake_screen:122` + `voice_verification` overlays. `Orbitron` not imported anywhere.
- **Visuals**: 
  - **Neural Wave**: 4 painters — `NeuralWaveVisualizer` 2s ticker `neural_wave_visualizer.dart:1`, `FluidAuraPainter` blurred blobs, `EcgPainter`, `VoiceCentralOrb` `voice_central_orb.dart:1` reacting to `voicePower` 0..1.
  - **Task Stack**: `task_stack_view.dart:97` + 6 `task_widget_*` cards.

---

## AI Tools System (44 Modular Tools — 48 claimed in old docs, 44 actual)

### Organization
Tools live in `ai-service/tools/` organized by category (44 in `chat/engine.py:32` `AUREX_TOOLS` + `tool_executor.py:76` `TOOL_REGISTRY`):
- `vault/`: `get_vaults`, `create_vault`, `update_vault`, `delete_vault` (4)
- `passwords/`: `get_vault_passwords`, `create/update/delete_password`, `move/copy` bulk/category/folder/vault (15)
- `notes/`: `get_notes`, `create/update/delete_note`, `pin_note`, `move/copy` bulk, `rename/delete` folder/category (16)
- `folder/`/`category/`: `list/create/rename/delete` (8)
- `app_control/`: `execute_app_command`, `list_supported_apps` (2) → `PLATFORM_INTENT` directive

### Development Pattern
1. Create function in `tools/[category]/[ops].py`.
2. Add to `TOOL_REGISTRY` in `tools/tool_executor.py`.
3. Add definition to `AUREX_TOOLS` in `chat/engine.py` (single source, `model_config.py` for model).
4. Ensure ID resolution logic (LLM passes "Twitter" -> Python resolves to `id=12` via `GET /vaults` substring filter `tools/passwords/update.py:8`).

---

## Hands-Free Loop (Always Listening)
The voice chat features a autonomous loop implemented in `ChatNotifier`:
1. **Listen**: `AudioRecorder` starts.
2. **Silence Detection**: Triggers processing after 1.5s of silence below -45dB.
3. **Process**: Sends audio to STT -> AI -> returns text.
4. **Respond**: Displays AI text (Jost font) + dynamic widgets.
5. **Resume**: Automatically restarts the loop after AI finishes responding (500ms delay).

---

## Absolute Rules — Read Before Every Single Action

### Code Style
- **Strict Typing**: No `any` types in TypeScript.
- **Error Handling**: Never swallow errors; pass to `next(err)` in Express.
- **Async Guards**: `if (_disposed) return;` before every `state =` update in Flutter providers.
- **One responsibility per file**: Never mix controller and service logic.

### Architecture Rules
- **Security**: `isVoiceVerified` is volatile (memory-only). Re-verify on app restart.
- **Database**: IF NOT EXISTS in all migrations. Foreign keys must have ON DELETE CASCADE.
- **Router**: Use exact string matching for voice routes in `router.dart`.
- **STT**: 3000ms minimum recording duration enforced for all voice screens.

---

## Agent Team — Use This for Every Task
Every prompt goes to `team-lead` first.

1. `team-lead`: Orchestrates sequence and dispatches agents.
2. `architecture-manager`: DESIGN BEFORE CODE (no exceptions).
3. `web-backend-engineer`: Node.js, Raw SQL, Migrations.
4. `ai-engineer`: Python, Chat Engine, Tool Registry, Model Config.
5. `flutter-backend-engineer`: Riverpod, Services, Platform Channels.
6. `flutter-ui-designer`: CustomPainters, Animations, Neural Wave assets.
7. `code-reviewer`: AFTER EVERY IMPLEMENTATION.
8. `security-specialist`: Required for auth/data-isolation features.
9. `tech-docs-writer`: ALWAYS LAST. Sequential naming in `/docs/`.

---

## Phase Roadmap (Phases 1 to N)

### ✅ Phase 1, 2A, 2B (COMPLETE)
Foundations, CRUD APIs, 48 AI Tools, Voice registration flow.

### ✅ S8/S9/Prompt P (COMPLETE)
WeSpeaker Migration, Neural Wave Visuals, Always Listening Mode, Groq Rate Limit Fix.

### 🔄 Phase 3: App Control (CURRENT)
Voice commands -> Android Intents via Flutter Platform Channels.
- Target apps: WhatsApp, Instagram, Snapchat, YouTube, PUBG, Clash of Clans.

### ⏭ Phase 4: Local Intelligence
Local LLM (Ollama Qwen2.5:3b), Wake-word detection (Hey Aurex).

### ⏭ Phase 5: ThinkBox
fleeting ideas lab, 30-day soft delete, semantic linking.

### ⏭ Phase 6: Life Planning
Germany Scholarship Tracker, Board Exams Study Plan, Personal Goal engine.

### ⏭ Phase 7: Ecosystem
Next.js 14 Admin Dashboard (Royal Dark), cross-platform desktop clients.

### ⏭ Phase N (677899+)
Universal Artificial General Intelligence (AGI) Integration.

---

## When You Are Unsure
1. Read the Obsidian vault at `/home/hasan/Memory/claude-aurex/`.
2. Check `08-claude-handoff.md` and `05-decisions-log.md`.
3. Bilingual Mode: Hasan speaks English and Urdu. Match his language in responses.
4. Ask Hasan ONE clarifying question.
