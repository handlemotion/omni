import {
  DNS_LOOKUP_PATH,
  dnsLookupResultSchema,
  PROVISION_DOMAIN_PATH,
  provisionDomainResultSchema,
  type DnsAnswer,
  type DnsLookupBody,
} from "@omni/contracts";
import { challengeMatches, newChallenge } from "@omni/crypto";
import {
  advanceOrgSetup,
  conflictingLock,
  type Db,
  type DomainAuditAction,
  type DomainClaim,
  type DomainSetup,
  isManager,
  listVerifiedLocks,
  type MailDomain,
  lockClaim,
  memberInOrg,
  openClaim,
  orgOwnerEmails,
  recordAudit,
  recordChallengeState,
  saveMailDomain,
  schema,
  touchClaim,
} from "@omni/db";
import { challengeRecordName } from "@omni/mail-core/domains";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { ApiFailure } from "./errors.ts";
import { systemMailSender } from "./system-mail.ts";
import { inspectDomain } from "./dns-check.ts";
import { callMailService, type MailServiceScope } from "./mail-service.ts";

export interface DomainDeps extends MailServiceScope {
  db: Db;
  /** Cloudflare Email Sending, for notices to owners. */
  email: SendEmail;
  waitUntil(promise: Promise<unknown>): void;
}

/** The domain's own nameservers' answers, through the mail service. */
export function lookupDns(scope: MailServiceScope, body: DnsLookupBody) {
  return callMailService(scope, DNS_LOOKUP_PATH, body, dnsLookupResultSchema);
}

/**
 * Resumable setup: a claimed domain counts as added; once it is locked and every
 * provider record passed (`domainView(...).verified`), as DNS verified.
 */
export function advanceDomainStep(db: Db, orgId: string, view: { verified: boolean }) {
  return advanceOrgSetup(db, orgId, view.verified ? "dns_verified" : "domain_added");
}

type DomainPhase =
  | { kind: "claimed"; claim: DomainClaim }
  | { kind: "locked"; claim: DomainClaim | null; lock: MailDomain };

const phaseOf: (setup: DomainSetup) => DomainPhase = (setup) => {
  if (setup.claim === null) return { kind: "locked", claim: null, lock: setup.lock };
  if (setup.lock) return { kind: "locked", claim: setup.claim, lock: setup.lock };
  return { kind: "claimed", claim: setup.claim };
};

const domainStatus: (phase: DomainPhase, now: Date) => "pending" | "verified" | "expired" = (
  phase,
  now,
) => {
  if (phase.kind === "locked") return "verified";
  return phase.claim.expiresAt <= now ? "expired" : "pending";
};

function challengeView(setup: DomainSetup, value: string | undefined) {
  const { claim, lock } = setup;
  if (!claim) return null;
  return {
    type: "TXT" as const,
    name: challengeRecordName(claim.domain),
    value: value ?? null,
    verified: claim.status === "verified" && lock?.dnsLostAt == null,
    diagnostic: claim.lastCheck?.challenge ?? null,
  };
}

function recordViews(setup: DomainSetup) {
  const records = setup.lock?.dnsRecords ?? setup.claim?.dnsRecords ?? [];
  const checked = setup.claim?.lastCheck?.records ?? [];
  return records.map((record) => ({
    ...record,
    diagnostic: checked.find((d) => d.type === record.type && d.name === record.name) ?? null,
  }));
}

function phaseFacts(phase: DomainPhase) {
  if (phase.kind === "locked") {
    const { claim, lock } = phase;
    return {
      id: claim?.id ?? lock.id,
      domain: lock.domain,
      provider: lock.provider,
      checkedAt: lock.checkedAt,
      expiresAt: null,
    };
  }
  const { claim } = phase;
  return {
    id: claim.id,
    domain: claim.domain,
    provider: claim.provider,
    checkedAt: claim.checkedAt,
    expiresAt: claim.expiresAt.toISOString(),
  };
}

/**
 * What the onboarding screen shows for a domain, with the last check's verdict on each record.
 * `challengeValue` (and the one-click URL that carries it) only right after the value is made.
 */
export function domainView(
  setup: DomainSetup,
  options: {
    challengeValue?: string;
    addError?: string;
    domainConnectUrl?: string | null;
    now?: Date;
  } = {},
) {
  const { lock } = setup;
  const phase = phaseOf(setup);
  const facts = phaseFacts(phase);
  const check = setup.claim?.lastCheck ?? null;
  return {
    id: facts.id,
    domain: facts.domain,
    status: domainStatus(phase, options.now ?? new Date()),
    provider: facts.provider,
    challenge: challengeView(setup, options.challengeValue),
    records: recordViews(setup),
    dnsHost: check?.host ?? null,
    domainConnect: check?.domainConnect
      ? { providerName: check.domainConnect.providerName, url: options.domainConnectUrl ?? null }
      : null,
    added: lock?.addedAt != null,
    verified: lock?.verifiedAt != null,
    dnsLost: lock?.dnsLostAt != null,
    checkedAt: facts.checkedAt?.toISOString() ?? null,
    expiresAt: facts.expiresAt,
    ...(options.addError ? { addError: options.addError } : {}),
  };
}

