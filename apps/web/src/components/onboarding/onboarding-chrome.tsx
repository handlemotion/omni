import { createContext, useContext, useEffect, type ReactNode } from "react";
import { cn } from "cn";
import { IconArrowLeft, IconArrowRight, IconCheck } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { Text } from "@/components/ui/text";
import { appToast } from "@/components/ui/toast";
import type { OnboardingPage } from "@/lib/onboarding";

interface BackAction {
  label: string;
  onPress: () => void;
}

interface ShellState {
  back?: BackAction;
  step: number;
  total: number;
}

const ShellContext = createContext<ShellState>({ step: 1, total: 1 });

export function OnboardingShell(props: {
  pages: readonly OnboardingPage[];
  current: OnboardingPage;
  back?: BackAction;
  children: ReactNode;
}) {
  const index = Math.max(0, props.pages.indexOf(props.current));
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-clip bg-background [--sk-card-bg:var(--background)]">
      <ShellContext.Provider
        value={{ back: props.back, step: index + 1, total: props.pages.length }}
      >
        <main
          key={props.current}
          className="mx-auto mb-8 flex w-full max-w-172 flex-1 flex-col justify-center px-4 py-12 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300 md:px-8"
        >
          {props.children}
        </main>
      </ShellContext.Provider>
    </div>
  );
}

/**
 * One onboarding step: left-aligned header with a quiet N/N step counter, SettingsKit body,
 * and a bottom action bar with Back on the left and optional Skip + primary Continue on the right.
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
  const { back: shellBack, step, total } = useContext(ShellContext);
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
        <header className="flex flex-col items-start gap-1.5 text-start">
          <div className="flex w-full items-baseline justify-between gap-4">
            <Heading>{props.title}</Heading>
            <span className="shrink-0 text-xs text-subtle-foreground tabular-nums">
              {step}/{total}
            </span>
          </div>
          {props.description && <Text className="max-w-128 text-pretty">{props.description}</Text>}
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
