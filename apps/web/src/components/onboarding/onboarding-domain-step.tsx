import type { OnboardingDomain } from "@omni/client";
import { Google, MicrosoftOutlook } from "@ridemountainpig/svgl-react";
import { cn } from "cn";
import { useState } from "react";
import { IconMail, IconShield } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TextField } from "@/components/ui/text-field";
import { appToast } from "@/components/ui/toast";
import {
  SettingsGroup,
  SettingsSection,
  SettingsSections,
} from "@/components/settings/kit/settings-layout";
import {
  SettingsRow,
  settingsRowClassName,
  settingsRowDescriptionClassName,
  settingsRowInteractiveClassName,
  settingsRowLabelClassName,
} from "@/components/settings/kit/settings-row";
import {
  useAddDomain,
  useClaimExistingDomain,
  useRemoveDomain,
  useRequestDomainTransfer,
} from "@/hooks/use-onboarding";
import { domainConflictOf, type DomainConflict } from "@/lib/onboarding";
import { PageFrame, SelectionDot } from "./onboarding-chrome";

type Host = "google" | "microsoft" | "omni";

const hostForDomain = (domain: OnboardingDomain) =>
  (domain.provider === "gmail"
    ? "google"
    : domain.provider === "microsoft"
      ? "microsoft"
      : "omni") satisfies Host;

const plainDomain = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "");

function defaultHost(
  current: OnboardingDomain | undefined,
  googleAvailable: boolean,
  microsoftAvailable: boolean,
) {
  if (current) return hostForDomain(current);
  if (googleAvailable) return "google" satisfies Host;
  if (microsoftAvailable) return "microsoft" satisfies Host;
  return "omni" satisfies Host;
}

