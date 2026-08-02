import { describe, it, expect, vi } from "vitest";

// Control the config.mtls_* path fields per-test via a getter-backed mock.
const mocks = vi.hoisted(() => ({
  mtls_server_key_path: "./certs/node-server-key.pem",
  mtls_server_cert_path: "./certs/node-server.pem",
  mtls_ca_path: "./certs/ca.pem",
  mtls_client_key_path: "./certs/node-client-key.pem",
  mtls_client_cert_path: "./certs/node-client.pem",
}));

vi.mock("../../../../src/shared/config/config", () => ({
  get config() {
    return {
      mtls_server_key_path: mocks.mtls_server_key_path,
      mtls_server_cert_path: mocks.mtls_server_cert_path,
      mtls_ca_path: mocks.mtls_ca_path,
      mtls_client_key_path: mocks.mtls_client_key_path,
      mtls_client_cert_path: mocks.mtls_client_cert_path,
    };
  },
}));

import { loadMtlsServerCerts, loadMtlsClientCert } from "../../../../src/shared/mtls/certs";

describe("shared/mtls/certs", () => {
  describe("loadMtlsServerCerts", () => {
    it("returns key/cert/ca buffers when all cert files exist", () => {
      const certs = loadMtlsServerCerts();
      expect(certs).toBeDefined();
      expect(Buffer.isBuffer(certs.key)).toBe(true);
      expect(Buffer.isBuffer(certs.cert)).toBe(true);
      expect(Buffer.isBuffer(certs.ca)).toBe(true);
      expect(certs.key.length).toBeGreaterThan(0);
      expect(certs.cert.length).toBeGreaterThan(0);
      expect(certs.ca.length).toBeGreaterThan(0);
    });

    it("throws loudly when any cert file is missing (no silent fallback)", () => {
      mocks.mtls_server_key_path = "/tmp/definitely-not-a-real-cert-dir-xyz/node-server-key.pem";
      mocks.mtls_server_cert_path = "/tmp/definitely-not-a-real-cert-dir-xyz/node-server.pem";
      mocks.mtls_ca_path = "/tmp/definitely-not-a-real-cert-dir-xyz/ca.pem";
      expect(() => loadMtlsServerCerts()).toThrow(/mTLS server certificates missing/);
    });
  });

  describe("loadMtlsClientCert", () => {
    it("returns key/cert/ca buffers when the real ./certs files exist", () => {
      mocks.mtls_client_key_path = "./certs/node-client-key.pem";
      mocks.mtls_client_cert_path = "./certs/node-client.pem";
      mocks.mtls_ca_path = "./certs/ca.pem";
      const certs = loadMtlsClientCert();
      expect(certs).toBeDefined();
      expect(Buffer.isBuffer(certs.key)).toBe(true);
      expect(Buffer.isBuffer(certs.cert)).toBe(true);
      expect(Buffer.isBuffer(certs.ca)).toBe(true);
      expect(certs.key.length).toBeGreaterThan(0);
      expect(certs.cert.length).toBeGreaterThan(0);
      expect(certs.ca.length).toBeGreaterThan(0);
    });

    it("throws loudly when the client cert files are missing (no silent fallback)", () => {
      mocks.mtls_client_key_path = "/tmp/definitely-not-a-real-cert-dir-xyz/node-client-key.pem";
      mocks.mtls_client_cert_path = "/tmp/definitely-not-a-real-cert-dir-xyz/node-client.pem";
      mocks.mtls_ca_path = "/tmp/definitely-not-a-real-cert-dir-xyz/ca.pem";
      expect(() => loadMtlsClientCert()).toThrow(/mTLS client certificates missing/);
    });
  });
});
