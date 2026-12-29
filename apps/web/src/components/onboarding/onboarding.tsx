import type { DnsRecord, Onboarding as OnboardingStatus, OnboardingDomain } from "@omni/client";
import { Cloudflare, Google, MicrosoftOutlook } from "@ridemountainpig/svgl-react";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Skeleton } from "skullet/react";
import { IconArrowRotateClockwise, IconMail, IconUsers } from "@/components/icons/central";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/field";
import { DnsRecordsTable } from "@/components/domain/dns-records-table";
import type {
  DnsRecord as TableRecord,
  DomainIssue,
} from "@/components/domain/domain-registry-utils";
import { Input, InputGroup } from "@/components/ui/input";
import { TextLink } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { appToast } from "@/components/ui/toast";
import { PlanPicker, SAMPLE_PLANS } from "@/components/billing/plan-picker";
import { WokSettingsKitProvider } from "@/components/settings/settings-kit-provider";
import { SettingsAddRow } from "@/components/settings/kit/settings-add-row";
import { SettingsInputRow } from "@/components/settings/kit/settings-input-row";
import {
  SettingsGroup,
  SettingsSection,
  SettingsSections,
} from "@/components/settings/kit/settings-layout";
import { SettingsRow } from "@/components/settings/kit/settings-row";
import {
  useCheckDomain,
  useCreateMailboxes,
  useCreateWorkspace,
  useFinishSetup,
  useOnboarding,
  useOnboardingExit,
  useRotateChallenge,
} from "@/hooks/use-onboarding";
import {
  useBilling,
  useConfirmCheckout,
  useStartCheckout,
  useStartTrial,
} from "@/hooks/use-billing";
import {
  useConnectGoogle,
  useGoogleAccounts,
  useGoogleReturn,
} from "@/hooks/use-google-connection";
import {
  useConnectMicrosoft,
  useMicrosoftAccounts,
  useMicrosoftReturn,
} from "@/hooks/use-microsoft-connection";
import { useInviteWithInbox } from "@/hooks/use-workspace-admin";
import type { PlanChoice } from "@/lib/billing";
import { googleErrorText, type GoogleOutcome } from "@/lib/google-connection";
import { microsoftErrorText, type MicrosoftOutcome } from "@/lib/microsoft-connection";
import {
  challengePasses,
  domainReady,
  needsSetup,
  onboardingPages,
  ownershipReady,
  pageDone,
  parseServer as server,
  recordPasses,
  rememberedChallenge,
  resumePage,
  watchDomain,
  type OnboardingPage,
} from "@/lib/onboarding";
import { useRealtimeConnection } from "@/hooks/use-realtime";
import { useSession } from "@/hooks/use-session";
import { OnboardingShell, PageFrame } from "./onboarding-chrome";
import { MailSetupStep } from "./onboarding-mail-step";

const notify = (message: string) => appToast.error(message, { id: message });

export function Onboarding() {
  return (
    <WokSettingsKitProvider>
      <OnboardingFlow />
    </WokSettingsKitProvider>
  );
}

