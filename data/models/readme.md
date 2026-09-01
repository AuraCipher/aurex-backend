# data/models/

Local-AI model catalog data for Aurex backend.

## Files

| File | Purpose | Used by code? |
|------|---------|---------------|
| `models_catalog.json` | **Source of truth** — served by `/ai/models` endpoint. Loaded at boot by `modelsCatalog.ts`. | Yes |
| `models_unified.json` | Full catalog backup — all 7 original models. Not served unless swapped in `.env`. | No |
| `models_list.json` | Read-only reference — all 12 shortlisted models. No code reads this. | No |

## models_catalog.json

The active catalog. Backend loads this at boot and serves it via the JWT-protected `/api/v1/ai/models` endpoint. Flutter app fetches from that endpoint — never reads this file directly.

Currently contains **1 manually verified model**:
- **Qwen2.5-1.5B-Instruct** — First working on-device model (2026-09-01)

To add more models: test on device → add entry here → backend auto-serves on next boot.

Schema: `{ models: [RawModelEntry...] }` — see `modelsCatalog.ts` for field mapping. Extra fields (`testedOn`, `testResults`, `knownIssues`) are ignored by the parser.

## models_unified.json

Full catalog backup from Google AI Edge Gallery + Aurex additions (7 models). Not currently served — kept as reference and fallback. To use: set `MODEL_CATALOG_FILE=./data/models/models_unified.json` in `.env`.

## models_list.json

Shortlisted models for potential inclusion in the active catalog. This is a planning/reference file:

- 12 models across Gemma, Qwen, Phi, DeepSeek, and FunctionGemma families
- Covers low (4GB), mid (6GB), high (8GB+) RAM tiers
- Includes text, vision, audio, and function-calling capabilities
- Not consumed by any code — use this when deciding what to add to `models_catalog.json`

## Config

Catalog source is set via `MODEL_CATALOG_FILE` in `.env`:

```
MODEL_CATALOG_FILE=./data/models/models_catalog.json
```

Default in code: `./data/models/models_catalog.json` (`config.ts:242`).

## History

| Date | Event |
|------|-------|
| 2026-08-26 | Initial catalog created from Google AI Edge Gallery + Aurex additions. 7 models in `models_unified.json`. |
| 2026-08-26 | Qwen2.5-1.5B downloaded via backend proxy. Failed to initialize — `file_format_util.cc` rejected file without `.litertlm` extension. |
| 2026-09-01 | Root cause identified: backend URL ended in `/download` instead of `/download.litertlm`. Fixed by appending `.litertlm` to URL path. |
| 2026-09-01 | Qwen2.5-1.5B successfully initialized on TECNO KL6 via OpenCL GPU. 3.3 tokens/sec decode. |
| 2026-09-01 | Added singleton engine pattern — avoids 100s GPU recompilation on screen navigation. |
| 2026-09-01 | Created `models_list.json` (12 shortlisted) and `models_catalog.json` (1 verified). |
| 2026-09-01 | Backend switched to serve from `models_catalog.json`. Updated `.env` `MODEL_CATALOG_FILE`. |
| 2026-09-01 | Fixed UI: back navigation, state mapping, "Open in Chat" flow, engine singleton, catalog file config. |

## Adding a New Model

1. Test on device: download, init, inference, benchmark
2. If working: add to `models_catalog.json` with test results
3. Backend serves it on next restart
4. Update `LitertlmEngine._modelTypeFor()` in Flutter if new model type