export function DomainSetupScreen(props: {
  domain: OnboardingDomain | undefined;
  googleAvailable: boolean;
  microsoftAvailable: boolean;
  onBack?: () => void;
  onDomain: (domainId: string) => void;
  onDomainClaimed: (domainId: string, hasMailboxes: boolean) => void;
  onSkip: () => void;
  onContinue: () => void;
}) {
  const addDomain = useAddDomain();
  const removeDomain = useRemoveDomain();
  const claimExisting = useClaimExistingDomain();
  const requestTransfer = useRequestDomainTransfer();

  const current = props.domain;
  const [text, setText] = useState(current?.domain ?? "");
  const [chosen, setHost] = useState<Host>();
  const [conflict, setConflict] = useState<DomainConflict | null>(null);
  const [requested, setRequested] = useState(false);

  const host = chosen ?? defaultHost(current, props.googleAvailable, props.microsoftAvailable);
  const pending = addDomain.isPending || removeDomain.isPending || claimExisting.isPending;

  const submitDomain = async () => {
    setConflict(null);
    setRequested(false);
    const name = plainDomain(text);
    if (!name) return void appToast.error("Enter your domain, like acme.com.");
    if (current && name === current.domain) {
      if (host === hostForDomain(current)) return props.onDomain(current.id);
      if (current.status === "verified") {
        appToast.error(
          `${name} is already set up. Remove it in Settings to change where its mail is.`,
        );
        return;
      }
    }
    try {
      if (current && current.status !== "verified") await removeDomain.mutateAsync(current.id);
      const input =
        host === "google"
          ? { domain: name, host: "gmail" as const }
          : host === "microsoft"
            ? { domain: name, host: "microsoft" as const }
            : name;
      const added = await addDomain.mutateAsync(input);
      props.onDomain(added.id);
    } catch (error) {
      const domainConflict = domainConflictOf(error);
      if (domainConflict) return setConflict(domainConflict);
      appToast.error((error as Error).message || "The domain could not be added.");
    }
  };

  const moveExisting = () => {
    if (!conflict) return;
    claimExisting.mutate(conflict.domain, {
      onSuccess: (result) => {
        setConflict(null);
        appToast.success(
          result.movedMailboxes > 0
            ? `${conflict.domain} moved with ${result.movedMailboxes} ${result.movedMailboxes === 1 ? "inbox" : "inboxes"}.`
            : `${conflict.domain} moved to this workspace.`,
        );
        if (result.domain) props.onDomainClaimed(result.domain.id, result.movedMailboxes > 0);
        else props.onContinue();
      },
      onError: (error) => appToast.error(error.message || "The domain could not be moved."),
    });
  };

  const sendTransferEmail = () => {
    if (!conflict) return;
    requestTransfer.mutate(conflict.domain, {
      onSuccess: () => {
        setRequested(true);
        appToast.success("Confirmation email sent to the workspace's owners.");
      },
      onError: (error) => appToast.error(error.message || "Could not send the confirmation email."),
    });
  };

  const hostItems = [
    ...(props.googleAvailable
      ? [
          {
            id: "google" as const,
            label: "Google Workspace",
            description: "Keep mail on Google and connect your team's accounts.",
            icon: "google" as const,
          },
        ]
      : []),
    ...(props.microsoftAvailable
      ? [
          {
            id: "microsoft" as const,
            label: "Microsoft 365",
            description: "Keep mail on Microsoft and connect your team's accounts.",
            icon: "microsoft" as const,
          },
        ]
      : []),
    {
      id: "omni" as const,
      label: "Host with Wok",
      description: "Receive and send your domain's email directly through Wok.",
      icon: "omni" as const,
    },
  ];

  return (
    <PageFrame
      title="Connect a company domain"
      description="Enter your domain and tell us where its email is hosted."
      submit="Continue"
      isPending={pending}
      onBack={props.onBack}
      onSkip={props.onSkip}
      onSubmit={() => void submitDomain()}
    >
      <SettingsSections>
        <TextField
          value={text}
          autoFocus
          onChange={(value) => {
            setText(value);
            if (conflict) {
              setConflict(null);
              setRequested(false);
            }
          }}
        >
          <Label>Domain</Label>
          <Input id="onboarding-domain" placeholder="acme.com" />
        </TextField>

        {hostItems.length > 1 && (
          <SettingsSection title="Where is this domain's email hosted?">
            <SettingsGroup>
              <div
                role="radiogroup"
                aria-label="Where is this domain's email hosted?"
                className="divide-y divide-border"
              >
                {hostItems.map((item) => {
                  const selected = host === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={cn(
                        settingsRowClassName,
                        "sk-row--rich pe-3.5",
                        settingsRowInteractiveClassName,
                        selected && "bg-hover",
                      )}
                      onClick={() => setHost(item.id)}
                    >
                      <div className="sk-row-lead">
                        <span className="sk-icon-badge">
                          {item.icon === "google" ? (
                            <Google aria-hidden className="size-4" />
                          ) : item.icon === "microsoft" ? (
                            <MicrosoftOutlook aria-hidden className="size-4" />
                          ) : (
                            <IconMail aria-hidden className="size-4" />
                          )}
                        </span>
                        <div className="sk-row-copy">
                          <span className={settingsRowLabelClassName}>{item.label}</span>
                          <p className={settingsRowDescriptionClassName}>{item.description}</p>
                        </div>
                      </div>
                      <div className="sk-row-trailing">
                        <SelectionDot selected={selected} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </SettingsGroup>
          </SettingsSection>
        )}

        {conflict && (
          <DomainConflictCard
            conflict={conflict}
            requested={requested}
            moving={claimExisting.isPending}
            requesting={requestTransfer.isPending}
            onMoveExisting={moveExisting}
            onSendTransferEmail={sendTransferEmail}
          />
        )}
      </SettingsSections>
    </PageFrame>
  );
}

function DomainConflictCard(props: {
  conflict: DomainConflict;
  requested: boolean;
  moving: boolean;
  requesting: boolean;
  onMoveExisting: () => void;
  onSendTransferEmail: () => void;
}) {
  const { conflict } = props;
  const label =
    conflict.canTransfer && conflict.sourceOrgName
      ? `${conflict.domain} is in ${conflict.sourceOrgName}`
      : `${conflict.domain} is used by another workspace`;
  const description = conflict.canTransfer
    ? "Move it and its inboxes to this workspace, or ask its owners to release it."
    : props.requested
      ? "Confirmation email sent to the workspace's owners."
      : "Send a confirmation email to the workspace's owners to move or release it.";

  return (
    <SettingsGroup>
      <SettingsRow
        icon={IconShield}
        label={label}
        description={description}
        control={
          <div className="flex items-center gap-2">
            {conflict.canTransfer && (
              <Button size="sm" isPending={props.moving} onPress={props.onMoveExisting}>
                Move here
              </Button>
            )}
            <Button
              intent="outline"
              size="sm"
              isDisabled={props.requested}
              isPending={props.requesting}
              onPress={props.onSendTransferEmail}
            >
              {props.requested ? "Email sent" : "Email owners"}
            </Button>
          </div>
        }
      />
    </SettingsGroup>
  );
}