export type DomainView = ReturnType<typeof domainView>;

async function challengeInDns(scope: MailServiceScope, domain: string, hash: string) {
  const name = challengeRecordName(domain);
  const result = await lookupDns(scope, { domain, queries: [{ name, type: "TXT" }] });
  const answer: DnsAnswer = result.answers[0]!.answer;
  if (answer.status === "error") return null;
  return answer.status === "found" && (await challengeMatches(answer.values, hash));
}

/**
 * Opens a claim on `domain` for the member's org and returns it with the challenge to publish.
 * Refused when another org locks the domain or a parent of it, or past the pending cap.
 */
export async function claimDomain(
  deps: DomainDeps,
  member: { id: string; orgId: string; userId?: string },
  domain: string,
  host?: "gmail" | "microsoft" | "icloud",
) {
  const { db } = deps;
  const conflict = await conflictingLock(db, member.orgId, domain);
  if (conflict) {
    const exact = conflict.domain === domain;
    const managerInSource =
      exact && member.userId
        ? await memberInOrg(db, member.userId, conflict.orgId).then((m) => !!m && isManager(m.role))
        : false;
    const sourceOrgName = managerInSource ? await orgName(db, conflict.orgId) : undefined;
    throw new ApiFailure(
      "conflict",
      exact
        ? `${domain} is already set up by another workspace`
        : `${domain} is under ${conflict.domain}, which another workspace set up`,
      {
        details: {
          kind: "domain_in_use",
          domain,
          lockedDomain: conflict.domain,
          canTransfer: managerInSource,
          ...(sourceOrgName ? { sourceOrgName } : {}),
          canRequestTransfer: true,
        },
      },
    );
  }
  const provision =
    host === "gmail" || host === "microsoft" || host === "icloud"
      ? { provider: host }
      : await callMailService(
          deps,
          PROVISION_DOMAIN_PATH,
          { domain, add: false },
          provisionDomainResultSchema,
        );
  const challenge = await newChallenge();
  const opened = await openClaim(db, {
    orgId: member.orgId,
    domain,
    memberId: member.id,
    challengeHash: challenge.hash,
    provider: provision.provider,
    dnsRecords: provision.provider === "purelymail" ? provision.records : [],
  });
  if ("error" in opened) {
    throw new HTTPException(409, {
      message: "this workspace already has 5 domains waiting for DNS: finish one or let it expire",
    });
  }
  if (opened.created) {
    await audit(deps, member.orgId, member.id, "domain.claimed", domain);
  }
  const claim = await withCheck(deps, opened.claim);
  return { claim, challengeValue: opened.created ? challenge.value : undefined };
}

/**
 * Runs a check of the claim's DNS and stores it on the claim. Best effort: a claim whose DNS
 * cannot be read yet is still a claim, and the next check tries again.
 */
export const withCheck: (deps: DomainDeps, claim: DomainClaim) => Promise<DomainClaim> = async (
  deps,
  claim,
) => {
  try {
    const { check } = await inspectDomain(deps, {
      domain: claim.domain,
      challengeHash: claim.challengeHash,
      records: claim.dnsRecords,
      provider: claim.provider,
      previous: claim.lastCheck,
    });
    await touchClaim(deps.db, claim.id, check);
    return { ...claim, lastCheck: check, checkedAt: new Date() };
  } catch (error) {
    deps.log.warn("domains.inspect_failed", { orgId: claim.orgId, error });
    return claim;
  }
};

/**
 * Checks a domain: its challenge (locking it on the first pass), then the provider's records.
 * Returns the setup as it now stands and the provider's refusal, if any.
 */
export const checkDomain: (
  deps: DomainDeps,
  member: { id: string; orgId: string },
  setup: DomainSetup,
) => Promise<{ setup: DomainSetup; addError?: string }> = async (deps, member, setup) => {
  const { db } = deps;
  let { claim, lock } = setup;
  const domain = (claim?.domain ?? lock?.domain)!;

  if (claim && !lock) {
    if (claim.expiresAt <= new Date()) {
      throw new HTTPException(410, {
        message: `the claim on ${domain} expired: add the domain again`,
      });
    }
    const { check, challengeFound } = await inspectDomain(deps, {
      domain,
      challengeHash: claim.challengeHash,
      records: claim.dnsRecords,
      provider: claim.provider,
      previous: claim.lastCheck,
    });
    await touchClaim(db, claim.id, check);
    claim = { ...claim, lastCheck: check, checkedAt: new Date() };
    if (!challengeFound) return { setup: { claim, lock } };
    const result = await lockClaim(db, claim);
    if (!result.ok) {
      if (result.reason === "expired") {
        throw new HTTPException(410, {
          message: `the claim on ${domain} expired: add the domain again`,
        });
      }
      await audit(deps, member.orgId, member.id, "domain.claim_refused", domain, {
        lockedDomain: result.by,
      });
      throw new HTTPException(409, { message: `${domain} was set up by another workspace first` });
    }
    if (result.locked) {
      await audit(deps, member.orgId, member.id, "domain.verified", domain);
    }
    lock = result.lock;
    claim = { ...claim, status: "verified" };
  } else if (claim && lock) {
    const { check, challengeFound } = await inspectDomain(deps, {
      domain,
      challengeHash: claim.challengeHash,
      records: lock.dnsRecords,
      provider: lock.provider,
      previous: claim.lastCheck,
    });
    await touchClaim(db, claim.id, check);
    claim = { ...claim, lastCheck: check, checkedAt: new Date() };
    if (challengeFound !== null) {
      await applyChallengeState(deps, member.id, lock.orgId, domain, challengeFound);
    }
  }

  return addAtProvider(deps, claim, lock!);
};

