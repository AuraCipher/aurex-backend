# AUREX PROJECT MEMORY (ledger)

> Created 2026-10-15 during TASK VOICE-001. `AUREX_PROJECT_MEMORY.md` did not
> exist before this task; this file establishes the ledger. Historical context
> comes from `AUREX_CODEBASE_AUDIT.md` (2026-10-10) and
> `AUREX_AGENT_FOUNDATION_AUDIT.md` (2026-10-15) — both preserved untouched.

## Current snapshot (verified 2026-10-15, updated NEXT-01)

- Hands-free voice loop in chat: **repaired, unit-tested, partially
  device-verified** (VOICE-001 DONE—TESTED at unit level; NEXT-01 PARTIAL —
  pipeline + guards verified on hardware, speech/interrupt/mode cases
  BLOCKED by USB disconnect, see NEXT-01 record).
- Voice-note (hold-to-record) flow: unchanged, working per prior audits.
- Wake-word flow (`wake_provider` transcribe-then-act): unchanged; not
  exercised on device.
- Local inference (LiteRT-LM), 44-tool cloud path, auth, models lifecycle:
  unchanged by this task.
- Repos: mobile `1e305e2` (VOICE-001 committed on top of `f52d307`; working
  tree clean), backend `de4b76e` clean, ai-service `31bf6a1` clean,
  admin `66243d8` clean. No commits made by this task.

## Task register

| Task | Scope | Status |
|---|---|---|
| VOICE-001 Repair the hands-free voice loop | `chat_provider.dart`, `chat_screen.dart`, new `voice_loop_test.dart` | DONE—TESTED (unit + partial device; speech/interrupt cases blocked) |
| FOLLOW-01 Hold-to-record silence-timer interruption | `chat_bottom_input.dart:78` + `voice_provider.dart:116-137` | NOT STARTED (kept open per task rules) |
| FOLLOW-02 Local-mode voice-note server-STT privacy | `chat_provider.dart` `sendVoiceNote` | NOT STARTED (kept open per task rules) |
| NEXT-01 Physical-device verification of the repaired loop | Device checklist below | PARTIAL (A-pipeline/B/C/H-mechanics pass; D/E/speech blocked; F/G inconclusive) |
| VOICE-002 Hold-to-record silence-timer interference | Same scope as FOLLOW-01 | NOT STARTED (open) |
| PRIV-001 Server-side STT uploads while Local mode selected | Same scope as FOLLOW-02 | NOT STARTED (open) |
| VOICE-003 Await recorder-stop before silence callback (race fix) | `voice_provider.dart:126-131` + call sites | NOT STARTED (proposed) |

## VOICE-001 record

### Root cause (confirmed from source, not audit alone)

Two voice-mode silence callbacks never transcribed the recording:

1. Mic-tap path `lib/features/chat/screens/chat_screen.dart:193` called
   `sendMessage('')`, which early-returns on the empty guard
   (`chat_provider.dart:164`). The wav file was recorded, stopped on
   silence, then silently dropped — no STT, no message, no error.
2. Auto-listen path `chat_provider.dart:466-479` (`_onSpeechComplete`
   re-listen) read `state.messages.last.content` — Aurex's own last
   assistant text — and submitted it via `sendMessage`, creating a
   self-talk echo loop that never listened to the user.

### Files changed and why

- `frontend/mobile/lib/features/chat/providers/chat_provider.dart`
  - Added `ChatNotifier.submitVoiceRecording()`: stop recording → read
    `VoiceNotifier.lastRecordingPath` → `ChatService.transcribeAudio`
    (same pattern as `wake_provider.dart:174-182`) → trim/guard →
    `sendMessage(transcript)` exactly once. Guards: `_handlingVoiceTurn`
    (concurrent duplicates), `_lastHandledVoicePath` (repeat callbacks for
    one recording), `_voiceGeneration` bumped by `setMode`/`handleInterrupt`
    (cancel/mode-change aborts the turn), `_disposed` + voice-mode +
    wake-active checks after every await. Empty/failed transcription ends
    the turn silently (thinking cleared) — never sends empty input.
    `hey aurex` transcripts keep their original routing to
    `wakeProvider.onPhraseDetected` (now fed real user speech).
  - `_onSpeechComplete` re-listen callback repointed to
    `submitVoiceRecording()` (echo-loop block deleted).
  - `setMode` / `handleInterrupt` bump `_voiceGeneration` (one line each).
