import { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { pool } from "../../../shared/db/pool";
import { config } from "../../../shared/config/config";
import { mtlsFetch } from "../../../shared/mtls/httpClient";
import createHttpError from "http-errors";
import { logEvent } from "../../../shared/activity-log/service";
import { getStorage } from "../../../storage";

// ── POST /api/v1/voice/register — register voice embedding + passphrase ──
// Expects multipart: audio file + passphrase text
// Proxies audio to FastAPI /voice/register for embedding extraction + transcription
const registerVoice = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId;
    const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
    const passphrase = req.body.passphrase as string | undefined;

    const audio1 = files?.audio1?.[0];
    const audio2 = files?.audio2?.[0];
    const audio3 = files?.audio3?.[0];

    if (!audio1) {
      return next(createHttpError(400, "At least one audio file (audio1) is required"));
    }

    if (!passphrase || passphrase.trim().length === 0) {
      return next(createHttpError(400, "Passphrase is required"));
    }

    // Forward audio files to FastAPI /voice/register using native FormData + Blob
    const form = new FormData();

    // Add audio1 (required)
    const audioBlob1 = new Blob([new Uint8Array(audio1.buffer)], { type: audio1.mimetype || "audio/wav" });
    form.append("audio1", audioBlob1, audio1.originalname || "sample1.wav");

    // Add audio2 (optional)
    if (audio2) {
      const audioBlob2 = new Blob([new Uint8Array(audio2.buffer)], { type: audio2.mimetype || "audio/wav" });
      form.append("audio2", audioBlob2, audio2.originalname || "sample2.wav");
    }

    // Add audio3 (optional)
    if (audio3) {
      const audioBlob3 = new Blob([new Uint8Array(audio3.buffer)], { type: audio3.mimetype || "audio/wav" });
      form.append("audio3", audioBlob3, audio3.originalname || "sample3.wav");
    }

    form.append("passphrase", passphrase.trim());

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000); // Increased timeout for multi-sample processing

    let aiResult: {
      embedding_bytes: string; // base64-encoded 256-dim float32 array
      transcription: string;
      samples_used: number;
    };

    try {
      const response = await mtlsFetch(`${config.ai_service_url}/voice/register`, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`AI service error ${response.status}: ${errorText}`);
      }

      aiResult = (await response.json()) as typeof aiResult;
    } catch (fetchError: unknown) {
      clearTimeout(timeout);
      if (fetchError instanceof Error && fetchError.name === "AbortError") {
        return next(createHttpError(503, "AI service timeout"));
      }
      return next(createHttpError(503, `AI service unavailable: ${fetchError}`));
    }

    // SQL: store embedding bytes + passphrase text on user record
    // embedding_bytes arrives as base64 from FastAPI — decode to raw Buffer for BYTEA
    const embeddingBuffer = Buffer.from(aiResult.embedding_bytes, "base64");

    await pool.query(
      `UPDATE users SET
        voice_embedding_bytes = $1,
        voice_passphrase = $2,
        voice_registered = TRUE,
        voice_registered_at = NOW()
      WHERE id = $3`,
      [embeddingBuffer, passphrase.trim(), userId]
    );

    // SQL: log the registration event
    await pool.query(
      `INSERT INTO voice_registrations (user_id, passphrase_used, status, device_info)
       VALUES ($1, $2, 'completed', $3)`,
      [userId, passphrase.trim(), req.headers["user-agent"] || null]
    );

    res.status(200).json({
      success: true,
      message: "Voice registered successfully",
      transcription: aiResult.transcription,
    });
  } catch (error) {
    next(error);
  }
};