function OnboardingFlow() {
  const status = useOnboarding();
  const google = useGoogleAccounts();
  const microsoft = useMicrosoftAccounts();
  const googleReturn = useGoogleReturn();
  const microsoftReturn = useMicrosoftReturn();
  const confirmCheckout = useConfirmCheckout();
  const [resuming, setResuming] = useState(() => needsSetup(status.data?.organization));
  const data = resuming ? status.data : undefined;
  const pages = onboardingPages(status.data);
  const [page, setPage] = useState<OnboardingPage>(() => {
    if (!resuming || !status.data) return "Workspace";
    return googleReturn || microsoftReturn ? "Domain" : resumePage(status.data);
  });
  const [domainId, setDomainId] = useState<string>();
  const domains = data?.domains ?? [];
  const domain = domains.find((d) => d.id === domainId) ?? domains.at(-1);
  const finish = useFinish();
  const index = pages.indexOf(page);
  const next = () => {
    const after = pages[index + 1];
    if (after) setPage(after);
    else finish.run();
  };
  const skipToTeam = () => {
    if (pages.includes("Team")) setPage("Team");
    else finish.run();
  };

  useCheckoutReturn(confirmCheckout, () => {
    setResuming(true);
    setPage((current) => (current === "Workspace" || current === "Plan" ? "Domain" : current));
  });

  const previous = pages[index - 1];
  const navigate = useNavigate();
  const inWorkspace = !!useSession().data?.member;
  const { exit, leave } = useOnboardingExit();
  const back = previous
    ? { label: "Back", onPress: () => setPage(previous) }
    : inWorkspace && exit.kind !== "sign-out"
      ? {
          label: exit.kind === "inbox" ? "Back to inbox" : `Back to ${exit.workspace.name}`,
          onPress: leave,
        }
      : !inWorkspace
        ? { label: "Back", onPress: () => void navigate({ to: "/welcome" }) }
        : undefined;

  const chooseDomain = (id: string) => {
    setDomainId(id);
    setPage("Records");
  };

  const handleDomainClaimed = (id: string, hasMailboxes: boolean) => {
    setDomainId(id);
    setPage(hasMailboxes ? "Team" : "Inbox");
  };

  return (
    <OnboardingShell pages={pages} current={page} back={back}>
      <Step
        page={page}
        data={data}
        domain={domain}
        googleAvailable={google.data?.available === true}
        microsoftAvailable={microsoft.data?.available === true}
        googleReturn={googleReturn}
        microsoftReturn={microsoftReturn}
        confirmingCheckout={confirmCheckout.isPending}
        finish={finish}
        workspaceName={resuming ? status.data?.organization?.name : undefined}
        onWorkspace={() => {
          setResuming(true);
          next();
        }}
        onDomain={chooseDomain}
        onDomainClaimed={handleDomainClaimed}
        onSkipMail={skipToTeam}
        onDone={next}
      />
    </OnboardingShell>
  );
}