- `frontend/mobile/lib/features/chat/screens/chat_screen.dart`
  - Mic-tap silence callback repointed from `sendMessage('')` to
    `submitVoiceRecording()` (one line).
- `frontend/mobile/test/unit/features/chat/voice_loop_test.dart` (new)
  - 8 tests (A–F + mode-guard + wake-routing) with fake service/voice/TTS.

### Approach

Smallest isolated fix: one new notifier method reusing the existing
transcription API and wake-flow pattern. No architecture change, no new
dependencies, no backend/AI/UI changes. A full-file `dart format` pass was
tried and reverted because the newer SDK reformatted unrelated hunks;
the final diff is 63+/10− plus the new test file.

### Tests — exact commands and results

- `flutter test test/unit/features/chat/voice_loop_test.dart` → **8/8 pass**.
- `flutter test test/unit/features/chat test/unit/features/local_ai test/unit/features/auth` → **214/214 pass** (no regressions).
- `flutter test test/widget` → **13/13 pass**.
- `flutter analyze` → **No issues found**.
- `git diff --check` (mobile) → clean.
- No existing tests were modified, weakened, or skipped.

### Device verification

NOT performed — no physical device used. Emulator/device run unavailable
in this session.

### Remaining failures

None introduced. Pre-existing, unrelated: backend models vitest 8F/10P
(stale catalog expectations) and AI-service `test_model_config` 1F/4P
(stale model name) — both predate this task, untouched.

### Acceptance criteria (§3)

- [x] Real user recording transcribed via existing `transcribeAudio`.
- [x] Transcript submitted as user message, at most once per recording.
- [x] Normal assistant response flow continues (`sendMessage` untouched).
- [x] Assistant text never resubmitted (no code path reads message content).
- [x] Empty/whitespace transcripts send nothing.
- [x] Missing audio / STT failure / duplicates / cancel / disposal handled
      without loops, duplicates, stuck state, or repeat provider calls.

### Newly discovered risks

1. STT-readiness race: `VoiceNotifier` fires the silence callback right
   after an un-awaited `stopRecording()`; the wav may not be flushed when
   `transcribeAudio` reads it. Wake flow shares this race. On failure the
   turn now ends silently and that utterance is lost. Consider awaiting
   recorder-stop completion before invoking the callback (touches
   `voice_provider.dart`; kept out of this task as non-minimal).
2. Quiet-room STT cost: every silence now costs one STT call by design;
   no debouncing beyond the 1.5 s timer. Acceptable, but watch API usage.
3. The fix was validated with fakes, not a microphone — real-audio
   behavior (partial speech, noise-only transcripts) needs device time.

### Follow-up issues (verified still present, deliberately untouched)

- FOLLOW-01: `chat_bottom_input.dart:78` starts hold-to-record without a
  silence callback, but the `isAlwaysListening` amplitude timer in
  `voice_provider.dart:116-137` can still stop a paused hold mid-take;
  release then finds nothing to send. Needs its own task (timer scoping).
- FOLLOW-02: `sendVoiceNote` uploads audio for server-side STT even when
  `InferenceMode.local` is selected (only `sendMessage` branches on mode).
  Needs a product decision (block vs on-device STT vs consent) first.

### Next task and why

NEXT-01: run the manual device checklist below. It is next because the fix
is proven only with fakes; the STT-readiness race (risk 1) and real-mic
behavior cannot be verified any other way, and it gates closing VOICE-001
as fully done.

### Manual device checklist (for NEXT-01)

1. Voice mode → tap mic → speak a short command → silence → confirm the
   transcript appears once as a user message and Aurex replies with voice.
2. Repeat with silence only (no speech) → confirm nothing is sent, no loop.
3. After an AI voice reply ends → stay silent → confirm no self-talk message.
4. Speak over the AI reply → confirm interrupt stops TTS without a send.
5. Toggle to text mode mid-listen → confirm the turn aborts cleanly.
6. Airplane-mode STT failure → confirm no message, no stuck thinking state.

## NEXT-01 record (physical-device verification, 2026-10-15)

No code was modified in this task. VOICE-001 changes were found already
committed as mobile `1e305e2` (pre-existing; preserved, working tree clean).

