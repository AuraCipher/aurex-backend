import { Router, Request, Response } from "express";
import path from "path";
import fs from "fs";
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

// Voice notes upload directory
const VOICE_NOTES_DIR = path.resolve(__dirname, "../../../uploads/voice-notes");

// ── Existing endpoints ──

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

voiceRouter.post(
  "/verify",
  apiLimiter,
  jwtTokenVerifier,
  upload.single("audio"),
  verifyVoice
);

voiceRouter.delete("/reset", jwtTokenVerifier, resetVoice);
voiceRouter.post("/toggle-lock", jwtTokenVerifier, toggleVoiceLock);
voiceRouter.get("/history", jwtTokenVerifier, getVoiceHistory);
voiceRouter.patch("/passphrase", jwtTokenVerifier, changePassphrase);

voiceRouter.post(
  "/stt",
  jwtTokenVerifier,
  upload.single("audio"),
  transcribeAudio
);

// ── Voice note endpoints ──

// POST /api/v1/voice/note — upload voice note, transcribe, return metadata
voiceRouter.post(
  "/note",
  apiLimiter,
  jwtTokenVerifier,
  upload.single("audio"),
  saveVoiceNote
);

// GET /api/v1/voice/note/file/:filename — serve voice note audio files (authenticated)
voiceRouter.get("/note/file/:filename", jwtTokenVerifier, (req: Request, res: Response) => {
  const filename = String(req.params.filename || "");
  const userId = req.userId as number | undefined;

  // Strict path traversal guard: only allow alphanumeric, hyphens, underscores, dots
  if (!/^vn_\d+_\d+\.wav$/.test(filename)) {
    res.status(400).json({ success: false, error: "Invalid filename format" });
    return;
  }

  const filePath = path.join(VOICE_NOTES_DIR, filename);

  // Check file exists before sending
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ success: false, error: "Voice note not found" });
    return;
  }

  // Verify the file belongs to the requesting user (filename contains userId)
  const parts = filename.split("_");
  const fileUserId = parseInt(parts[1] || "0", 10);
  if (!userId || fileUserId !== userId) {
    res.status(403).json({ success: false, error: "Access denied" });
    return;
  }

  res.setHeader("Content-Type", "audio/wav");
  res.setHeader("Accept-Ranges", "bytes");
  res.sendFile(filePath);
});

export default voiceRouter;
