import { randomUUIDv7 } from "node:crypto";
import type { IcloudConnectBody, IcloudConnectResult } from "@omni/contracts";
import { PLAN_LIMITS } from "@omni/contracts";
import type { Keyring } from "@omni/crypto";
import {
  capUsage,
  type Db,
  findIcloudMailboxes,
  findOrgMailbox,
  mailboxOwnerIds,
  placeForAddress,
  saveMailbox,
  workspacePlan,
} from "@omni/db";
import { type PasswordCredentials, sealCredentials } from "../credentials.ts";
import type { Logger } from "../log.ts";
import type { ServerEndpoint } from "../mailbox-config.ts";
import { ProvisionError } from "../provisioning.ts";
import { verifyImapLogin } from "../verify-login.ts";

export const ICLOUD_SERVERS: { imap: ServerEndpoint; smtp: ServerEndpoint } = {
  imap: { host: "imap.mail.me.com", port: 993, secure: true },
  smtp: { host: "smtp.mail.me.com", port: 587, secure: false },
};

/**
 * Verifies the iCloud Mail app-specific password over IMAP and saves the account as a personal
 * mailbox, then connects it. An iCloud address needs no domain claim: a successful IMAP login
 * proves the person controls the mailbox.
 */
export async function connectIcloud(
  deps: {
    db: Db;
    keyring: Keyring;
    /** Where IMAP and SMTP live; iCloud Mail in production. */
    servers?: { imap: ServerEndpoint; smtp: ServerEndpoint };
    connect(mailboxId: string): Promise<void>;
    logger: Logger;
  },
  input: IcloudConnectBody,
) {
  const address = input.email.trim().toLowerCase();
  const user = (input.loginEmail ?? input.email).trim().toLowerCase();
  const pass = input.appPassword.trim();
  const servers = deps.servers ?? ICLOUD_SERVERS;
  const credentials: PasswordCredentials = { user, pass, ...servers };

  const refused = await verifyImapLogin(credentials);
  if (refused) throw new ProvisionError(422, refused);

  const previous = saving.get(address) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(() => save(deps, input, address, credentials));
  saving.set(address, run);
  try {
    return (await run) satisfies IcloudConnectResult;
  } finally {
    if (saving.get(address) === run) saving.delete(address);
  }
}

const saving = new Map<string, Promise<IcloudConnectResult>>();

async function save(
  deps: Parameters<typeof connectIcloud>[0],
  input: IcloudConnectBody,
  address: string,
  credentials: PasswordCredentials,
) {
  const { db, keyring, logger } = deps;
  input = await placeByAddress(db, input, address);
  const elsewhere = await findIcloudMailboxes(db, address);
  if (elsewhere.some((row) => row.orgId !== input.orgId)) {
    throw new ProvisionError(409, `${address} is connected in another workspace`);
  }
  const existing = await findOrgMailbox(db, input.orgId, address);
  if (existing && existing.provider !== "icloud") {
    throw new ProvisionError(409, `${address} is already a mailbox in this workspace`);
  }
  if (existing) {
    const owners = await mailboxOwnerIds(db, existing.id);
    if (!owners.includes(input.memberId)) {
      throw new ProvisionError(409, `${address} is connected by someone else in this workspace`);
    }
  }
  if (!existing && input.planCaps) {
    const plan = await workspacePlan(db, input.orgId);
    const max = PLAN_LIMITS[plan].mailboxes;
    if (max !== null && (await capUsage(db, input.orgId, "mailboxes")) >= max) {
      throw new ProvisionError(
        409,
        `this workspace's plan holds ${max} inboxes; move to a bigger plan for more`,
      );
    }
  }
  const mailboxId = existing?.id ?? randomUUIDv7();
  await saveMailbox(db, {
    id: mailboxId,
    orgId: input.orgId,
    address,
    kind: "personal",
    provider: "icloud",
    credentialsEnc: await sealCredentials(keyring, mailboxId, credentials),
    ownerMemberId: input.memberId,
    ...(input.senderName ? { senderName: input.senderName } : {}),
  });
  logger.info("icloud.connected", { orgId: input.orgId, mailboxId, reconnect: !!existing });
  void deps
    .connect(mailboxId)
    .catch((error: unknown) => logger.error("mailbox.connect_failed", { mailboxId, error }));
  const result: IcloudConnectResult = {
    mailboxId,
    address,
    created: !existing,
    orgId: input.orgId,
  };
  return result;
}

const PLACEMENT_REFUSALS = {
  not_a_member: "belongs to a workspace you are not a member of",
  outside_scope: "belongs elsewhere: sign in another way to connect it",
} as const;

const placeByAddress: (
  db: Db,
  input: IcloudConnectBody,
  address: string,
) => Promise<IcloudConnectBody> = async (db, input, address) => {
  if (!input.userId) return input;
  const place = await placeForAddress(db, {
    userId: input.userId,
    address,
    orgId: input.orgId,
    scopeOrgId: input.scopeOrgId,
  });
  if (!place.ok) throw new ProvisionError(409, `${address} ${PLACEMENT_REFUSALS[place.reason]}`);
  return { ...input, orgId: place.orgId, memberId: place.memberId };
};