async function addAtProvider(deps: DomainDeps, claim: DomainClaim | null, lock: MailDomain) {
  if (lock.provider === "gmail" || lock.provider === "microsoft" || lock.provider === "icloud") {
    const result: { setup: DomainSetup; addError?: string } = {
      setup: { claim, lock } as DomainSetup,
    };
    return result;
  }
  const { db } = deps;
  const domain = lock.domain;
  const provision = await callMailService(
    deps,
    PROVISION_DOMAIN_PATH,
    { domain, add: true },
    provisionDomainResultSchema,
  );
  const records = provision.provider === "purelymail" ? provision.records : [];
  const saved = await saveMailDomain(db, {
    orgId: lock.orgId,
    domain,
    provider: provision.provider,
    dnsRecords: records,
    added: provision.provider === "imap" || provision.added,
    verified:
      provision.provider === "imap" || (provision.added && records.every((r) => r.verified)),
  });
  if (!saved)
    throw new HTTPException(409, { message: `${domain} is no longer set up by this workspace` });
  const result: { setup: DomainSetup; addError?: string } = {
    setup: { claim, lock: saved } as DomainSetup,
    addError: provision.provider === "purelymail" ? provision.addError : undefined,
  };
  return result;
}

async function applyChallengeState(
  deps: DomainDeps,
  actorMemberId: string | null,
  orgId: string,
  domain: string,
  ok: boolean,
) {
  const change = await recordChallengeState(deps.db, { orgId, domain, ok });
  if (!change) return;
  const action = change === "lost" ? "domain.dns_lost" : "domain.dns_restored";
  await audit(deps, orgId, actorMemberId, action, domain);
  await notifyOwners(deps, orgId, {
    subject:
      change === "lost" ? `Sending from ${domain} is paused` : `Sending from ${domain} is back on`,
    text:
      change === "lost"
        ? [
            `${deps.config.auth.appName} can no longer find the ${challengeRecordName(domain)} TXT record in ${domain}'s DNS.`,
            "",
            `Mail from ${domain} is paused until it is back. The domain stays with your workspace.`,
            `Put the record back, or make a new value on the domain's setup page and add that.`,
          ].join("\n")
        : `The ${challengeRecordName(domain)} TXT record is back, so mail from ${domain} is sending again.`,
  });
}

/**
 * The scheduled re-check: every verified lock's challenge, in turn. A name that gives no answer
 * is skipped, so a nameserver outage never pauses anyone's mail.
 */
export async function recheckLocks(deps: DomainDeps) {
  const locks = await listVerifiedLocks(deps.db);
  let changed = 0;
  for (const lock of locks) {
    try {
      const found = await challengeInDns(deps, lock.domain, lock.challengeHash);
      if (found === null || found === (lock.dnsLostAt === null)) continue;
      await applyChallengeState(deps, null, lock.orgId, lock.domain, found);
      changed++;
    } catch (error) {
      deps.log.warn("domains.recheck_failed", { orgId: lock.orgId, error });
    }
  }
  return { checked: locks.length, changed };
}

export async function audit(
  deps: Pick<DomainDeps, "db">,
  orgId: string,
  actorMemberId: string | null,
  action: DomainAuditAction,
  domain: string,
  data?: Record<string, unknown>,
) {
  return recordAudit(deps.db, { orgId, actorMemberId, action, subject: domain, data });
}

/**
 * Mails every owner of `orgId` through Email Sending. Without SYSTEM_MAIL_FROM there is no sender:
 * the audit log stays the record.
 */
export async function notifyOwners(
  deps: DomainDeps,
  orgId: string,
  message: { subject: string; text: string },
) {
  if (!deps.config.SYSTEM_MAIL_FROM) {
    deps.log.warn("domains.notify_skipped", { orgId, reason: "SYSTEM_MAIL_FROM is not set" });
    return;
  }
  const send = systemMailSender(deps);
  for (const to of await orgOwnerEmails(deps.db, orgId)) await send({ to, ...message });
}

/** The org's name, for mail that tells owners about another workspace. */
export async function orgName(db: Db, orgId: string) {
  const [row] = await db
    .select({ name: schema.organizations.name })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, orgId));
  return row?.name ?? "another workspace";
}
