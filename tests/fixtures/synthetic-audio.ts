/**
 * Factory for creating minimal valid WAV audio buffers for testing
 * multipart uploads to voice endpoints.
 */

/**
 * Creates a minimal valid WAV file buffer.
 * Produces a WAV header + silence samples, enough to pass MIME checks
 * and be processed by the AI service proxy (even though the actual
 * AI service is mocked).
 */
export function createMinimalWavBuffer(durationMs: number = 100): Buffer {
  const sampleRate = 16000;
  const bitsPerSample = 16;
  const numChannels = 1;
  const numSamples = Math.floor((sampleRate * durationMs) / 1000);
  const dataSize = numSamples * (bitsPerSample / 8) * numChannels;

  // WAV header (44 bytes)
  const header = Buffer.alloc(44);

  // RIFF header
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4); // File size - 8
  header.write("WAVE", 8);

  // fmt chunk
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // Chunk size
  header.writeUInt16LE(1, 20);  // PCM format
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * (bitsPerSample / 8) * numChannels, 28); // Byte rate
  header.writeUInt16LE((bitsPerSample / 8) * numChannels, 32); // Block align
  header.writeUInt16LE(bitsPerSample, 34);

  // data chunk
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  // Silence data
  const data = Buffer.alloc(dataSize, 0); // All zeros = silence

  return Buffer.concat([header, data]);
}

/**
 * Creates a fake Express.Multer.File object for testing.
 */
export function createMockAudioFile(
  overrides: Partial<Express.Multer.File> = {}
): Express.Multer.File {
  const buffer = createMinimalWavBuffer(100);
  return {
    fieldname: "audio1",
    originalname: "test.wav",
    encoding: "7bit",
    mimetype: "audio/wav",
    buffer,
    size: buffer.length,
    destination: "",
    filename: "test.wav",
    path: "",
    stream: null as any,
    ...overrides,
  } as Express.Multer.File;
}