function useCheckoutReturn(
  confirmCheckout: ReturnType<typeof useConfirmCheckout>,
  onPaid: () => void,
) {
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get("checkout_session_id");
    if (!sessionId) return;
    handled.current = true;
    params.delete("checkout_session_id");
    const clean = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${clean ? `?${clean}` : ""}${window.location.hash}`,
    );
    confirmCheckout.mutate(sessionId, {
      onSuccess: (result) => {
        if (result.paid) {
          appToast.success("Plan activated.");
          onPaid();
        }
      },
      onError: (error) => {
        appToast.error(error.message || "Could not confirm payment yet. Refresh in a moment.");
      },
    });
  }, [confirmCheckout, onPaid]);
}

function Step(props: {
  page: OnboardingPage;
  data: OnboardingStatus | undefined;
  domain: OnboardingDomain | undefined;
  googleAvailable: boolean;
  microsoftAvailable: boolean;
  googleReturn: GoogleOutcome | null;
  microsoftReturn: MicrosoftOutcome | null;
  confirmingCheckout: boolean;
  finish: ReturnType<typeof useFinish>;
  workspaceName: string | undefined;
  onWorkspace: () => void;
  onDomain: (domainId: string) => void;
  onDomainClaimed: (domainId: string, hasMailboxes: boolean) => void;
  onSkipMail: () => void;
  onDone: () => void;
}) {
  const { domain, finish } = props;
  const mailboxes = props.data?.mailboxes ?? [];
  const mailProps = {
    mailboxes,
    googleAvailable: props.googleAvailable,
    microsoftAvailable: props.microsoftAvailable,
    onDomain: props.onDomain,
    onDomainClaimed: props.onDomainClaimed,
    onSkip: props.onSkipMail,
    onContinue: props.onSkipMail,
  };
  switch (props.page) {
    case "Workspace":
    case "Plan":
      return (
        <WorkspaceAndPlanForm
          existing={props.workspaceName}
          billingEnabled={props.data?.billing.enabled ?? true}
          hasPaidPlan={pageDone("Plan", props.data)}
          confirming={props.confirmingCheckout}
          onDone={props.onWorkspace}
        />
      );
    case "Domain":
      return <MailSetupStep key={domain?.id ?? "new"} domain={domain} {...mailProps} />;
    case "Records":
      return domain ? (
        <DomainForm
          domain={domain}
          organizationId={props.data?.organization?.id ?? ""}
          onSkip={props.onSkipMail}
          onDone={props.onDone}
        />
      ) : (
        <MailSetupStep domain={undefined} {...mailProps} />
      );
    case "Inbox":
      return (
        <InboxStep
          domain={domain}
          mailboxes={mailboxes}
          googleReturn={props.googleReturn}
          microsoftReturn={props.microsoftReturn}
          onSkip={props.onDone}
          onDone={props.onDone}
        />
      );
    case "Team":
      return (
        <InviteForm
          finishing={finish.isPending}
          finishProblem={finish.problem}
          onDone={props.onDone}
        />
      );
  }
}

function useFinish() {
  const navigate = useNavigate();
  const finishSetup = useFinishSetup();
  return {
    run: () => finishSetup.mutate(undefined, { onSuccess: () => void navigate({ to: "/" }) }),
    isPending: finishSetup.isPending || finishSetup.isSuccess,
    problem: finishSetup.error?.message ?? null,
  };
}

function workspaceStepCopy(input: {
  showPlans: boolean;
  freeSelected: boolean;
  trial: boolean;
  trialDays: number;
  confirming: boolean;
}) {
  const { showPlans, freeSelected, trial, trialDays, confirming } = input;
  const submit = confirming
    ? "Confirming payment…"
    : !showPlans || freeSelected
      ? "Continue"
      : trial
        ? "Start free trial"
        : "Continue to payment";
  const description = !showPlans
    ? "Name your workspace to get started."
    : trial
      ? `Name your workspace and pick a plan. Paid plans include a ${trialDays}-day free trial.`
      : "Name your workspace and pick a plan. One flat price for the whole workspace.";
  return { submit, description };
}

function WorkspaceAndPlanForm(props: {
  existing?: string;
  billingEnabled: boolean;
  hasPaidPlan: boolean;
  confirming: boolean;
  onDone: () => void;
}) {
  const createWorkspace = useCreateWorkspace();
  const billing = useBilling({ enabled: props.billingEnabled });
  const startTrial = useStartTrial();
  const checkout = useStartCheckout();
  const [name, setName] = useState(props.existing ?? "");
  const exists = props.existing !== undefined;
  const [picked, setPicked] = useState<PlanChoice>({ plan: "team", interval: "month" });
  const [freeSelected, setFreeSelected] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const plan = billing.data?.enabled ? billing.data : null;
  const showPlans = props.billingEnabled && !props.hasPaidPlan && billing.data?.enabled !== false;
  const trial = plan?.trialAvailable ?? true;
  const pending =
    createWorkspace.isPending || startTrial.isPending || checkout.isPending || props.confirming;

  const handleContinue = async () => {
    setProblem(null);
    if (!exists && !name.trim()) return void notify("Enter a name for the workspace.");
    try {
      if (!exists) await createWorkspace.mutateAsync(name);
      if (!showPlans || freeSelected) return props.onDone();
      if (trial) {
        await startTrial.mutateAsync(picked);
        props.onDone();
      } else {
        await checkout.mutateAsync({ ...picked, returnPath: "/onboarding" });
      }
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  const copy = workspaceStepCopy({
    showPlans,
    freeSelected,
    trial,
    trialDays: plan?.trialDays ?? 7,
    confirming: props.confirming,
  });

  return (
    <PageFrame
      title="Set up your workspace"
      description={copy.description}
      submit={copy.submit}
      isPending={pending}
      problem={problem ?? billing.error?.message ?? null}
      onSubmit={() => void handleContinue()}
    >
      <SettingsSections>
        <TextField
          className="gap-2.5"
          value={name}
          onChange={setName}
          isReadOnly={exists}
          autoFocus
        >
          <Label className="sk-section-title flex min-h-6 items-center">Workspace name</Label>
          <Input id="onboarding-workspace-name" placeholder="Acme" />
        </TextField>

        {showPlans && (
          <section className="sk-section min-w-0">
            <Skeleton data={plan?.plans} sample={SAMPLE_PLANS} label="Loading plans">
              {(plans) => (
                <PlanPicker
                  title="Plan"
                  plans={plans}
                  value={picked}
                  onChange={(next) => {
                    setFreeSelected(false);
                    setPicked(next);
                  }}
                  free={{ selected: freeSelected, onSelect: () => setFreeSelected(true) }}
                />
              )}
            </Skeleton>
          </section>
        )}
      </SettingsSections>
    </PageFrame>
  );
}

const keepsHost = (d: OnboardingDomain) =>
  d.provider === "imap" ||
  d.provider === "gmail" ||
  d.provider === "microsoft" ||
  d.provider === "icloud";

const connectProblem = (google: GoogleOutcome | null, microsoft: MicrosoftOutcome | null) =>
  google?.kind === "error"
    ? googleErrorText(google.reason)
    : microsoft?.kind === "error"
      ? microsoftErrorText(microsoft.reason)
      : null;

function InboxStep(props: {
  domain: OnboardingDomain | undefined;
  mailboxes: OnboardingStatus["mailboxes"];
  googleReturn: GoogleOutcome | null;
  microsoftReturn: MicrosoftOutcome | null;
  onSkip: () => void;
  onDone: () => void;
}) {
  const { domain } = props;
  useOAuthElsewhere(props.googleReturn ?? props.microsoftReturn, props.mailboxes, domain?.domain);
  if (domain && domain.provider !== "gmail" && domain.provider !== "microsoft") {
    return (
      <MailboxesForm
        domain={domain}
        ownHost={domain.provider === "imap"}
        created={props.mailboxes}
        onSkip={props.onSkip}
        onDone={props.onDone}
      />
    );
  }
  return (
    <ConnectInboxForm
      provider={domain?.provider === "microsoft" ? "microsoft" : "gmail"}
      mailboxes={props.mailboxes}
      problem={connectProblem(props.googleReturn, props.microsoftReturn)}
      onSkip={props.onSkip}
      onDone={props.onDone}
    />
  );
}

function useOAuthElsewhere(
  outcome: GoogleOutcome | MicrosoftOutcome | null,
  mailboxes: OnboardingStatus["mailboxes"],
  domain: string | undefined,
) {
  const [told, setTold] = useState(false);
  const id = outcome?.kind === "connected" ? outcome.mailboxId : null;
  useEffect(() => {
    if (told || !id || mailboxes.some((m) => m.id === id)) return;
    setTold(true);
    appToast.message("Added to your Personal space", {
      description: domain
        ? `That account isn't on ${domain}, so it opens in your Personal space, not this workspace.`
        : "That account isn't on your company's domain, so it opens in your Personal space.",
    });
  }, [told, id, mailboxes, domain]);
}

