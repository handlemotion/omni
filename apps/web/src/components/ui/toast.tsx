import { cn } from "cn";
import type { CSSProperties, ReactNode } from "react";
import { Toaster as Sonner, toast, type ToasterProps } from "sonner";
import { IconCircleCheck, IconCircleX, IconTriangleAlert } from "@/components/icons/central";

const MAX_TOAST_LENGTH = 160;
const NOTICE_DURATION_MS = 3_500;
const ERROR_DURATION_MS = 5_000;

type ToastId = string | number;

type ToastTone = "success" | "error" | "warning" | "info";

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastTarget {
  id?: string;
}

interface NoticeOptions extends ToastTarget {
  /** A second, quieter line under the message. */
  description?: string;
  /** One inline action, e.g. Undo. Clicking it dismisses the toast. */
  action?: ToastAction;
  /** Milliseconds before the toast leaves. Defaults by tone. */
  duration?: number;
}

interface PromptOptions extends ToastTarget {
  tone?: ToastTone;
  description?: string;
  /** The committing action, e.g. Save. */
  primary: ToastAction;
  /** The backing-out action, e.g. Revert. */
  secondary?: ToastAction;
}

/**
 * Setup's toast: Sonner's own toast, painted brand blue by `.setup-toaster` in
 * styles.css, instead of `ToastCard`. The same message twice replaces itself.
 */
export function setupToast(message: string, description?: string) {
  toast.error(message, { id: message, duration: ERROR_DURATION_MS, description });
}

export function Toaster({
  style,
  toastOptions,
  setup = false,
  ...props
}: ToasterProps & {
  /** Setup's toaster: brand-blue toasts with a close (see `setupToast`). */
  setup?: boolean;
}) {
  return (
    <Sonner
      className={cn("toaster group font-sans", setup && "setup-toaster")}
      closeButton={setup}
      {...(setup && { icons: { error: <IconCircleX className="size-4" /> } })}
      duration={NOTICE_DURATION_MS}
      gap={8}
      offset={24}
      position="bottom-right"
      theme="system"
      style={{ "--width": "min(420px, calc(100vw - 32px))", ...style } as CSSProperties}
      toastOptions={{
        ...toastOptions,
        style: { width: "100%", ...toastOptions?.style },
        classNames: {
          ...toastOptions?.classNames,
          toast: cn("!w-(--width) !max-w-[calc(100vw-2rem)]", toastOptions?.classNames?.toast),
          content: cn("h-full", toastOptions?.classNames?.content),
          title: cn("h-full", toastOptions?.classNames?.title),
        },
      }}
      {...props}
    />
  );
}

function IconBadge({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none inline-flex size-[34px] shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-toast-badge select-none [&_svg]:block [&_svg]:size-4"
    >
      {children}
    </span>
  );
}

const TONE_BADGES: Partial<Record<ToastTone, ReactNode>> = {
  success: (
    <IconBadge>
      <IconCircleCheck aria-hidden className="text-success" />
    </IconBadge>
  ),
  error: (
    <IconBadge>
      <IconTriangleAlert aria-hidden className="text-danger" />
    </IconBadge>
  ),
  warning: (
    <IconBadge>
      <IconTriangleAlert aria-hidden className="text-warning-subtle-foreground" />
    </IconBadge>
  ),
};

function shorten(message: string) {
  const text = message.trim();
  return text.length <= MAX_TOAST_LENGTH ? text : `${text.slice(0, MAX_TOAST_LENGTH - 1)}…`;
}

function ToastButton(props: {
  action: ToastAction;
  emphasis: "ink" | "default";
  onDone?: () => void;
}) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-[30px] shrink-0 cursor-pointer items-center justify-center rounded-full px-3 text-[13px] leading-none font-normal whitespace-nowrap select-none",
        "outline-none focus-visible:inset-ring focus-visible:inset-ring-ring",
        "transition-[background-color,color,transform,opacity] duration-150 ease-out active:scale-[0.98]",
        "disabled:cursor-not-allowed disabled:opacity-45",
        props.emphasis === "ink"
          ? "bg-toast-ink text-toast-ink-foreground hover:bg-toast-ink-hover active:opacity-90"
          : "bg-toast-action text-foreground hover:bg-toast-action-hover active:bg-toast-action-active",
      )}
      onClick={() => {
        props.action.onClick();
        props.onDone?.();
      }}
    >
      {props.action.label}
    </button>
  );
}

