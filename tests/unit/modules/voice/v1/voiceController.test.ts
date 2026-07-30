import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createMinimalWavBuffer } from "../../../../fixtures/synthetic-audio";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

vi.mock("../../../../../src/shared/config/config", () => ({
  config: {
    port: "9000",
    nodeEnv: "test",
    jwt_secret: "test-secret",
    vault_encryption_key: "ab1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcd",
    ai_service_url: "http://localhost:18000",
    service_auth_secret: "test-svc-secret",
    database_url: "postgresql://test:test@localhost:15432/aurex_test",
    service_auth_token_expiry_sec: 60,
    internal_api_key: "test-internal-api-key",
    cors_origin: "http://localhost:3000",
    audit_log_dir: "./logs/test-audit",
    cert_dir: "./certs",
    nonce_cleanup_interval: 300000,
    service_auth_private_key_path: "./certs/service-auth-private.pem",
    service_auth_public_key_path: "./certs/service-auth-public.pem",
  },
}));

function mockFetchSuccess(data: Record<string, unknown>) {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve(data),
  });
}

function mockFetchError(status: number, text: string) {
  return vi.fn().mockResolvedValue({
    ok: false,
    status,
    text: () => Promise.resolve(text),
  });
}

describe("modules/voice/v1/voiceController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;
  let audioBuffer: Buffer;

  beforeEach(() => {
    audioBuffer = createMinimalWavBuffer();
    mockReq = createMockReq({
      userId: 1,
      body: {},
      params: {},
      files: {},
      file: undefined,
    });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  describe("registerVoice", () => {
    it("returns 400 when no audio1 file", async () => {
      const { registerVoice } = await import("../../../../../src/modules/voice/v1/voiceController");
      await registerVoice(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(error.message).toContain("audio file");
    });

    it("returns 400 when passphrase missing", async () => {
      mockReq.files = { audio1: [{ buffer: audioBuffer, mimetype: "audio/wav", originalname: "test.wav" }] };
      const { registerVoice } = await import("../../../../../src/modules/voice/v1/voiceController");
      await registerVoice(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(error.message).toContain("Passphrase");
    });

    it("registers voice successfully with fetch + DB update", async () => {
      globalThis.fetch = mockFetchSuccess({
        embedding_bytes: Buffer.from(new Float32Array(256).buffer).toString("base64"),
        transcription: "my voice print",
        samples_used: 1,
      }) as any;
      mockQuery.mockResolvedValue({ rowCount: 1 });

      mockReq.files = { audio1: [{ buffer: audioBuffer, mimetype: "audio/wav", originalname: "test.wav" }] };
      mockReq.body = { passphrase: "my secret phrase" };

      const { registerVoice } = await import("../../../../../src/modules/voice/v1/voiceController");
      await registerVoice(mockReq, mockRes, mockNext);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, transcription: "my voice print" })
      );
    });

    it("calls next(error) on DB failure", async () => {
      globalThis.fetch = mockFetchSuccess({
        embedding_bytes: Buffer.from(new Float32Array(256).buffer).toString("base64"),
        transcription: "test",
        samples_used: 1,
      }) as any;
      mockQuery.mockRejectedValueOnce(new Error("DB Error"));

      mockReq.files = { audio1: [{ buffer: audioBuffer, mimetype: "audio/wav" }] };
      mockReq.body = { passphrase: "my secret phrase" };

      const { registerVoice } = await import("../../../../../src/modules/voice/v1/voiceController");
      await registerVoice(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalledWith(expect.any(Error));
    });

    it("handles AI service error response", async () => {
      globalThis.fetch = mockFetchError(500, "Internal error") as any;
      mockReq.files = { audio1: [{ buffer: audioBuffer, mimetype: "audio/wav" }] };
      mockReq.body = { passphrase: "my passphrase" };

      const { registerVoice } = await import("../../../../../src/modules/voice/v1/voiceController");
      await registerVoice(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(503);
    });

    it("handles AI service timeout (AbortError)", async () => {
      globalThis.fetch = vi.fn().mockRejectedValue({
        name: "AbortError",
        message: "The operation was aborted",
      });
      mockReq.files = { audio1: [{ buffer: audioBuffer, mimetype: "audio/wav" }] };
      mockReq.body = { passphrase: "my passphrase" };

      const { registerVoice } = await import("../../../../../src/modules/voice/v1/voiceController");
      await registerVoice(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(503);
    });
  });

  describe("verifyVoice", () => {
    it("returns 400 when no audio file", async () => {
      const { verifyVoice } = await import("../../../../../src/modules/voice/v1/voiceController");
      await verifyVoice(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
    });

    it("returns 400 when user not registered for voice", async () => {
      mockReq.file = { buffer: audioBuffer, mimetype: "audio/wav" };
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const { verifyVoice } = await import("../../../../../src/modules/voice/v1/voiceController");
      await verifyVoice(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
    });

    it("verifies voice successfully", async () => {
      globalThis.fetch = mockFetchSuccess({
        verified: true,
        voice_match: true,
        voice_score: 0.92,
        passphrase_match: true,
        passphrase_score: 0.85,
        transcription: "my phrase",
      }) as any;
      mockReq.file = { buffer: audioBuffer, mimetype: "audio/wav" };
      mockQuery.mockResolvedValueOnce({
        rows: [{ voice_embedding_bytes: Buffer.alloc(1024), voice_passphrase: "test", voice_threshold: 0.65 }],
      });
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });

      const { verifyVoice } = await import("../../../../../src/modules/voice/v1/voiceController");
      await verifyVoice(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ verified: true, voice_match: true })
      );
    });
  });

  describe("resetVoice", () => {
    it("clears voice data and returns 200", async () => {
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      const { resetVoice } = await import("../../../../../src/modules/voice/v1/voiceController");
      await resetVoice(mockReq, mockRes, mockNext);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("UPDATE users SET"),
        [1]
      );
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true })
      );
    });
  });

  describe("toggleVoiceLock", () => {
    it("returns 400 when enabled is not boolean", async () => {
      const { toggleVoiceLock } = await import("../../../../../src/modules/voice/v1/voiceController");
      await toggleVoiceLock(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("enables voice lock", async () => {
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      mockReq.body = { enabled: true };
      const { toggleVoiceLock } = await import("../../../../../src/modules/voice/v1/voiceController");
      await toggleVoiceLock(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ voice_lock_enabled: true })
      );
    });

    it("disables voice lock", async () => {
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      mockReq.body = { enabled: false };
      const { toggleVoiceLock } = await import("../../../../../src/modules/voice/v1/voiceController");
      await toggleVoiceLock(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ voice_lock_enabled: false })
      );
    });
  });

  describe("getVoiceHistory", () => {
    it("returns empty attempts array when table not accessible", async () => {
      mockQuery.mockRejectedValueOnce(new Error("Table not found"));
      const { getVoiceHistory } = await import("../../../../../src/modules/voice/v1/voiceController");
      await getVoiceHistory(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, attempts: [] })
      );
    });

    it("returns voice verification history", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ success: true, voice_score: 0.9 }] });
      const { getVoiceHistory } = await import("../../../../../src/modules/voice/v1/voiceController");
      await getVoiceHistory(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, attempts: expect.any(Array) })
      );
    });
  });

  describe("changePassphrase", () => {
    it("returns 400 when passphrase too short", async () => {
      mockReq.body = { passphrase: "ab", confirm_passphrase: "ab" };
      const { changePassphrase } = await import("../../../../../src/modules/voice/v1/voiceController");
      await changePassphrase(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("returns 400 when passphrases do not match", async () => {
      mockReq.body = { passphrase: "valid phrase", confirm_passphrase: "different" };
      const { changePassphrase } = await import("../../../../../src/modules/voice/v1/voiceController");
      await changePassphrase(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("returns 400 when user has no voice registered", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ voice_registered: false }] });
      mockReq.body = { passphrase: "new passphrase", confirm_passphrase: "new passphrase" };
      const { changePassphrase } = await import("../../../../../src/modules/voice/v1/voiceController");
      await changePassphrase(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("updates passphrase successfully", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ voice_registered: true }] });
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      mockReq.body = { passphrase: "new valid passphrase", confirm_passphrase: "new valid passphrase" };
      const { changePassphrase } = await import("../../../../../src/modules/voice/v1/voiceController");
      await changePassphrase(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true })
      );
    });
  });

  describe("registerCalibration", () => {
    it("returns 400 when no audio files", async () => {
      const { registerCalibration } = await import("../../../../../src/modules/voice/v1/voiceController");
      await registerCalibration(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
    });

    it("returns 400 when language is invalid", async () => {
      mockReq.files = { audio1: [{ buffer: audioBuffer }] };
      mockReq.body = { language: "fr", passphrase: "test" };
      const { registerCalibration } = await import("../../../../../src/modules/voice/v1/voiceController");
      await registerCalibration(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
    });

    it("returns 400 when passphrase missing", async () => {
      mockReq.files = { audio1: [{ buffer: audioBuffer }] };
      mockReq.body = { language: "en" };
      const { registerCalibration } = await import("../../../../../src/modules/voice/v1/voiceController");
      await registerCalibration(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
    });

    it("completes calibration successfully", async () => {
      globalThis.fetch = mockFetchSuccess({
        calibration_embedding_b64: Buffer.alloc(1024).toString("base64"),
        transcription: "calibration test",
      }) as any;
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });

      mockReq.files = { audio1: [{ buffer: audioBuffer, mimetype: "audio/wav", originalname: "s1.wav" }] };
      mockReq.body = { language: "ur", passphrase: "test phrase" };

      const { registerCalibration } = await import("../../../../../src/modules/voice/v1/voiceController");
      await registerCalibration(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });
  });

  describe("finalizeRegistration", () => {
    it("returns 400 when no audio files", async () => {
      const { finalizeRegistration } = await import("../../../../../src/modules/voice/v1/voiceController");
      await finalizeRegistration(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
    });

    it("returns 400 when no calibration data", async () => {
      mockReq.files = { audio1: [{ buffer: audioBuffer }] };
      mockReq.body = { passphrase: "test" };
      mockQuery.mockResolvedValueOnce({ rows: [{ voice_calibration_embedding_bytes: null }] });
      const { finalizeRegistration } = await import("../../../../../src/modules/voice/v1/voiceController");
      await finalizeRegistration(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
    });

    it("finalizes registration successfully", async () => {
      globalThis.fetch = mockFetchSuccess({
        success: true,
        embedding_b64: Buffer.alloc(1024).toString("base64"),
        transcription: "final test",
        calibration_samples: 8,
        passphrase_samples: 5,
        embedding_dim: 256,
      }) as any;
      mockQuery.mockResolvedValueOnce({
        rows: [{
          voice_calibration_embedding_bytes: Buffer.alloc(1024),
          voice_calibration_samples: 8,
          voice_language: "en",
        }],
      });
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });

      mockReq.files = { audio1: [{ buffer: audioBuffer, mimetype: "audio/wav" }] };
      mockReq.body = { passphrase: "my final passphrase" };

      const { finalizeRegistration } = await import("../../../../../src/modules/voice/v1/voiceController");
      await finalizeRegistration(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });
  });

  describe("transcribeAudio", () => {
    it("returns 400 when no audio file", async () => {
      const { transcribeAudio } = await import("../../../../../src/modules/voice/v1/voiceController");
      await transcribeAudio(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
    });

    it("transcribes audio successfully", async () => {
      globalThis.fetch = mockFetchSuccess({ success: true, transcription: "hello world" }) as any;
      mockReq.file = { buffer: audioBuffer, mimetype: "audio/wav" };

      const { transcribeAudio } = await import("../../../../../src/modules/voice/v1/voiceController");
      await transcribeAudio(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, transcription: "hello world" })
      );
    });

    it("handles AI service error", async () => {
      globalThis.fetch = mockFetchError(503, "Service busy") as any;
      mockReq.file = { buffer: audioBuffer, mimetype: "audio/wav" };

      const { transcribeAudio } = await import("../../../../../src/modules/voice/v1/voiceController");
      await transcribeAudio(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(503);
    });
  });
});