function ConnectInboxForm(props: {
  provider: "gmail" | "microsoft";
  mailboxes: OnboardingStatus["mailboxes"];
  problem: string | null;
  onSkip: () => void;
  onDone: () => void;
}) {
  const connectGoogle = useConnectGoogle("onboarding");
  const connectMicrosoft = useConnectMicrosoft("onboarding");
  const isMicrosoft = props.provider === "microsoft";
  const connect = isMicrosoft ? connectMicrosoft : connectGoogle;

  return (
    <PageFrame
      title="Connect your inbox"
      description={
        isMicrosoft
          ? "Sign in with Microsoft and your Outlook mail opens in Wok, ready to read and answer."
          : "Sign in with Google and your Gmail opens in Wok, ready to read and answer."
      }
      submit={props.mailboxes.length > 0 ? "Continue" : "Skip"}
      problem={props.problem}
      onSkip={props.mailboxes.length > 0 ? props.onSkip : undefined}
      onSubmit={props.onDone}
    >
      <SettingsGroup>
        {props.mailboxes.map((m) => (
          <SettingsRow
            key={m.id}
            avatar={
              <span className="sk-icon-badge">
                {m.provider === "gmail" ? (
                  <Google aria-hidden className="size-4" />
                ) : m.provider === "microsoft" ? (
                  <MicrosoftOutlook aria-hidden className="size-4" />
                ) : (
                  <IconMail aria-hidden className="size-4" />
                )}
              </span>
            }
            label={m.address}
            control={<Badge intent="success">Connected</Badge>}
          />
        ))}
        <SettingsAddRow
          label={
            connect.isPending
              ? isMicrosoft
                ? "Opening Microsoft…"
                : "Opening Google…"
              : isMicrosoft
                ? "Connect Microsoft account"
                : "Connect Google account"
          }
          loading={connect.isPending}
          onPress={() => connect.mutate()}
        />
      </SettingsGroup>
    </PageFrame>
  );
}

