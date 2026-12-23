import { AwsClient } from "aws4fetch";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";

export interface ObjectStore {
  put(key: string, body: Uint8Array | string, contentType: string): Promise<void>;
  /** `put` streamed from a file, for objects too big to hold in memory. */
  putFile(key: string, file: { path: string; size: number }, contentType: string): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
}

export interface S3Options {
  /** e.g. `https://<account>.r2.cloudflarestorage.com` or `http://localhost:7070`. */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** R2 takes `auto`. */
  region: string;
  /** How long one transfer of `bytes` may take, retries included. Default `transferTimeoutMs`. */
  timeoutMs?: (bytes: number) => number;
}

const SLOWEST_BYTES_PER_MS = 256;
const LARGEST_READ_BYTES = 50 * 1024 * 1024;

/** 30 seconds, plus the time `bytes` take at 256 kB/s. */
export function transferTimeoutMs(bytes: number) {
  return 30_000 + Math.ceil(bytes / SLOWEST_BYTES_PER_MS);
}

/** Path-style S3 client over fetch. */
export const createS3Store: (options: S3Options) => ObjectStore = (options) => {
  const client = new AwsClient({
    accessKeyId: options.accessKeyId,
    secretAccessKey: options.secretAccessKey,
    service: "s3",
    region: options.region,
  });
  const within = async <T>(bytes: number, transfer: (signal: AbortSignal) => Promise<T>) => {
    // WARNING: the signal alone is not enough: a GC can drop the Request aws4fetch links it through.
    const controller = new AbortController();
    const expired = Promise.withResolvers<never>();
    const ms = (options.timeoutMs ?? transferTimeoutMs)(bytes);
    const timer = setTimeout(() => {
      const error = new DOMException(`timeout after ${ms} ms`, "TimeoutError");
      controller.abort(error);
      expired.reject(error);
    }, ms);
    try {
      return await Promise.race([transfer(controller.signal), expired.promise]);
    } finally {
      clearTimeout(timer);
    }
  };
  const base = `${options.endpoint.replace(/\/+$/, "")}/${encodeURIComponent(options.bucket)}`;
  const url = (key: string) => `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;

  const checked = async (key: string, response: Response) => {
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 200);
      throw new Error(`object put ${key} failed: ${response.status} ${detail}`);
    }
  };

  return {
    async put(key, body, contentType) {
      const bytes = typeof body === "string" ? Buffer.byteLength(body) : body.byteLength;
      await within(bytes, async (signal) => {
        const response = await client.fetch(url(key), {
          method: "PUT",
          body: typeof body === "string" ? body : new Uint8Array(body),
          headers: { "content-type": contentType },
          signal,
        });
        await checked(key, response);
      });
    },
    async putFile(key, file, contentType) {
      await within(file.size, async (signal) => {
        const response = await client.fetch(url(key), {
          method: "PUT",
          body: Readable.toWeb(createReadStream(file.path)) as ReadableStream<Uint8Array>,
          headers: {
            "content-type": contentType,
            "content-length": String(file.size),
            "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
          },
          duplex: "half",
          signal,
        } as RequestInit);
        await checked(key, response);
      });
    },
    async get(key) {
      return within(LARGEST_READ_BYTES, async (signal) => {
        const response = await client.fetch(url(key), { signal });
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`object get ${key} failed: ${response.status}`);
        return new Uint8Array(await response.arrayBuffer());
      });
    },
  };
};
