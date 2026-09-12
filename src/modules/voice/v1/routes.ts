import { Router, Request, Response, NextFunction } from "express";
import path from "path";
import fs from "fs";
import os from "os";
import multer from "multer";
import crypto from "crypto";
import { apiLimiter } from "../../../middlewares/apiRateLimit";
import { jwtTokenVerifier } from "../../auth/v1/signIn/jwtTokenVerifierMiddleware";
import { getStorage } from "../../../storage";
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

// Multer config — diskStorage for streaming (no RAM hold for large files)
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const tmpDir = path.join(os.tmpdir(), "aurex-uploads");
      if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      cb(null, tmpDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname) || ".wav";
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB max audio file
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

// Cleanup multer temp files after response is sent
function cleanupTempFile(filePath: string) {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch { /* ignore */ }
}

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
  (req: Request, res: Response, next: NextFunction) => {
    // Cleanup temp file after handler completes
    res.on("finish", () => {
      if (req.file) cleanupTempFile(req.file.path);
    });
    saveVoiceNote(req, res, next);
  }
);

// GET /api/v1/voice/note/file/:key... — serve voice note audio files (authenticated)
// Accepts storage keys like "v1/voice/42/abc123.wav" or just "abc123.wav"
voiceRouter.get("/note/file/*", jwtTokenVerifier, async (req: Request, res: Response) => {
  const storageKey = decodeURIComponent(req.path.replace("/note/file/", ""));

  // Strict validation: must match v1/voice/{userId}/{uuid}.wav pattern
  if (!storageKey || !/^v1\/voice\/\d+\/[\w-]+\.wav$/.test(storageKey)) {
    res.status(400).json({ success: false, error: "Invalid storage key format" });
    return;
  }

  // Verify the file belongs to the requesting user
  const parts = storageKey.split("/");
  const fileUserId = parseInt(parts[2] || "0", 10);
  if (!req.userId || fileUserId !== req.userId) {
    res.status(403).json({ success: false, error: "Access denied" });
    return;
  }

  try {
    const storage = getStorage();

    // Check file exists
    if (!(await storage.exists(storageKey))) {
      res.status(404).json({ success: false, error: "Voice note not found" });
      return;
    }

    // For local storage: serve directly (Express static handles it)
    // For S3/B2: redirect to presigned URL
    const url = await storage.url(storageKey);
    res.redirect(url);
  } catch (error) {
    res.status(500).json({ success: false, error: "Failed to serve voice note" });
  }
});

export default voiceRouter;
