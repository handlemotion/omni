import { createContext, useContext, useEffect, type ReactNode } from "react";
import { cn } from "cn";
import { IconArrowLeft, IconArrowRight, IconCheck } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { appToast } from "@/components/ui/toast";
import type { OnboardingPage } from "@/lib/onboarding";

interface BackAction {
  label: string;
  onPress: () => void;
}

const BackContext = createContext<BackAction | undefined>(undefined);

export function OnboardingShell(props: {
  pages: readonly OnboardingPage[];
  current: OnboardingPage;
  back?: BackAction;
  children: ReactNode;
}) {
  const wide = props.current === "Workspace" || props.current === "Plan";
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-clip bg-background [--sk-card-bg:var(--background)]">
      <BackContext.Provider value={props.back}>
        <main
          key={props.current}
          className={cn(
            "mx-auto flex w-full flex-1 flex-col justify-center px-4 pt-12 pb-24 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300 md:px-6",
            wide ? "max-w-220" : "max-w-136",
          )}
        >
          {props.children}
        </main>
      </BackContext.Provider>
    </div>
  );
}

/**
 * One onboarding step: left-aligned heading, body, and bottom action bar with Back on the left
 * and optional Skip + primary Continue on the right.
 */
export function PageFrame(props: {
  title: string;
  description?: ReactNode;
  submit: string;
  skipLabel?: string;
  isPending?: boolean;
  problem?: string | null;
  onBack?: () => void;
  onSkip?: () => void;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const shellBack = useContext(BackContext);
  const back = props.onBack ? { label: "Back", onPress: props.onBack } : shellBack;
  useEffect(() => {
    if (props.problem) appToast.error(props.problem, { id: props.problem });
  }, [props.problem]);

  return (
    <form
      className="flex flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.isPending) props.onSubmit();
      }}
    >
      <div className="flex flex-col gap-6">
        <header className="text-start">
          <Heading>{props.title}</Heading>
        </header>
        {props.children}
      </div>
      <footer className="mt-6 flex items-center justify-between gap-3">
        <div>
          {back && (
            <Button intent="outline" onPress={back.onPress}>
              <IconArrowLeft aria-hidden />
              {back.label}
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {props.onSkip && (
            <Button intent="outline" isDisabled={props.isPending} onPress={props.onSkip}>
              {props.skipLabel ?? "Skip"}
            </Button>
          )}
          <Button type="submit" isPending={props.isPending}>
            {props.submit}
            <IconArrowRight aria-hidden />
          </Button>
        </div>
      </footer>
    </form>
  );
}

export function SelectionDot({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border transition-colors",
        selected
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-transparent",
      )}
    >
      {selected && <IconCheck className="size-2.5" />}
    </span>
  );
}