const PURPOSES: { check: DnsRecord["check"]; purpose: string }[] = [
  { check: "ownership", purpose: "Prove you own it" },
  { check: "mx", purpose: "Receive mail" },
  { check: "spf", purpose: "Allow sending (SPF)" },
  { check: "dkim", purpose: "Sign outgoing mail (DKIM)" },
  { check: "dmarc", purpose: "Set a policy (DMARC)" },
];

type Diagnostic = NonNullable<DnsRecord["diagnostic"]>;

interface ShownRecord {
  check: DnsRecord["check"];
  type: DnsRecord["type"];
  name: string;
  value: string | null;
  priority?: number;
  verified: boolean;
  challenge?: boolean;
  diagnostic: Diagnostic | null;
}

const passes = (r: ShownRecord) => recordPasses(r);

function shownRecords(domain: OnboardingDomain) {
  const challenge: ShownRecord[] = domain.challenge
    ? [
        {
          check: "ownership",
          type: domain.challenge.type,
          name: domain.challenge.name,
          value: rememberedChallenge(domain),
          verified: challengePasses(domain),
          challenge: true,
          diagnostic: domain.challenge.diagnostic,
        },
      ]
    : [];
  const shown: ShownRecord[] = [...challenge, ...domain.records];
  return shown;
}

function recordGroups(domain: OnboardingDomain) {
  const records = shownRecords(domain);
  const groups = PURPOSES.map((p) => ({
    ...p,
    records: records.filter((r) => r.check === p.check),
  })).filter((g) => g.records.length > 0);
  return { groups, current: groups.findIndex((g) => !g.records.every(passes)) };
}

function groupProblems(
  domain: OnboardingDomain,
  group: ReturnType<typeof recordGroups>["groups"][number],
) {
  return [
    ...(group.check === "ownership" && domain.addError ? [domain.addError] : []),
    ...group.records
      .filter((r) => r.diagnostic && !passes(r) && r.diagnostic.status !== "missing")
      .map((r) => diagnosticText(r.diagnostic!)),
  ];
}

