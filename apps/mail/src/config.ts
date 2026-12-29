import { type Keyring, parseKeyring } from "@omni/crypto";
import { commaList, optionalText } from "@omni/contracts/env";
import { z } from "zod";
import { hostList } from "./mail-hosts.ts";

const keyring = z.string().transform((value, ctx) => {
  try {
    return parseKeyring(value) satisfies Keyring;
  } catch (error) {
    ctx.addIssue({ code: "custom", message: (error as Error).message });
    return z.NEVER satisfies Keyring;
  }
});

const hosts = z
  .string()
  .optional()
  .transform((value) => [...hostList(value)]);

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(8788),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  SENTRY_DSN: optionalText.pipe(z.url().optional()),
  SENTRY_ENVIRONMENT: z.string().min(1).default("production"),
  MAIL_SERVICE_HMAC_SECRET: z.string().min(32),
  WORKER_URL: z.url(),
  MAIL_CREDENTIALS_KEY: keyring,
  S3_ENDPOINT: z.url(),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_REGION: z.string().min(1).default("auto"),
  IMAGE_PROXY_URL: z.string().min(1).default("/api/image-proxy"),
  ATTACHMENT_URL: z.string().min(1).default("/api/attachments"),
  SYNC_INTERVAL_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(5 * 60_000),
  OUTBOX_INTERVAL_MS: z.coerce.number().int().positive().default(30_000),
  NOTIFY_SWEEP_MS: z.coerce.number().int().positive().default(60_000),
  MAILBOX_RETRY_COOLDOWN_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60_000),
  MAILBOX_CONCURRENCY: z.coerce.number().int().positive().default(4),
  PURELYMAIL_API_TOKEN: optionalText,
  PURELYMAIL_CREDIT_WARN_USD: z.coerce.number().nonnegative().default(5),
  GOOGLE_CLIENT_ID: optionalText,
  GOOGLE_CLIENT_SECRET: optionalText,
  MICROSOFT_CLIENT_ID: optionalText,
  MICROSOFT_CLIENT_SECRET: optionalText,
  GMAIL_SYNC_DAYS: z.coerce.number().int().nonnegative().default(7),
  DNS_RESOLVERS: commaList,
  MAIL_ALLOW_PLAINTEXT_HOSTS: hosts,
  MAIL_ALLOW_PRIVATE_HOSTS: hosts,
  DNS_NAMESERVER_PORT: z.coerce.number().int().positive().max(65_535).default(53),
  DNS_TIMEOUT_MS: z.coerce.number().int().positive().default(2_000),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = schema
    .refine((config) => !config.GOOGLE_CLIENT_ID === !config.GOOGLE_CLIENT_SECRET, {
      message: "set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET together, or neither",
      path: ["GOOGLE_CLIENT_SECRET"],
    })
    .refine((config) => !config.MICROSOFT_CLIENT_ID === !config.MICROSOFT_CLIENT_SECRET, {
      message: "set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET together, or neither",
      path: ["MICROSOFT_CLIENT_SECRET"],
    })
    .safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`invalid mail service config:\n  ${problems.join("\n  ")}`);
  }
  return parsed.data satisfies Config;
}
