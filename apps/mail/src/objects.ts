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
  const within = (bytes: number) =>
    AbortSignal.timeout((options.timeoutMs ?? transferTimeoutMs)(bytes));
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
      const response = await client.fetch(url(key), {
        method: "PUT",
        body: typeof body === "string" ? body : new Uint8Array(body),
        headers: { "content-type": contentType },
        signal: within(typeof body === "string" ? Buffer.byteLength(body) : body.byteLength),
      });
      await checked(key, response);
    },
    async putFile(key, file, contentType) {
      const response = await client.fetch(url(key), {
        method: "PUT",
        body: Readable.toWeb(createReadStream(file.path)) as ReadableStream<Uint8Array>,
        headers: {
          "content-type": contentType,
          "content-length": String(file.size),
          "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
        },
        duplex: "half",
        signal: within(file.size),
      } as RequestInit);
      await checked(key, response);
    },
    async get(key) {
      const response = await client.fetch(url(key), { signal: within(LARGEST_READ_BYTES) });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`object get ${key} failed: ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    },
  };
};
