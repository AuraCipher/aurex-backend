import { Router } from "express";
import multer from "multer";
import { apiLimiter } from "../../../middlewares/apiRateLimit";
import { jwtTokenVerifier } from "../../auth/v1/signIn/jwtTokenVerifierMiddleware";
import { registerCalibration, finalizeRegistration, registerVoice,
  verifyVoice,
  resetVoice,
  toggleVoiceLock,
  getVoiceHistory,
  changePassphrase,
  transcribeAudio,
  saveVoiceNote,
} from "./voiceController";

const voiceRouter = Router();

// Multer config — store audio in memory buffer for forwarding to FastAPI
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max audio file
  },
  fileFilter: (_req, file, cb) => {
    // Accept common audio MIME types
    const allowedMimes = [
      "audio/wav",
      "audio/wave",
      "audio/x-wav",
      "audio/mpeg",
      "audio/mp4",
      "audio/aac",
      "audio/ogg",
      "audio/webm",
      "audio/x-m4a",
      "audio/m4a",
    ];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported audio format: ${file.mimetype}`));
    }
  },
});

// POST /api/v1/voice/register — register voiceprint + passphrase
// Expects multipart form: audio1 (file), audio2? (file), audio3? (file) + passphrase (text)
voiceRouter.post(
  "/register",
  jwtTokenVerifier,
  upload.fields([
    { name: "audio1", maxCount: 1 },
    { name: "audio2", maxCount: 1 },
    { name: "audio3", maxCount: 1 },
  ]),
  registerVoice
);

// POST /api/v1/voice/register-calibration
voiceRouter.post(
  "/register-calibration",
  apiLimiter,
  jwtTokenVerifier,
  upload.fields([
    { name: "audio1", maxCount: 1 },
    { name: "audio2", maxCount: 1 },
    { name: "audio3", maxCount: 1 },
    { name: "audio4", maxCount: 1 },
    { name: "audio5", maxCount: 1 },
    { name: "audio6", maxCount: 1 },
    { name: "audio7", maxCount: 1 },
    { name: "audio8", maxCount: 1 },
  ]),
  registerCalibration
);

// POST /api/v1/voice/finalize-registration
voiceRouter.post(
  "/finalize-registration",
  apiLimiter,
  jwtTokenVerifier,
  upload.fields([
    { name: "audio1", maxCount: 1 },
    { name: "audio2", maxCount: 1 },
    { name: "audio3", maxCount: 1 },
    { name: "audio4", maxCount: 1 },
    { name: "audio5", maxCount: 1 },
  ]),
  finalizeRegistration
);

// POST /api/v1/voice/verify — verify voice against stored embedding
// Expects multipart form: audio (file)
voiceRouter.post(
  "/verify",
  apiLimiter,
  jwtTokenVerifier,
  upload.single("audio"),
  verifyVoice
);

// DELETE /api/v1/voice/reset — delete stored voiceprint
voiceRouter.delete("/reset", jwtTokenVerifier, resetVoice);

// POST /api/v1/voice/toggle-lock — enable or disable voice verification
voiceRouter.post("/toggle-lock", jwtTokenVerifier, toggleVoiceLock);

// GET /api/v1/voice/history — get last 20 voice verification attempts
voiceRouter.get("/history", jwtTokenVerifier, getVoiceHistory);

// PATCH /api/v1/voice/passphrase — update voice passphrase text
voiceRouter.patch("/passphrase", jwtTokenVerifier, changePassphrase);

// POST /api/v1/voice/stt — transcribe audio for voice chat always-listening mode
voiceRouter.post(
  "/stt",
  jwtTokenVerifier,
  upload.single("audio"),
  transcribeAudio
);

// POST /api/v1/voice/note — upload voice note, transcribe, return metadata
voiceRouter.post(
  "/note",
  jwtTokenVerifier,
  upload.single("audio"),
  saveVoiceNote
);

export default voiceRouter;