function DomainForm(props: {
  domain: OnboardingDomain;
  organizationId: string;
  onSkip: () => void;
  onDone: () => void;
}) {
  const checkDomain = useCheckDomain();
  const rotateChallenge = useRotateChallenge();
  const [problem, setProblem] = useState<string | null>(null);
  const { domain } = props;
  const owned = ownershipReady(domain);
  const { groups } = recordGroups(domain);
  const ownershipRecords = groups.filter((g) => g.check === "ownership").flatMap((g) => g.records);
  const mailRecords = groups.filter((g) => g.check !== "ownership").flatMap((g) => g.records);
  const mailStage = !keepsHost(domain) || mailRecords.length > 0;
  useRealtimeConnection(props.organizationId);
  useDomainWatch(domain.id, !domainReady(domain));

  const checkAndContinue = () => {
    setProblem(null);
    if (domainReady(domain) && domain.provider !== "imap") return props.onDone();
    checkDomain.mutate(domain.id, {
      onSuccess: (fresh) => {
        if (domainReady(fresh)) return props.onDone();
        if (!owned && ownershipReady(fresh)) return;
        const group = recordGroups(fresh).groups.find((g) => !g.records.every(passes));
        if (!group) return;
        const type = group.records[0]!.type;
        const why = groupProblems(fresh, group);
        if (why.length > 0) {
          appToast.error(`${type} record isn't right yet`, { description: why.join(" ") });
        } else {
          appToast.error(`${type} record not found yet`, {
            description: "Still checking. DNS can take a few minutes.",
          });
        }
      },
      onError: (error) => setProblem(error.message),
    });
  };
  const rotate = () => {
    setProblem(null);
    rotateChallenge.mutate(domain.id, { onError: (error) => setProblem(error.message) });
  };
  const setUpAutomatically = () => {
    setProblem(null);
    if (domain.domainConnect?.url) return window.location.assign(domain.domainConnect.url);
    rotateChallenge.mutate(domain.id, {
      onSuccess: (fresh) => {
        if (fresh.domainConnect?.url) window.location.assign(fresh.domainConnect.url);
        else {
          setProblem(
            "Your DNS host did not offer automatic setup this time. Add the records below.",
          );
        }
      },
      onError: (error) => setProblem(error.message),
    });
  };

  const mailOpen = owned && mailStage;
  const records = mailOpen ? mailRecords : ownershipRecords;

  return (
    <PageFrame
      title={mailOpen ? "Add the mail records" : `Verify you own ${domain.domain}`}
      description={
        <>
          Add {records.length === 1 ? "this record" : "each record"} at{" "}
          {domain.dnsHost ? <DnsHostLink host={domain.dnsHost} /> : "your DNS host"}.
          {!mailOpen && mailStage && " The mail records come next."}
        </>
      }
      submit="Continue"
      skipLabel="Verify later"
      isPending={checkDomain.isPending}
      problem={problem}
      onSkip={props.onSkip}
      onSubmit={checkAndContinue}
    >
      {domain.domainConnect && !domainReady(domain) && (
        <Button
          intent="outline"
          className="self-center"
          isPending={rotateChallenge.isPending}
          onPress={setUpAutomatically}
        >
          <ProviderLogo name={domain.domainConnect.providerName} />
          Set up automatically with {domain.domainConnect.providerName}
        </Button>
      )}
      <DnsRecordsTable
        {...tableData(records)}
        renderValue={(record) => {
          const shown = records.find((r) => r.challenge);
          if (!shown || shown.name !== record.name || shown.value !== null) return undefined;
          return passes(shown) ? (
            <span className="text-xs/4 text-foreground">In your DNS</span>
          ) : (
            <span className="flex min-w-0 items-center justify-end gap-3">
              <span className="text-xs/4 text-foreground">Hidden</span>
              <TooltipTrigger delay={300}>
                <Button
                  intent="plain"
                  size="sq-xs"
                  className="-my-px -me-1.5 text-muted-foreground *:[svg]:size-3.25 hover:text-foreground"
                  aria-label="Make a new value. It replaces the old one."
                  isPending={rotateChallenge.isPending}
                  onPress={rotate}
                >
                  <IconArrowRotateClockwise aria-hidden />
                </Button>
                <Tooltip arrow={false}>Make a new value. It replaces the old one.</Tooltip>
              </TooltipTrigger>
            </span>
          );
        }}
      />
    </PageFrame>
  );
}