interface ToastCardProps {
  tone: ToastTone;
  message: string;
  description?: string | undefined;
  children?: ReactNode;
}

/**
 * The toast card (copied from eevee): elevated card with hairline edge and soft drop, an icon
 * badge for success/error/warning (none for neutral info), and pill actions on the right.
 */
export function ToastCard({ tone, message, description, children }: ToastCardProps) {
  const isError = tone === "error";
  const badge = TONE_BADGES[tone];
  return (
    <div
      data-slot="toast"
      data-tone={tone}
      role={isError ? "alert" : "status"}
      className="relative flex min-h-[56px] w-full items-center justify-between gap-3 overflow-hidden rounded-[16px] border-[0.75px] border-toast-border bg-toast px-3 py-2.5 text-foreground [box-shadow:var(--toast-shadow)] select-none"
    >
      <div
        className={cn(
          "flex w-full min-w-0 flex-1 items-center justify-between gap-3 transition-opacity duration-200",
          "[[data-expanded=false][data-front=false]_&]:opacity-0",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {badge}
          <div className="flex min-w-0 flex-col gap-0.5">
            <p
              data-slot="toast-message"
              className="line-clamp-3 text-[13.5px] leading-[1.3] font-medium break-words text-foreground"
            >
              {message}
            </p>
            {description && (
              <p
                data-slot="toast-description"
                className={cn(
                  "text-[12px] leading-[1.35] font-normal break-words text-muted-foreground",
                  isError ? "line-clamp-6" : "line-clamp-2",
                )}
              >
                {description}
              </p>
            )}
          </div>
        </div>
        {children && <div className="flex shrink-0 items-center gap-1.5">{children}</div>}
      </div>
    </div>
  );
}

function notice(tone: ToastTone, message: string, options: NoticeOptions = {}) {
  const duration = options.duration ?? (tone === "error" ? ERROR_DURATION_MS : NOTICE_DURATION_MS);
  return toast.custom(
    (id) => (
      <ToastCard
        tone={tone}
        message={shorten(message)}
        description={options.description ? shorten(options.description) : undefined}
      >
        {options.action && (
          <ToastButton
            action={options.action}
            emphasis={tone === "error" ? "ink" : "default"}
            onDone={() => toast.dismiss(id)}
          />
        )}
      </ToastCard>
    ),
    { id: options.id, duration },
  ) satisfies ToastId;
}

/**
 * Product toasts. Every toast is a card in the page's theme:
 * - notices (`success`, `error`, `warning`, `message`) leave on their own;
 * - `prompt` stays until the caller dismisses it, with a primary and an optional secondary action.
 */
export const appToast = {
  success: (message: string, options?: NoticeOptions) => notice("success", message, options),
  error: (message: string, options?: NoticeOptions) => notice("error", message, options),
  warning: (message: string, options?: NoticeOptions) => notice("warning", message, options),
  message: (message: string, options?: NoticeOptions) => notice("info", message, options),

  /**
   * A persistent bar that asks for a decision, e.g. "2 unsaved changes · Revert · Save". Its
   * actions do not dismiss it: the caller calls `appToast.dismiss(id)` once the decision lands.
   */
  prompt(message: string, options: PromptOptions) {
    return toast.custom(
      () => (
        <ToastCard
          tone={options.tone ?? "info"}
          message={shorten(message)}
          description={options.description ? shorten(options.description) : undefined}
        >
          {options.secondary && <ToastButton action={options.secondary} emphasis="default" />}
          <ToastButton action={options.primary} emphasis="ink" />
        </ToastCard>
      ),
      { id: options.id, duration: Number.POSITIVE_INFINITY, dismissible: false },
    ) satisfies ToastId;
  },

  dismiss: (id?: ToastId) => void toast.dismiss(id),
};

export type { NoticeOptions, PromptOptions, ToastAction, ToastId, ToastTone };
