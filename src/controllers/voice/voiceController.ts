import { Request, Response, NextFunction } from "express";
import { pool } from "../../config/database";
import { config } from "../../config/config";
import createHttpError from "http-errors";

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
      const response = await fetch(`${config.ai_service_url}/voice/register`, {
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
        voice_passphrase_text = $2,
        voice_passphrase = $3,
        voice_registered = TRUE,
        voice_registered_at = NOW()
      WHERE id = $4`,
      [embeddingBuffer, aiResult.transcription, passphrase.trim(), userId]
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
      `SELECT voice_embedding_bytes, voice_passphrase
       FROM users WHERE id = $1 AND voice_registered = TRUE`,
      [userId]
    );

    if (userResult.rows.length === 0) {
      return next(createHttpError(400, "No voice registered for this user"));
    }

    const storedEmbedding = userResult.rows[0].voice_embedding_bytes as Buffer;
    const storedPassphrase = userResult.rows[0].voice_passphrase as string;

    // Forward audio + stored embedding to FastAPI /voice/verify using native FormData
    const form = new FormData();
    const audioBlob = new Blob([new Uint8Array(file.buffer)], { type: file.mimetype || "audio/wav" });
    form.append("audio", audioBlob, file.originalname || "verify.wav");
    // Send stored embedding as base64 so FastAPI can decode and compare
    form.append("stored_embedding_b64", storedEmbedding.toString("base64"));
    form.append("stored_passphrase", storedPassphrase);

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
      const response = await fetch(`${config.ai_service_url}/voice/verify`, {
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
        voice_passphrase_text = NULL,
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

export { registerVoice, verifyVoice, resetVoice };
