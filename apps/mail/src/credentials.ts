import { decryptCredential, encryptCredential, type Keyring } from "@omni/crypto";
import { z } from "zod";
import type { MailAuth } from "./mailbox-config.ts";
import { type GoogleOAuth, googleTokenSource } from "./providers/gmail.ts";
import { type MicrosoftOAuth, microsoftTokenSource } from "./providers/microsoft.ts";

const endpoint = z.object({
  host: z.string().min(1),
  port: z.number().int().positive(),
  secure: z.boolean(),
});

const passwordSchema = z.object({
  user: z.string().min(1),
  pass: z.string().min(1),
  imap: endpoint,
  smtp: endpoint,
});

const googleSchema = z.object({
  oauth: z.literal("google"),
  user: z.string().min(1),
  refreshToken: z.string().min(1),
  accessToken: z.string().min(1).optional(),
  accessTokenExpiresAt: z.number().int().optional(),
  imap: endpoint,
  smtp: endpoint,
});

const microsoftSchema = z.object({
  oauth: z.literal("microsoft"),
  user: z.string().min(1),
  refreshToken: z.string().min(1),
  accessToken: z.string().min(1).optional(),
  accessTokenExpiresAt: z.number().int().optional(),
  imap: endpoint,
  smtp: endpoint,
});

const credentialsSchema = z.union([googleSchema, microsoftSchema, passwordSchema]);

export type PasswordCredentials = z.infer<typeof passwordSchema>;

export type GoogleCredentials = z.infer<typeof googleSchema>;

export type MicrosoftCredentials = z.infer<typeof microsoftSchema>;

export type MailboxCredentials = PasswordCredentials | GoogleCredentials | MicrosoftCredentials;

/** The ciphertext is bound to `mailboxId`: copied to another row, it fails to decrypt. */
export function sealCredentials(
  keyring: Keyring,
  mailboxId: string,
  credentials: MailboxCredentials,
) {
  return encryptCredential(
    keyring,
    JSON.stringify(credentialsSchema.parse(credentials)),
    mailboxId,
  ) satisfies Promise<string>;
}

export async function openCredentials(keyring: Keyring, mailboxId: string, envelope: string) {
  return credentialsSchema.parse(
    JSON.parse(await decryptCredential(keyring, envelope, mailboxId)),
  ) satisfies MailboxCredentials;
}

/** Google credentials need the OAuth client to refresh; without one they cannot log in. */
export class OAuthNotConfiguredError extends Error {
  override name = "OAuthNotConfiguredError";
}

export interface OAuthClients {
  google?: GoogleOAuth | undefined;
  microsoft?: MicrosoftOAuth | undefined;
  onRefreshToken?: ((refreshToken: string) => void) | undefined;
}

/** How a mailbox with these credentials logs in to IMAP and SMTP. */
export const mailboxAuth: (
  credentials: MailboxCredentials,
  oauth?: GoogleOAuth | OAuthClients,
) => MailAuth = (credentials, oauth) => {
  if (!("oauth" in credentials)) return { kind: "password", pass: credentials.pass };
  const clients: OAuthClients =
    oauth && "exchangeCode" in oauth ? { google: oauth } : (oauth ?? {});
  if (credentials.oauth === "microsoft") {
    if (!clients.microsoft) {
      throw new OAuthNotConfiguredError(
        "a Microsoft mailbox needs MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET",
      );
    }
    return {
      kind: "oauth2",
      token: microsoftTokenSource(clients.microsoft, credentials, clients.onRefreshToken),
    };
  }
  if (!clients.google) {
    throw new OAuthNotConfiguredError(
      "a Google mailbox needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET",
    );
  }
  return { kind: "oauth2", token: googleTokenSource(clients.google, credentials) };
};