// ── POST /api/v1/voice/verify — verify voice against stored embedding ──
// Expects multipart: audio file
// Proxies audio + stored embedding to FastAPI /voice/verify
const verifyVoice = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId;
    const file = req.file as Express.Multer.File | undefined;

    if (!file) {
      return next(createHttpError(400, "Audio file is required"));
    }

    // SQL: fetch stored embedding and passphrase for this user
    const userResult = await pool.query(
      `SELECT voice_embedding_bytes, voice_passphrase, voice_threshold
       FROM users WHERE id = $1 AND voice_registered = TRUE`,
      [userId]
    );

    if (userResult.rows.length === 0) {
      return next(createHttpError(400, "No voice registered for this user"));
    }

    const storedEmbedding = userResult.rows[0].voice_embedding_bytes as Buffer;
    const storedPassphrase = userResult.rows[0].voice_passphrase as string;
    const userThreshold = userResult.rows[0].voice_threshold ?? 0.65;

    // Forward audio + stored embedding to FastAPI /voice/verify using native FormData
    const form = new FormData();
    const audioBlob = new Blob([new Uint8Array(file.buffer)], { type: file.mimetype || "audio/wav" });
    form.append("audio", audioBlob, file.originalname || "verify.wav");
    // Send stored embedding as base64 so FastAPI can decode and compare
    form.append("stored_embedding_b64", storedEmbedding.toString("base64"));
    form.append("stored_passphrase", storedPassphrase);
    form.append("threshold", String(userThreshold));

    const abortController = new AbortController();
    const timeout = setTimeout(() => abortController.abort(), 30_000);

    let aiResult: {
      voice_match: boolean;
      voice_score: number;
      passphrase_match: boolean;
      passphrase_score: number;
      transcription: string;
      verified: boolean;
    };

    try {
      const response = await mtlsFetch(`${config.ai_service_url}/voice/verify`, {
        method: "POST",
        body: form,
        signal: abortController.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`AI service error ${response.status}: ${errorText}`);
      }

      aiResult = (await response.json()) as typeof aiResult;
    } catch (fetchError: unknown) {
      clearTimeout(timeout);
      if (fetchError instanceof Error && fetchError.name === "AbortError") {
        return next(createHttpError(503, "AI service timeout"));
      }
      return next(createHttpError(503, `AI service unavailable: ${fetchError}`));
    }

    // Log this attempt
    await pool.query(
      `INSERT INTO voice_attempts (user_id, success, voice_score, passphrase_score, transcription)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, aiResult.verified, aiResult.voice_score, aiResult.passphrase_score, aiResult.transcription]
    ).catch((err) => {
      console.error("Failed to log voice attempt:", err);
    });

    res.status(200).json({
      success: true,
      verified: aiResult.verified,
      voice_match: aiResult.voice_match,
      voice_score: aiResult.voice_score,
      passphrase_match: aiResult.passphrase_match,
      passphrase_score: aiResult.passphrase_score,
      transcription: aiResult.transcription,
    });
  } catch (error) {
    next(error);
  }
};

// ── DELETE /api/v1/voice/reset — delete stored voiceprint ──
const resetVoice = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId;

    // SQL: clear voice data from user record
    await pool.query(
      `UPDATE users SET
        voice_embedding_bytes = NULL,
        voice_passphrase = NULL,
        voice_registered = FALSE,
        voice_registered_at = NULL
      WHERE id = $1`,
      [userId]
    );

    res.status(200).json({
      success: true,
      message: "Voice data deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const toggleVoiceLock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId;
    const { enabled } = req.body; // boolean

    if (typeof enabled !== 'boolean') {
      res.status(400).json({ success: false, message: 'enabled must be a boolean' });
      return;
    }

    await pool.query(
      'UPDATE users SET voice_lock_enabled = $1 WHERE id = $2',
      [enabled, userId]
    );

    void logEvent({
      userId: req.userId as number,
      eventType: enabled
        ? 'security.voice_lock_enabled'
        : 'security.voice_lock_disabled',
      category: 'security',
      outcome: 'success',
      metadata: {},
    });

    res.json({
      success: true,
      voice_lock_enabled: enabled,
      message: `Voice lock ${enabled ? 'enabled' : 'disabled'} successfully`,
    });
  } catch (error) {
    next(error);
  }
};

export const getVoiceHistory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId;
    // Return last 20 verify attempts
    let attempts: any[] = [];
    try {
      const result = await pool.query(
        `SELECT attempted_at, success, voice_score, passphrase_score, transcription
         FROM voice_attempts
         WHERE user_id = $1
         ORDER BY attempted_at DESC
         LIMIT 20`,
        [userId]
      );
      attempts = result.rows;
    } catch {
      // Table might not exist yet, return empty
      attempts = [];
    }
    res.json({ success: true, attempts });
  } catch (error) {
    next(error);
  }
};

export const changePassphrase = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId;
    const { passphrase, confirm_passphrase } = req.body;

    if (!passphrase || passphrase.trim().length < 5) {
      res.status(400).json({ success: false, message: 'Passphrase must be at least 5 characters' });
      return;
    }

    if (passphrase !== confirm_passphrase) {
      res.status(400).json({ success: false, message: 'Passphrases do not match' });
      return;
    }

    // Check user has voice registered
    const userResult = await pool.query(
      'SELECT voice_registered FROM users WHERE id = $1',
      [userId]
    );

    if (!userResult.rows[0]?.voice_registered) {
      res.status(400).json({ success: false, message: 'No voice registered. Register your voice first.' });
      return;
    }

    // Update only the passphrase text — keep existing embedding
    await pool.query(
      `UPDATE users SET
        voice_passphrase = $1
       WHERE id = $2`,
      [passphrase.trim(), userId]
    );

    res.json({ success: true, message: 'Passphrase updated successfully' });
  } catch (error) {
    next(error);
  }
};



// ── POST /api/v1/voice/register-calibration ──
export const registerCalibration = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId;
    const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
    const { language, passphrase } = req.body;

    if (!files || !files.audio1) {
      return next(createHttpError(400, "At least one audio file (audio1) is required"));
    }
    if (!language || !['en', 'ur'].includes(language)) {
      return next(createHttpError(400, "Valid language ('en' or 'ur') is required"));
    }
    if (!passphrase || passphrase.trim().length === 0) {
      return next(createHttpError(400, "Passphrase is required"));
    }

    const form = new FormData();
    let sampleCount = 0;
    
    // Add audio1 through audio8 if present
    for (let i = 1; i <= 8; i++) {
      const audioArray = files[`audio${i}`];
      if (audioArray && audioArray[0]) {
        const audio = audioArray[0];
        const audioBlob = new Blob([new Uint8Array(audio.buffer)], { type: audio.mimetype || "audio/wav" });
        form.append(`audio${i}`, audioBlob, audio.originalname || `sample${i}.wav`);
        sampleCount++;
      }
    }

    form.append("language", language);
    form.append("passphrase", passphrase.trim());

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);

    let aiResult: {
      calibration_embedding_b64: string;
      transcription: string;
    };

    try {
      const response = await mtlsFetch(`${config.ai_service_url}/voice/register-calibration`, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`AI service error ${response.status}: ${errorText}`);
      }

      aiResult = (await response.json()) as typeof aiResult;
    } catch (fetchError: unknown) {
      clearTimeout(timeout);
      if (fetchError instanceof Error && fetchError.name === "AbortError") {
        return next(createHttpError(503, "AI service timeout"));
      }
      return next(createHttpError(503, `AI service unavailable: ${fetchError}`));
    }

    const embeddingBuffer = Buffer.from(aiResult.calibration_embedding_b64, "base64");

    await pool.query(
      `UPDATE users SET
        voice_calibration_embedding_bytes = $1,
        voice_calibration_samples = $2,
        voice_language = $3
      WHERE id = $4`,
      [embeddingBuffer, sampleCount, language, userId]
    );

    res.status(200).json({
      success: true,
      message: "Calibration completed successfully",
      transcription: aiResult.transcription,
    });
  } catch (error) {
    next(error);
  }
};

// ── POST /api/v1/voice/finalize-registration ──
export const finalizeRegistration = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId;
    const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
    const { passphrase } = req.body;

    if (!files || !files.audio1) {
      return next(createHttpError(400, "At least one audio file (audio1) is required"));
    }
    if (!passphrase || passphrase.trim().length === 0) {
      return next(createHttpError(400, "Passphrase is required"));
    }

    // Fetch user's calibration embedding and language
    const userResult = await pool.query(
      `SELECT voice_calibration_embedding_bytes, voice_calibration_samples, voice_language
       FROM users WHERE id = $1`,
      [userId]
    );

    if (userResult.rows.length === 0 || !userResult.rows[0].voice_calibration_embedding_bytes) {
      return next(createHttpError(400, "No calibration data found. Please complete calibration first."));
    }

    const calibrationEmbeddingB64 = (userResult.rows[0].voice_calibration_embedding_bytes as Buffer).toString("base64");
    const calibrationSamples = userResult.rows[0].voice_calibration_samples;
    const language = userResult.rows[0].voice_language;

    const form = new FormData();
    let sampleCount = 0;

    for (let i = 1; i <= 5; i++) {
      const audioArray = files[`audio${i}`];
      if (audioArray && audioArray[0]) {
        const audio = audioArray[0];
        const audioBlob = new Blob([new Uint8Array(audio.buffer)], { type: audio.mimetype || "audio/wav" });
        form.append(`audio${i}`, audioBlob, audio.originalname || `sample${i}.wav`);
        sampleCount++;
      }
    }

    form.append("passphrase", passphrase.trim());
    form.append("calibration_embedding_b64", calibrationEmbeddingB64);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);

    let aiResult: {
      success: boolean;
      embedding_b64: string;
      transcription: string;
      calibration_samples: number;
      passphrase_samples: number;
      embedding_dim: number;
    };

    try {
      const response = await mtlsFetch(`${config.ai_service_url}/voice/finalize-registration`, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`AI service error ${response.status}: ${errorText}`);
      }

      aiResult = (await response.json()) as typeof aiResult;
    } catch (fetchError: unknown) {
      clearTimeout(timeout);
      if (fetchError instanceof Error && fetchError.name === "AbortError") {
        return next(createHttpError(503, "AI service timeout"));
      }
      return next(createHttpError(503, `AI service unavailable: ${fetchError}`));
    }

    if (!aiResult.embedding_b64) {
      return next(createHttpError(500, "AI service returned no embedding. Registration failed."));
    }

    const finalEmbeddingBuffer = Buffer.from(aiResult.embedding_b64, "base64");

    await pool.query(
      `UPDATE users SET
        voice_embedding_bytes = $1,
        voice_passphrase = $2,
        voice_registered = TRUE,
        voice_registered_at = NOW(),
        voice_passphrase_samples = $3,
        voice_calibration_embedding_bytes = NULL
      WHERE id = $4`,
      [finalEmbeddingBuffer, passphrase.trim(), sampleCount, userId]
    );

    await pool.query(
      `INSERT INTO voice_registrations
       (user_id, passphrase_used, status, device_info, engine, calibration_samples, passphrase_samples, language)
       VALUES ($1, $2, 'completed', $3, 'wespeaker-resnet221', $4, $5, $6)`,
      [userId, passphrase.trim(), req.headers["user-agent"] || null, calibrationSamples, sampleCount, language]
    );

    res.status(200).json({
      success: true,
      message: "Registration finalized successfully",
      transcription: aiResult.transcription,
    });
  } catch (error) {
    next(error);
  }
};

// ── POST /api/v1/voice/stt — transcribe audio to text for voice chat mode ──
const transcribeAudio = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const file = req.file;

    if (!file) {
      return next(createHttpError(400, "Audio file is required"));
    }

    // Forward to FastAPI /voice/stt
    const form = new FormData();
    const audioBlob = new Blob([new Uint8Array(file.buffer)], { type: file.mimetype || "audio/wav" });
    form.append("audio", audioBlob, file.originalname || "voice.wav");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    let aiResult: { success: boolean; transcription: string };

    try {
      const response = await mtlsFetch(`${config.ai_service_url}/voice/stt`, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`AI service error ${response.status}: ${errorText}`);
      }

      aiResult = (await response.json()) as { success: boolean; transcription: string };
    } catch (fetchError: unknown) {
      clearTimeout(timeout);
      if (fetchError instanceof Error && fetchError.name === "AbortError") {
        return next(createHttpError(503, "STT service timeout"));
      }
      return next(createHttpError(503, "STT service unavailable"));
    }

    res.status(200).json({
      success: true,
      transcription: aiResult.transcription || "",
    });
  } catch (error) {
    next(error);
  }
};

// ── POST /api/v1/voice/note — upload voice note, transcribe, return metadata ──

const saveVoiceNote = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId;
    const file = req.file;

    if (!file) {
      return next(createHttpError(400, "Audio file is required"));
    }

    const durationMs = parseInt(req.body.duration_ms || "0", 10);

    // Reject recordings shorter than 1 second
    if (durationMs < 1000) {
      return next(createHttpError(400, "Recording too short (minimum 1 second)"));
    }

    // Reject recordings longer than 5 minutes
    if (durationMs > 300_000) {
      return next(createHttpError(400, "Recording too long (maximum 5 minutes)"));
    }

    // Generate storage key: v1/voice/{userId}/{uuid}.wav
    const uuid = crypto.randomUUID();
    const storageKey = `v1/voice/${userId}/${uuid}.wav`;

    // Store via abstraction layer
    const storage = getStorage();
    const fileData = fs.readFileSync(file.path);
    await storage.put(storageKey, fileData);

    // Forward to FastAPI /voice/stt for transcription
    const form = new FormData();
    const audioBlob = new Blob([new Uint8Array(fileData)], { type: file.mimetype || "audio/wav" });
    form.append("audio", audioBlob, file.originalname || "voice_note.wav");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);

    let transcription = "";

    try {
      const response = await mtlsFetch(`${config.ai_service_url}/voice/stt`, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`AI service error ${response.status}: ${errorText}`);
      }

      const result = (await response.json()) as { success: boolean; transcription: string };
      transcription = result.transcription || "";
    } catch (fetchError: unknown) {
      clearTimeout(timeout);
      if (fetchError instanceof Error && fetchError.name === "AbortError") {
        // STT failed but audio is saved — return partial result
        res.status(200).json({
          success: true,
          transcription: "",
          audioUrl: storageKey,
          audio_url: storageKey,
          durationMs,
          duration_ms: durationMs,
          mimeType: file.mimetype || "audio/wav",
          mime_type: file.mimetype || "audio/wav",
          sizeBytes: file.size,
          size_bytes: file.size,
          sttError: "Transcription timeout",
          stt_error: "Transcription timeout",
        });
        return;
      }
      // STT unavailable — return partial result
      res.status(200).json({
        success: true,
        transcription: "",
        audioUrl: storageKey,
        audio_url: storageKey,
        durationMs,
        duration_ms: durationMs,
        mimeType: file.mimetype || "audio/wav",
        mime_type: file.mimetype || "audio/wav",
        sizeBytes: file.size,
        size_bytes: file.size,
        sttError: "Transcription service unavailable",
        stt_error: "Transcription service unavailable",
      });
      return;
    }

    res.status(200).json({
      success: true,
      transcription,
      audioUrl: storageKey,
      audio_url: storageKey,
      durationMs,
      duration_ms: durationMs,
      mimeType: file.mimetype || "audio/wav",
      mime_type: file.mimetype || "audio/wav",
      sizeBytes: file.size,
      size_bytes: file.size,
    });
  } catch (error) {
    next(error);
  }
};

export { registerVoice, verifyVoice, resetVoice, transcribeAudio, saveVoiceNote };
