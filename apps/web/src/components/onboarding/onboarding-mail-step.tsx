import type { Onboarding as OnboardingStatus, OnboardingDomain } from "@omni/client";
import { Google, MicrosoftOutlook } from "@ridemountainpig/svgl-react";
import { cn } from "cn";
import { useState, type ReactNode } from "react";
import { IconGlobe, IconMail, IconPlus } from "@/components/icons/central";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  SettingsGroup,
  SettingsSection,
  SettingsSections,
} from "@/components/settings/kit/settings-layout";
import { SettingsRow } from "@/components/settings/kit/settings-row";
import { useConnectGoogle } from "@/hooks/use-google-connection";
import { useConnectMicrosoft } from "@/hooks/use-microsoft-connection";
import { PageFrame, SelectionDot } from "./onboarding-chrome";
import { DomainSetupScreen } from "./onboarding-domain-step";

type MailMode = "account" | "domain";
type SubStep = "choose" | "account" | "domain";

/**
 * Mail setup step: first shows the two router cards ("Connect an account" vs "Connect a company
 * domain"), then drills into the chosen screen so each screen stays focused and clear.
 */
export function MailSetupStep(props: {
  domain: OnboardingDomain | undefined;
  mailboxes: OnboardingStatus["mailboxes"];
  googleAvailable: boolean;
  microsoftAvailable: boolean;
  onDomain: (domainId: string) => void;
  onDomainClaimed: (domainId: string, hasMailboxes: boolean) => void;
  onSkip: () => void;
  onContinue: () => void;
}) {
  const canConnectAccount = props.googleAvailable || props.microsoftAvailable;
  const [selectedMode, setSelectedMode] = useState<MailMode>(() =>
    props.domain ? "domain" : "account",
  );
  const [subStep, setSubStep] = useState<SubStep>(() => {
    if (props.domain) return "domain";
    if (props.mailboxes.length > 0) return "account";
    return "choose";
  });

  if (subStep === "choose" && canConnectAccount) {
    return (
      <PageFrame
        title="How do you want to set up mail?"
        description="Connect an existing inbox or bring your company's domain."
        submit="Continue"
        skipLabel="Skip"
        onSkip={props.onSkip}
        onSubmit={() => setSubStep(selectedMode)}
      >
        <MailModeCards mode={selectedMode} onChange={setSelectedMode} />
      </PageFrame>
    );
  }

  if (subStep === "account") {
    return (
      <AccountConnectScreen
        mailboxes={props.mailboxes}
        googleAvailable={props.googleAvailable}
        microsoftAvailable={props.microsoftAvailable}
        onBack={() => setSubStep("choose")}
        onSkip={props.onSkip}
        onContinue={props.onContinue}
      />
    );
  }

  return (
    <DomainSetupScreen
      domain={props.domain}
      googleAvailable={props.googleAvailable}
      microsoftAvailable={props.microsoftAvailable}
      onBack={canConnectAccount ? () => setSubStep("choose") : undefined}
      onDomain={props.onDomain}
      onDomainClaimed={props.onDomainClaimed}
      onSkip={props.onSkip}
      onContinue={props.onContinue}
    />
  );
}

function AccountConnectScreen(props: {
  mailboxes: OnboardingStatus["mailboxes"];
  googleAvailable: boolean;
  microsoftAvailable: boolean;
  onBack: () => void;
  onSkip: () => void;
  onContinue: () => void;
}) {
  const connectGoogle = useConnectGoogle("onboarding");
  const connectMicrosoft = useConnectMicrosoft("onboarding");
  const hasConnected = props.mailboxes.length > 0;

  return (
    <PageFrame
      title="Connect an account"
      description="Sign in with your mail provider. You can connect more accounts any time in Settings."
      submit={hasConnected ? "Continue" : "Skip"}
      onBack={props.onBack}
      onSkip={hasConnected ? props.onSkip : undefined}
      onSubmit={props.onContinue}
    >
      <SettingsSections>
        <SettingsSection title="Providers">
          <SettingsGroup>
            {props.googleAvailable && (
              <SettingsRow
                avatar={
                  <span className="sk-icon-badge">
                    <Google aria-hidden className="size-4" />
                  </span>
                }
                label="Google"
                description="Gmail and Google Workspace"
                control={
                  <Button
                    intent="outline"
                    size="sm"
                    isPending={connectGoogle.isPending}
                    onPress={() => connectGoogle.mutate()}
                  >
                    Connect
                  </Button>
                }
              />
            )}
            {props.microsoftAvailable && (
              <SettingsRow
                avatar={
                  <span className="sk-icon-badge">
                    <MicrosoftOutlook aria-hidden className="size-4" />
                  </span>
                }
                label="Microsoft"
                description="Outlook and Microsoft 365"
                control={
                  <Button
                    intent="outline"
                    size="sm"
                    isPending={connectMicrosoft.isPending}
                    onPress={() => connectMicrosoft.mutate()}
                  >
                    Connect
                  </Button>
                }
              />
            )}
          </SettingsGroup>
        </SettingsSection>

        {hasConnected && <ConnectedMailboxesSection mailboxes={props.mailboxes} />}
      </SettingsSections>
    </PageFrame>
  );
}

function MailModeCards(props: { mode: MailMode; onChange: (mode: MailMode) => void }) {
  return (
    <div
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      role="radiogroup"
      aria-label="Mail setup mode"
    >
      <RouterCard
        selected={props.mode === "account"}
        title="Connect an account"
        description="Link Gmail or Outlook accounts right away."
        onSelect={() => props.onChange("account")}
        preview={
          <div className="flex items-center gap-3">
            <span className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background">
              <Google aria-hidden className="size-4" />
            </span>
            <span className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background">
              <MicrosoftOutlook aria-hidden className="size-4" />
            </span>
            <span className="inline-flex size-9 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground">
              <IconPlus aria-hidden className="size-4" />
            </span>
          </div>
        }
      />
      <RouterCard
        selected={props.mode === "domain"}
        title="Connect a company domain"
        description="Use your own domain with Google, Microsoft, or Wok."
        onSelect={() => props.onChange("domain")}
        preview={
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground">
            <IconGlobe aria-hidden className="size-4 text-muted-foreground" />
            <span>acme.com</span>
          </div>
        }
      />
    </div>
  );
}

function ConnectedMailboxesSection(props: { mailboxes: OnboardingStatus["mailboxes"] }) {
  return (
    <SettingsSection title="Connected">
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
      </SettingsGroup>
    </SettingsSection>
  );
}

function RouterCard(props: {
  selected: boolean;
  title: string;
  description: string;
  preview: ReactNode;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={props.selected}
      onClick={props.onSelect}
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-background text-start transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
        props.selected ? "border-foreground/45" : "border-border hover:border-foreground/25",
      )}
    >
      <div className="flex h-24 w-full items-center justify-center border-b border-border px-4">
        {props.preview}
      </div>
      <div className="flex flex-col gap-1 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-foreground">{props.title}</span>
          <SelectionDot selected={props.selected} />
        </div>
        <span className="text-xs/4 text-muted-foreground">{props.description}</span>
      </div>
    </button>
  );
}