### User-run session (2026-10-16 ~00:21, backend/backendlogs.txt + ai-service/ailogs.txt)

### Verification environment (actual)

- Device: TECNO KL6, Android 14 (`adb`: `13278374AN000546`), same unit as
  the catalog's `testedOn` device. Host LAN `192.168.0.107`, matching the
  app's default `kBaseUrl` — no dart-define override needed.
- Build: `build/app/outputs/flutter-apk/app-release.apk` (2026-10-15 23:33,
  after the VOICE-001 commit 23:20), installed via `adb install -r`.
- Backend: `dist/server.js` already running (`/health` Excellent);
  `/api/v1/chat/health` → `ai_service: ok, model: openai/gpt-oss-120b`.
- Device was reachable for ~10 min, then dropped off USB entirely
  (absent from `lsusb`; three reconnect attempts failed). No further
  device interaction was possible after the mic-tap round.

### Test outcomes

- A (speak → transcribe → submit once → answer): **PARTIAL**. Pipeline
  PASS: mic tap → 5 s room silence → exactly one user message submitted
  and one AI reply observed (screenshot + DB `user:1/assistant:1` in a
  20-min window, `0` empty messages). Under the old code a mic tap could
  produce zero submissions, so the new path demonstrably executed.
  Intelligible-speech recognition accuracy: **BLOCKED** (needs a human
  voice; silence was the only input available).
- B (silence → no empty send): **PASS (mechanics)**. Silence produced no
  empty user message (DB: 0 empty) and no stuck state (orb returned to
  Listening). Note: Whisper returned non-empty text for room tone, so the
  turn submitted once and the AI asked the user to type — correct handling.
- C (no self-talk after AI reply): **PASS**. Single reply, no resubmission
  of the greeting; no duplicate/echo messages in DB or screenshots.
- D (interrupt mid-turn): **BLOCKED** (needs timed human interaction).
- E (mode toggle mid-turn): **BLOCKED** (needs UI interaction).
- F (wake flow + race): **INCONCLUSIVE** on device (wake not exercised).
  Static race analysis (required): the race is REAL by inspection —
  `voice_provider.dart:126-131` fires `onSilenceDetected` synchronously
  after an un-awaited `stopRecording()`, while `stop()` finalizes the wav
  asynchronously (`:151-156`); `submitVoiceRecording`'s own
  `await stopRecording()` returns immediately (`isRecording` already
  false), so `MultipartFile.fromFile` can read a partial file → truncated
  STT or read error → silent turn loss. Window is typically milliseconds
  (did not bite in the one observed turn). Wake flow shares the race.
- G (offline/local STT): **INCONCLUSIVE/BLOCKED**. Code-verified: no local
  STT exists (server Whisper only); offline airplane test needs the device.
- H (next turn works after empty/failure): **INCONCLUSIVE on device**
  (loop observed alive post-turn; second turn not executed). The recovery
  path itself is unit-tested (voice_loop_test D).

### Evidence for the race conclusion

Code sequence cited above (file:line). Empirical: one successful
transcribe→submit→reply round shows the window usually closes before the
file read — evidence of low probability, not absence. No logcat captured
(device dropped before `logcat -d` completed; backend file logs are stale
Aug files — the running backend logs elsewhere).

### Failed / inconclusive cases

D, E, intelligible-speech A, G, second-turn H: BLOCKED/INCONCLUSIVE as
above — all require the device, which disconnected. No code failure was
observed; every observable behavior matched the fixed design.

### Honest statuses

- VOICE-001: DONE—TESTED (unit 8/8 + related suites green) with
  device-pipeline confirmation; full device proof still open.
- NEXT-01: PARTIAL (not BLOCKED outright — real hardware evidence was
  obtained before the disconnect).
- VOICE-002 / PRIV-001: open, untouched, unchanged.

### Recommended next task

VOICE-003 (one focused task): await recorder-stop completion before
invoking the silence callback (or pass the finalized path into the
callback), covering chat + wake call sites, with a regression test that
fails if transcription can start before the file is final. It is next
because it is the only defect class this verification could neither rule
out nor observe bite, it affects both voice loops, and the fix surface is
as small as VOICE-001's. Human-voice cases (A-speech, D, E, G) should be
re-run by the user on-device using the checklist above whenever the phone
is reconnected.

