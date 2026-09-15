import { Router, Request, Response, NextFunction } from "express";
import path from "path";
import fs from "fs";
import os from "os";
import multer from "multer";
import crypto from "crypto";
import { MulterError } from "multer";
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
      "application/octet-stream", // Flutter dio sends WAV as octet-stream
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

// GET /api/v1/voice/note/file/:userId/:filename — serve voice note audio files
voiceRouter.get("/note/file/:userId/:filename", jwtTokenVerifier, async (req: Request, res: Response) => {
  const userId = String(req.params.userId || "");
  const filename = String(req.params.filename || "");

  // Reconstruct storage key
  const storageKey = `v1/voice/${userId}/${filename}`;

  // Strict validation
  if (!/^v1\/voice\/\d+\/[\w-]+\.wav$/.test(storageKey)) {
    res.status(400).json({ success: false, error: "Invalid storage key format" });
    return;
  }

  // Verify the file belongs to the requesting user
  const fileUserId = parseInt(userId, 10);
  if (!req.userId || fileUserId !== req.userId) {
    res.status(403).json({ success: false, error: "Access denied" });
    return;
  }

  try {
    const storage = getStorage();

    if (!(await storage.exists(storageKey))) {
      res.status(404).json({ success: false, error: "Voice note not found" });
      return;
    }

    // Stream the file directly instead of redirecting (redirect strips auth headers)
    const stream = await storage.get(storageKey);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    stream.pipe(res);
  } catch (error) {
    res.status(500).json({ success: false, error: "Failed to serve voice note" });
  }
});

// Multer error handler — returns 400 instead of default 500
voiceRouter.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      res.status(400).json({ success: false, message: "File too large. Maximum size is 50MB." });
      return;
    }
    res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
    return;
  }
  if (err.message && err.message.startsWith("Unsupported audio format")) {
    res.status(400).json({ success: false, message: err.message });
    return;
  }
  next(err);
});

export default voiceRouter;
