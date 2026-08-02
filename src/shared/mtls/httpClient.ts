import { request as httpsRequest } from "node:https";
import { loadMtlsClientCert } from "./certs";

interface MtlsFetchInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string | null | FormData;
  signal?: AbortSignal;
}

function abortError(): Error {
  const e = new Error("AI service request aborted");
  e.name = "AbortError";
  return e;
}

/** Serialize FormData to multipart bytes with a generated boundary. */
export async function formDataToMultipart(form: FormData): Promise<{ body: Buffer; contentType: string }> {
  const boundary = "----mtlsAurex" + Math.random().toString(16).slice(2);
  const chunks: Buffer[] = [];
  const pushText = (s: string) => chunks.push(Buffer.from(s, "latin1"));
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") {
      pushText(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`);
    } else {
      const file = value as File;
      const buf = Buffer.from(await file.arrayBuffer());
      const name = (file as any).name || "file";
      const type = (file as any).type || "application/octet-stream";
      pushText(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`
      );
      chunks.push(buf);
      pushText("\r\n");
    }
  }
  pushText(`--${boundary}--\r\n`);
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

/** fetch-compatible, mTLS-aware request.
 *  http:// -> delegates to global fetch (dev/tests; no client cert needed; native FormData).
 *  https:// -> node:https presenting the node-client cert (mTLS; production path). */
export async function mtlsFetch(input: string, init: MtlsFetchInit = {}): Promise<Response> {
  if (input.startsWith("http://")) {
    return globalThis.fetch(input, init as unknown as RequestInit);
  }

  const certs = loadMtlsClientCert(); // fail-loud: throws if certs missing
  const url = new URL(input);

  let body: Buffer | null = null;
  let contentType: string | null = null;
  if (init.body instanceof FormData) {
    const ser = await formDataToMultipart(init.body);
    body = ser.body;
    contentType = ser.contentType;
  } else if (typeof init.body === "string") {
    body = Buffer.from(init.body);
  }

  const headers: Record<string, string> = init.headers ? { ...init.headers } : {};
  if (contentType) headers["Content-Type"] = contentType;
  if (body) headers["Content-Length"] = String(body.length);

  return new Promise<Response>((resolve, reject) => {
    const req = httpsRequest(
      {
        hostname: url.hostname,
        port: url.port || undefined,
        path: url.pathname + url.search,
        method: init.method || "GET",
        cert: certs.cert,
        key: certs.key,
        ca: certs.ca,
        rejectUnauthorized: true,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const rh = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (v !== undefined) rh.set(k, Array.isArray(v) ? v.join(", ") : String(v));
          }
          resolve(
            new Response(Buffer.concat(chunks), {
              status: res.statusCode ?? 500,
              statusText: res.statusMessage ?? "",
              headers: rh,
            })
          );
        });
      }
    );
    req.on("error", (err) => reject(err));

    if (init.signal) {
      const onAbort = () => {
        req.destroy();
        reject(abortError());
      };
      if (init.signal.aborted) { onAbort(); return; }
      init.signal.addEventListener("abort", onAbort, { once: true });
      req.on("close", () => init.signal?.removeEventListener("abort", onAbort));
    }

    if (body) req.write(body);
    req.end();
  });
}