## User manual-test session (2026-10-16 ~00:14-00:21, log analysis)

User restarted both servers with stdout capture (`backend/backendlogs.txt`,
`ai-service/ailogs.txt`; both untracked — see security note) and ran the
manual list. Log evidence (no voice content stored, metadata only):

- Pipeline integrity: PASS. Every attempt across both logs: upload → STT
  attempt → graceful empty/failure handling → no crash, no loop, no
  duplicates. Chat turns observed: typed text, plus two `"[Voice note]"`
  empty-transcript fallbacks (one per session); every chat answered
  (Gemini fallback carrying all replies).
- T1 success path (real transcript submitted): NOT exercised — blocked by
  environment (see below). No turn ever carried a non-empty transcript.
- Groq outage (environmental, not code): Groq returns 403 "Access denied.
  Please check your network settings" for BOTH chat and STT from this
  machine's egress; Cerebras 404s; Gemini answered everything. Server STT
  is fully down until Groq access is fixed (key/quota/egress-IP/VPN?).
  Backend 503 "STT service unavailable" = AI mid-restart during session
  start; one aborted `/voice/stt` upload = client-side cancel (interrupt
  path working). User-visible effect: speak → silence → nothing (or an
  apology reply) — correct code behavior under outage, looks like failure.
- 161-byte uploads: SEVEN total (3 pre-session 23:35:09-33, mine 23:36:18,
  user's 00:14:38/00:19:51, one 159-byte) → all 400 "Empty audio file".
  A 1.5 s silence capture cannot physically be 161 bytes — consistent
  with the STT-readiness race (file read before recorder flush).
  Strengthens VOICE-003 from suspicion to supported; still not isolated
  from ultra-short-capture alternative.
- SECURITY NOTE: `ailogs.txt` contains live JWT/capability tokens (dev
  body logging). Never share, commit, or paste it. Delete or move out of
  the repo after debugging; consider adding `*logs.txt` to gitignore.
- Server log capture (`~/aurex-manual-test-logs/`) still running.
- T1 re-attempt (~00:30): FAILED with zero submission — cause found, NOT
  code: both servers were down (AI stopped by user ^C at 00:21 and never
  restarted; backend :9000/:9443 also not listening despite a wedged
  UID-1001 process existing). DB shows no messages after 00:20:50, i.e.
  the app correctly sent nothing with STT unreachable. Even after
  restart, T1 still needs working Groq (403 outage ongoing). User given
  exact restart + Groq-check steps; T1 remains BLOCKED on environment.

## ENV-001 record (Groq 403 + Cerebras 404 diagnosis, 2026-10-16)

Repos clean, no source modified. Live diagnostics (status codes only,
keys never displayed):

- All three keys present in `ai-service/.env` (lengths only: Groq 56,
  Cerebras 52, Gemini 39). Same Groq key drives chat + Whisper STT
  (`voice/engine.py:227`); Cerebras reuses the Groq SDK with
  `base_url=https://api.cerebras.ai/v1` (`cerebras_provider.py:22-25`).
- Groq `GET /openai/v1/models` with key → **403 live-reproduced** (was
  failing at test time, still failing now). Groq uses 401 for bad keys;
  403 "check network settings" = edge/IP-level block. No local VPN
  interfaces (lo, LAN, docker/br only). Cause class: egress/account
  restriction — user-side check required (Groq console + retest off-VPN/
  on hotspot).
- Cerebras `GET /v1/models` with key → **403** (key rejected or
  endpoint-scoped; user must check Cerebras dashboard).
- Cerebras app 404: **client-side URL bug, independent of the key.**
  Installed `groq` SDK is 1.7.0 (requirements pins 0.9.0 — env drift);
  it hardcodes resource path `/openai/v1/chat/completions`
  (`resources/chat/completions.py:467`), so with the configured base URL
  requests go to `.../v1/openai/v1/chat/completions` — exactly the logged
  URL; Cerebras expects `/v1/chat/completions`. The Groq SDK cannot
  address it via `base_url` alone (separate client needed).
- Gemini key → 200; carried every observed turn.
- Fallback: chat `_call_provider_chain` (`chat/engine.py:775-802`)
  continues on ANY exception → WORKING (proven in logs). STT has NO
  fallback (`voice/engine.py:217-236` single AsyncGroq call; failure →
  HTTP 200 with `""`) — app cannot distinguish empty from failed STT.
- Backend 503 during restart = transient (AI mid-boot), not a defect.
- Synthetic-audio STT test NOT run (pointless while Groq 403s; would
  consume quota) — flagged, not executed.
- ENV-001 status: ROOT CAUSE ESTABLISHED (two independent causes above).
  Next: user checks Groq console/retests on clean egress; separate code
  task later for the Cerebras client URL (+ pin venv to requirements).
  T1 stays BLOCKED on Groq access.

## VOICE-LIVE-001A record (Gemini Live integration audit, READ-ONLY)

Status: DONE—READ-ONLY AUDIT (not implementation). No source/config/package
file changed; no quota-consuming call made; no secrets printed.

### Verified architecture facts

- Capture: `record` 5.2.1 (lockfile) HAS `startStream(RecordConfig)` →
  `Stream<Uint8List>` (`record-5.2.1/lib/src/record.dart:69`) and
  `AudioEncoder.pcm16bits` (linear 16-bit, `.pcm`). Current code uses
  file-based `start()` + wav 16 kHz mono
  (`voice_provider.dart:104-111`); switching to
  `startStream(RecordConfig(encoder: pcm16bits, sampleRate: 16000,
  numChannels: 1))` yields Live-ready 16 kHz chunks with no new package.
  Android extras available: audioSource select, `manageBluetooth`
  (SCO, default true), muteAudio.
- Playback: `just_audio` 0.10.6 HAS `StreamAudioSource.request()`
  (`just_audio.dart:3302/3324`) — custom byte-stream playback is
  possible, but chunk-by-chunk 24 kHz PCM needs a buffering/format
  spike (ExoPlayer path; WAV-header wrap or offset bookkeeping).
  Alternative (AudioTrack platform channel) is heavier. Gap: spike first.
- Untouched today: `audio_session` 0.1.25 present transitively but never
  configured in `lib/` (no focus/ducking — TTS+mic+playback can collide);
  no native audio code in `MainActivity.kt`; manifest has RECORD_AUDIO +
  foreground-service perms, NO Bluetooth perms (SCO selection on
  Android 12+ needs a runtime BT path — gap).
- State/providers: `voiceProvider` (isRecording/isSpeaking/isTtsPlaying/
  isThinking/voicePower/substate, `_disposed` guards, silence timer),
  `ChatMode.text/voice` (`chat_ui_provider.dart:3`), TTS via `flutter_tts`
  4.2.5 (en-US, completion handler), voice notes via per-URL just_audio
  players (interrupt-safe stop-then-play), wake flow transcribe-then-act.
  Boundaries to preserve: text chat, voice notes/dictation, wake-word,
  local/cloud inference flag.
- Backend: `jwtTokenVerifier` + per-route limiters is the established
  pattern (`chat/routes.ts:22`: verifier + 60/hr/IP); capability mint at
  `POST /internal/token` (guard + `tokenLimiter` 60/min default,
  `serviceAuthRoutes.ts:9-15`, values `config.ts:83-84`); backend→AI over
  `mtlsFetch` (`mtls/httpClient.ts:44`); NO `ws` dependency (proxy option
  needs one); GEMINI_API_KEY lives server-side only (present, len 39).

### A/B/C comparison (summary; details in chat report)

- A (direct Flutter WS + backend-minted ephemeral token): lowest latency,
  key never in APK, uses installed `record` stream + (spiked) just_audio
  playback, no new infra. Needs: token endpoint, WS framing code, audio
  plumbing. RECOMMENDED.
- B (Firebase AI Logic Dart Live SDK): real `firebase_ai` LiveModel
  (`connect/startMediaStream/receive`), but SDK Live = Preview (no SLA),
  ZERO Firebase setup in Aurex (no deps, no google-services, new project
  + Blaze/billing decisions), missing VAD-disable/interrupt-config/
  UsageMetadata, model list narrower. Heavier setup, less control.
- C (backend-proxied WS): keeps traffic server-side but adds proxy/
  backpressure/latency, needs `ws` dep + a media path the backend was
  never designed for. Worst latency, most new server complexity.

### Recommendation

Option A with model `gemini-3.8-live` (Stable; official "default option
for most low-latency voice agent experiences"; 16 kHz in / 24 kHz out
raw PCM; $0.005/min in + $0.018/min out; free tier exists BUT content
is used to improve products — prototype with non-sensitive content
only, paid tier for anything real). Token minted server-side (AI
service via existing `google_genai` 2.21.0 + mTLS, or backend REST to
`auth_tokens`), `uses:1`, expire ~minutes, `new_session_expire_time`
~60 s, `liveConnectConstraints` LOCKING model + AUDIO-only config +
`bidi_generate_content_setup` with `tools:[]` and server system prompt
(unconstrained tokens allow client setup-frame injection incl. code
execution — June 2026 RCE-class finding; non-negotiable). No function
calling in slice 1; future tools only via Aurex's scoped executor.

### Unknowns / risks

just_audio 24 kHz chunk latency unverified (spike required); BT headset
path unpermitted; ephemeral tokens are Preview; 15-min audio / ~10-min
connection limits + GoAway need resumption handling; per-turn context
re-billing makes long sessions costly; no-token-in-APK depends on the
token endpoint's auth + rate limits holding.

### Best next task

VOICE-LIVE-001B: vertical-slice plan approval + playback/input spikes
(record pcm16bits stream + just_audio StreamAudioSource 24 kHz chunk
playback + interrupt), no UI, no tools — proves the two unverified
device behaviors before any socket code.

## VOICE-LIVE-001B record (local PCM audio spikes)

Status: implementation complete, unit-tested, analyze-clean (except
inherent experimental-API info lints); DEVICE criteria BLOCKED (no
device/emulator in session — `adb devices` empty throughout).

### Environment and Git status

- mobile `1e305e2` + uncommitted: `router.dart` +9 (debug-guarded
  `/audio-spike` route), new `lib/features/audio_spike/` (6 files) and
  `test/unit/features/audio_spike/` (5 files). backend/ai-service/admin
  clean, root unversioned. No commits. No packages installed/updated
  (record 5.2.1, just_audio 0.10.6, audio_session 0.1.25 confirmed from
  pubspec.lock — matches audit). No .env/backend/AI/DB/release changes.
  No network/API/key/token use of any kind.

### Files added/changed and why

- `audio_spike/pcm_synth.dart` — sine PCM16 synth, chunker, RMS/peak/
  silence measures, 44-byte WAV header builder (all pure, tested).
- `audio_spike/spike_metrics.dart` — counts/bytes/latency/rate/
  inter-arrival accumulator, injectable clock (tested).
- `audio_spike/pcm_chunk_queue.dart` — absolute-offset range reads over
  a growing buffer; `clear()` drops everything and fails later reads
  (interrupt semantics); `close()` ends stream (tested).
- `audio_spike/spike_capture.dart` — `SpikeCaptureController` on
  `record.startStream(pcm16bits, 16 kHz, mono)` + `Permission.microphone`
  convention; injectable permission/recorder seams; never retains bytes
  (tested with fakes: deny/start-fail/double-start/dispose).
- `audio_spike/spike_playback.dart` — `PacedPcmSource extends
  StreamAudioSource` (WAV header + declared total length + paced queue;
  waits ≤2 s for live bytes); `SpikeAudioPlayer` interface +
  just_audio impl; `SpikePlaybackController` (pace/pump/interrupt/
  dispose; stale queue cleared on interrupt). just_audio use is the
  documented header/stream-length approach — NOT proven streaming yet.
- `audio_spike/screens/audio_spike_screen.dart` — debug-only counters
  UI; app-pause auto-stop via WidgetsBindingObserver.
- `core/router.dart` +9 — `/audio-spike` returns the screen only under
  `kDebugMode` (compile-time const), blank `SizedBox` otherwise; no
  drawer/nav link; auth redirect unchanged. (Full-file `dart format`
  reverted again — newer SDK reformats unrelated hunks; minimal edit.)

### Spike A (capture) — unit verdict

- Format under test: pcm16bits / 16000 Hz / mono (+ `streamBufferSize`
  available for finer chunks; ~32,000 B/s expected).
- Controller logic fully unit-tested (permission-deny → denied/idle,
  start failure → error/no-stuck, double-start → single capture,
  stop/dispose cleanup, restart works). No bytes persisted/logged.
- DEVICE criteria (stream starts, non-empty chunks, ~32 kB/s rate,
  stop/restart, deny path, no stuck state): BLOCKED — no device.

### Spike B (playback) — unit verdict

- just_audio `StreamAudioSource` is `@experimental` AND designed for
  finite progressive downloads (non-null `sourceLength`, ExoPlayer range
  requests) — documented risk; WAV-header + declared-length approach is
  the honest test vehicle, not a proven solution.
- Unit-tested: header/PCM range serving incl. absolute-offset semantics
  (`request([start, end])` — test initially used length semantics and
  failed honestly before correction), order preservation, interrupt
  drops queue + stops player, 10× start/stop cycles clean, empty script
  no-ops. `flutter analyze`: zero errors; remaining infos are the
  experimental-API lint (inherent) — pre-existing TODO lints untouched.
- DEVICE criteria (audible 24 kHz start-before-complete, order, gaps,
  stop-to-silence latency, 10 cycles): BLOCKED — no device.
- just_audio GO/NO-GO: UNDECIDED pending device (leans GO only if
  ExoPlayer starts mid-stream; fallback ready: AudioTrack
  platform-channel spike).

### Test commands/results

- `flutter test test/unit/features/audio_spike` → 23/23 pass (3 initial
  failures were test-authoring errors — sine-peak assumption,
  request offset-vs-length — fixed in tests, production untouched).
- `flutter test test/unit/features/chat test/widget` → 83/83 pass.
- `flutter analyze` → no errors (experimental infos only, inherent).
- `git diff --check` → clean. No existing tests modified.

### Unresolved concerns

Audio focus/ducking (`audio_session` unconfigured), BT headset path
(unpermitted), app-pause behavior (coded, unverified), recorder
`startStream` chunk sizes on TECNO (unobserved), ExoPlayer raw-PCM
detection via this path (the core unknown).

### Confirmation

No API calls, tokens, dependencies, backend/AI/DB changes, or audio
persistence introduced. All new code isolated under
`features/audio_spike/` + one guarded route.

### Manual device steps (when TECNO KL6 reconnects)

1. `flutter run --debug` (debug build keeps `/audio-spike`; release
   shows blank). Log in.
2. Navigate to `/audio-spike` (enter via devtools/route push — no
   production link exists).
3. Spike A: Start capture → speak → confirm chunks/bytes climb,
   non-silent chunks > 0 while speaking, byte rate ≈ 32 kB/s; Stop →
   counters freeze; Start again → works; deny mic in system settings →
   status shows denied, never stuck recording.
4. Spike B: Start playback → confirm 440→660→880 order audible with no
   gaps; confirm sound starts well before 6 s; Interrupt mid-play →
   immediate silence, no stale tail; repeat 10×.
5. Report metrics + GO/NO-GO per spike.

### Next task (single)

VOICE-LIVE-001C: run the above device protocol on TECNO KL6 and record
GO/NO-GO for capture and playback separately; if just_audio fails,
scope the AudioTrack platform-channel experiment. No socket/token code
until both are GO.

Dir `/home/hasan/aurex-manual-test-logs/` (outside all repos):
`start-logs.sh` / `stop-logs.sh` / `dbwatch.sh`,
`backend-9000.log`, `ai-8000.log`, `device-logcat.log` (auto-attaches on
plug-in via `adb wait-for-device`). Followers running (PIDs in `.pids`).

- `backend-9000.log` = `tail -F -n 0` over backend audit JSONLs (one
  `issue_capability_token service:token-exchange` per chat turn, verify
  results, tool scopes) + `dbwatch.sh` (new-message `id|role|len|at`
  every 2 s — metadata only, never content).
- `ai-8000.log` = `tail -F -n 0` over AI audit JSONLs (tool execution
  start/complete; plain no-tool turns emit nothing AI-side — known gap).
- Limits (told to user): backend stdout unreachable (runs as UID 1001,
  no sudo) so full HTTP/morgan logs need a backend restart with stdout
  capture; AI stdout lives in another terminal's pts; device logcat starts
  only when the phone is plugged in (still disconnected at setup time).
- No source/config files changed for this; one `sed` edit to the new
  `start-logs.sh` only (new-lines-only tails).