function tableData(records: ShownRecord[]) {
  const rows = records.map((record) => {
    const done = passes(record);
    const wrong = !done && !!record.diagnostic && record.diagnostic.status !== "missing";
    const row: TableRecord = {
      type: record.type,
      name: record.name,
      value:
        record.value === null
          ? ""
          : (record.diagnostic?.suggestion ??
            (record.priority !== undefined ? `${record.priority} ${record.value}` : record.value)),
      purpose: record.check === "ownership" ? "ownership" : "routing",
      required: true,
      status: done ? "valid" : wrong ? "invalid" : "pending",
    };
    const issue: DomainIssue | null = wrong
      ? {
          code: record.diagnostic!.status,
          message:
            record.value === null
              ? `DNS has another value${record.diagnostic!.found.length > 0 ? ` (${record.diagnostic!.found.join(", ")})` : ""}. Make a new value above.`
              : diagnosticText(record.diagnostic!),
          record: row,
          retryable: true,
        }
      : null;
    return { row, issue };
  });
  return {
    records: rows.map((r) => r.row),
    issues: rows.flatMap((r) => (r.issue ? [r.issue] : [])),
  } satisfies { records: TableRecord[]; issues: DomainIssue[] };
}

function DnsHostLink(props: { host: NonNullable<OnboardingDomain["dnsHost"]> }) {
  return (
    <TooltipTrigger delay={300}>
      <TextLink href={props.host.help} target="_blank" rel="noreferrer">
        {props.host.name}
      </TextLink>
      <Tooltip placement="bottom">{props.host.steps}</Tooltip>
    </TooltipTrigger>
  );
}

const PROVIDER_LOGOS: Record<string, typeof Cloudflare> = { Cloudflare };

function ProviderLogo(props: { name: string }) {
  const Logo = PROVIDER_LOGOS[props.name];
  return Logo ? <Logo width={15} height={15} aria-hidden /> : null;
}

function diagnosticText({ message, found }: Diagnostic) {
  return found.length > 0 ? `${message} Found: ${found.join(", ")}` : message;
}

