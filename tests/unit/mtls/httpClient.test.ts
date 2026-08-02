import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("../../../src/shared/config/config", () => ({
  getRequiredEnv: (k: string) => k,
  config: {
    mtls_client_key_path: "./certs/node-client-key.pem",
    mtls_client_cert_path: "./certs/node-client.pem",
    mtls_ca_path: "./certs/ca.pem",
  },
}));

import { formDataToMultipart, mtlsFetch } from "../../../src/shared/mtls/httpClient";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("shared/mtls/httpClient", () => {
  describe("formDataToMultipart", () => {
    it("serializes a string + Blob into a multipart body with a boundary", async () => {
      const form = new FormData();
      form.append("passphrase", "hello world");
      form.append("audio", new Blob([new Uint8Array([1, 2, 3])], { type: "audio/wav" }), "voice.wav");

      const { body, contentType } = await formDataToMultipart(form);
      expect(Buffer.isBuffer(body)).toBe(true);
      expect(body.length).toBeGreaterThan(0);

      const boundary = /boundary=(.+)$/.exec(contentType)?.[1];
      expect(boundary).toBeDefined();
      const text = body.toString("latin1");

      expect(text.startsWith(`--${boundary}\r\n`)).toBe(true);
      expect(text).toContain("Content-Disposition: form-data"); // headers present
      expect(text).toContain("Content-Type: audio/wav"); // blob type serialized
      expect(text).toContain(`filename="voice.wav"`); // file name serialized
      expect(text.endsWith(`--${boundary}--\r\n`)).toBe(true);
    });
  });

  describe("mtlsFetch", () => {
    it("delegates http:// URLs to globalThis.fetch", async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
      (globalThis as any).fetch = fetchMock;

      const body = { message: "hi" };
      await mtlsFetch("http://localhost:18000/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("http://localhost:18000/health");
      expect(init.method).toBe("POST");
      expect(init.body).toBe(JSON.stringify(body));
      expect(init.headers).toEqual({ "Content-Type": "application/json" });
    });
  });
});