function useDomainWatch(domainId: string, pending: boolean) {
  useEffect(() => {
    if (!pending) return;
    const watch = (reset: boolean) => void watchDomain(domainId, reset).catch(() => {});
    watch(false);
    const renew = setInterval(() => watch(false), 60_000);
    const onFocus = () => {
      if (document.visibilityState === "visible") watch(true);
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(renew);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [domainId, pending]);
}

function MailboxesForm(props: {
  domain: OnboardingDomain;
  ownHost: boolean;
  created: { address: string }[];
  onSkip: () => void;
  onDone: () => void;
}) {
  const createMailboxes = useCreateMailboxes();
  const suffix = `@${props.domain.domain}`;
  const [saved] = useState(() =>
    props.created.find((m) => m.address.endsWith(suffix))?.address.slice(0, -suffix.length),
  );
  const [name, setName] = useState(saved ?? "");
  const [password, setPassword] = useState("");
  const [imap, setImap] = useState("");
  const [smtp, setSmtp] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const ask = props.ownHost && !saved;

  return (
    <PageFrame
      title={ask ? "Connect your mailbox" : "Create your mailbox"}
      description={
        ask
          ? `${props.domain.domain} stays on its mail host. Wok signs in to it like a mail app.`
          : `The shared address your team answers from, like support@${props.domain.domain}.`
      }
      submit="Continue"
      isPending={createMailboxes.isPending}
      problem={problem}
      onSkip={props.onSkip}
      onSubmit={() => {
        setProblem(null);
        if (saved) return props.onDone();
        if (!name.trim()) return notify("Enter the mailbox's name.");
        if (ask && !password) return notify(`Enter the password for ${name.trim()}${suffix}.`);
        if (ask && !imap.trim()) return notify("Enter the IMAP server.");
        if (ask && !smtp.trim()) return notify("Enter the SMTP server.");
        const servers = ask ? { imap: server(imap, 993), smtp: server(smtp, 465) } : null;
        if (servers && (!servers.imap || !servers.smtp)) {
          return notify("Enter each server as host or host:port.");
        }
        createMailboxes.mutate(
          {
            domainId: props.domain.id,
            mailboxes: [{ localPart: name.trim(), password }],
            ...(servers?.imap && servers.smtp
              ? { servers: { imap: servers.imap, smtp: servers.smtp } }
              : {}),
          },
          { onSuccess: props.onDone, onError: (error) => setProblem(error.message) },
        );
      }}
    >
      <SettingsGroup>
        <SettingsRow
          icon={IconMail}
          label="Address"
          htmlFor="onboarding-mailbox-name"
          control={
            <span className="w-64 max-w-full">
              <InputGroup className="[--input-gutter-end:--spacing(4)]">
                <Input
                  id="onboarding-mailbox-name"
                  placeholder="support"
                  value={name}
                  readOnly={!!saved}
                  autoFocus
                  onChange={(event) => setName(event.target.value)}
                />
                <span data-slot="text" className="text-sm text-muted-foreground">
                  {suffix}
                </span>
              </InputGroup>
            </span>
          }
        />
        {ask && (
          <>
            <SettingsInputRow
              id="onboarding-mailbox-password"
              label="Password"
              type="password"
              placeholder="App password"
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <SettingsInputRow
              id="onboarding-mailbox-imap"
              label="IMAP server"
              placeholder={`imap.${props.domain.domain}:993`}
              value={imap}
              onChange={(event) => setImap(event.target.value)}
            />
            <SettingsInputRow
              id="onboarding-mailbox-smtp"
              label="SMTP server"
              placeholder={`smtp.${props.domain.domain}:465`}
              value={smtp}
              onChange={(event) => setSmtp(event.target.value)}
            />
          </>
        )}
      </SettingsGroup>
    </PageFrame>
  );
}

function InviteForm(props: {
  finishing: boolean;
  finishProblem: string | null;
  onDone: () => void;
}) {
  const invite = useInviteWithInbox();
  const setup = useOnboarding().data;
  const hosted = setup?.domains.find(
    (d) => d.provider === "purelymail" && d.status === "verified" && d.added,
  );
  const sharedInboxIds = hosted
    ? []
    : (setup?.mailboxes ?? []).filter((m) => m.kind === "shared").map((m) => m.id);
  const [emails, setEmails] = useState(["", ""]);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const typed = emails.some((e) => e.trim());

  async function submit() {
    setProblem(null);
    const wrong = emails
      .map((e) => e.trim())
      .find((e) => e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
    if (wrong) return notify(`${wrong} isn't an email address.`);
    setSending(true);
    try {
      for (const email of emails.map((e) => e.trim()).filter(Boolean)) {
        const localPart = email.split("@")[0] ?? "";
        await invite.mutateAsync({
          email,
          ...(hosted && localPart ? { inbox: { domainId: hosted.id, localPart } } : {}),
          sharedInboxIds,
        });
        setEmails((list) => {
          const rest = list.filter((e) => e.trim() !== email);
          return rest.length > 0 ? rest : [""];
        });
      }
      props.onDone();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <PageFrame
      title="Invite your team"
      description="Add teammates by email. They'll get an invite to join."
      submit={typed ? "Send invites" : "Finish"}
      skipLabel="Skip"
      isPending={sending || props.finishing}
      problem={problem ?? props.finishProblem}
      onSkip={typed ? props.onDone : undefined}
      onSubmit={() => void submit()}
    >
      <SettingsSections>
        <SettingsSection title="Teammates">
          <SettingsGroup>
            {emails.map((value, i) => (
              <SettingsInputRow
                key={i}
                id={`onboarding-invite-${i}`}
                icon={i === 0 ? IconUsers : undefined}
                label={`Email ${i + 1}`}
                placeholder="teammate@acme.com"
                value={value}
                autoFocus={emails.length <= 2 ? i === 0 : i === emails.length - 1}
                onChange={(event) =>
                  setEmails(emails.map((old, j) => (j === i ? event.target.value : old)))
                }
              />
            ))}
            <SettingsAddRow label="Add another" onPress={() => setEmails([...emails, ""])} />
          </SettingsGroup>
        </SettingsSection>
      </SettingsSections>
    </PageFrame>
  );
}
