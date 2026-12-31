import { Google, Microsoft } from "@ridemountainpig/svgl-react";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconOmniMark } from "@/components/icons";
import { IconChevronLeft, IconKey, IconMail } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Link } from "@/components/ui/link";
import {
  useSendEmailOtp,
  useSignInGoogle,
  useSignInMethods,
  useSignInPasskey,
  useVerifyEmailOtp,
} from "@/hooks/use-session.ts";
import { isServerPath, safeRedirect } from "@/lib/session.ts";

const RESEND_AFTER_S = 30;
const RESEND_AFTER_MS = RESEND_AFTER_S * 1000;
const FIELD =
  "border border-border bg-background text-foreground outline-hidden focus:border-ring disabled:opacity-50";
const LEGAL_LINK = "text-foreground underline decoration-border underline-offset-2";

type Step = { kind: "choose" } | { kind: "email" } | { kind: "code"; email: string };

/**
 * Sign-in to Wok, modelled on Dorks' single-column auth page: the mark, title, a stack of
 * outline buttons (Google, Microsoft, Passkey, email), and separate email & 6-digit code steps.
 * `callback`: a native app opened this page for its sign-in (`/login?callback=`).
 */
export function SignIn({ redirect, callback }: { redirect?: string; callback?: string }) {
  const router = useRouter();
  const sendOtp = useSendEmailOtp();
  const verifyOtp = useVerifyEmailOtp();
  const passkey = useSignInPasskey();
  const methods = useSignInMethods();
  const google = useSignInGoogle();
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const lastSend = useRef<{ email: string; at: number } | null>(null);

  const finishSignIn = () => {
    const to = safeRedirect(redirect);
    if (isServerPath(to)) window.location.assign(to);
    else router.history.push(to);
  };

  if (step.kind === "email") {
    return (
      <EmailStep
        email={email}
        isPending={sendOtp.isPending}
        error={sendOtp.error?.message}
        onChange={setEmail}
        onBack={() => setStep({ kind: "choose" })}
        onSubmit={() => {
          const target = email.trim();
          if (!/^\S+@\S+\.\S+$/.test(target) || sendOtp.isPending) return;
          const last = lastSend.current;
          if (last?.email === target && Date.now() - last.at < RESEND_AFTER_MS) {
            setOtp("");
            setStep({ kind: "code", email: target });
            return;
          }
          lastSend.current = { email: target, at: Date.now() };
          sendOtp.mutate(
            { email: target },
            {
              onSuccess: () => {
                setOtp("");
                setStep({ kind: "code", email: target });
              },
              onError: () => {
                lastSend.current = null;
              },
            },
          );
        }}
      />
    );
  }

  if (step.kind === "code") {
    return (
      <CodeStep
        email={step.email}
        code={otp}
        isVerifying={verifyOtp.isPending}
        isResending={sendOtp.isPending}
        error={sendOtp.error?.message ?? verifyOtp.error?.message}
        onChange={(digits) => {
          setOtp(digits);
          if (digits.length === 6 && !verifyOtp.isPending) {
            verifyOtp.mutate({ email: step.email, otp: digits }, { onSuccess: finishSignIn });
          }
        }}
        onSubmit={() => {
          if (otp.length === 6 && !verifyOtp.isPending) {
            verifyOtp.mutate({ email: step.email, otp }, { onSuccess: finishSignIn });
          }
        }}
        onResend={() => {
          lastSend.current = { email: step.email, at: Date.now() };
          sendOtp.mutate({ email: step.email }, { onSuccess: () => setOtp("") });
        }}
        onBack={() => {
          setOtp("");
          setStep({ kind: "email" });
        }}
      />
    );
  }

  return (
    <Layout
      title="Sign in to Wok"
      footer={
        <>
          By continuing, you agree to our
          <br />
          <Link className={LEGAL_LINK}>Terms of Service</Link> and{" "}
          <Link className={LEGAL_LINK}>Privacy Policy</Link>.
        </>
      }
    >
      <Button
        intent="outline"
        size="lg"
        className="relative h-11 rounded-full shadow-none"
        isDisabled={!methods.data?.google}
        isPending={google.isPending}
        onPress={() => google.mutate({ redirect, callback })}
      >
        <Lead>
          <Google aria-hidden className="size-4" />
        </Lead>
        Continue with Google
      </Button>
      <Button
        intent="outline"
        size="lg"
        className="relative h-11 rounded-full shadow-none"
        isDisabled
      >
        <Lead>
          <Microsoft aria-hidden className="size-4" />
        </Lead>
        Continue with Microsoft
      </Button>
      {!callback && (
        <Button
          intent="outline"
          size="lg"
          className="relative h-11 rounded-full shadow-none"
          isPending={passkey.isPending}
          onPress={() => passkey.mutate(undefined, { onSuccess: finishSignIn })}
        >
          <Lead>
            <IconKey className="size-4" />
          </Lead>
          Continue with a Passkey
        </Button>
      )}
      <Button
        intent="outline"
        size="lg"
        className="relative h-11 rounded-full shadow-none"
        onPress={() => setStep({ kind: "email" })}
      >
        <Lead>
          <IconMail className="size-4" />
        </Lead>
        Continue with email
      </Button>
    </Layout>
  );
}

function EmailStep(props: {
  email: string;
  isPending: boolean;
  error: string | undefined;
  onChange: (value: string) => void;
  onBack: () => void;
  onSubmit: () => void;
}) {
  const valid = /^\S+@\S+\.\S+$/.test(props.email.trim());
  return (
    <Layout title="Continue with email" back={<BackPill onPress={props.onBack}>Back</BackPill>}>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSubmit();
        }}
      >
        <label className="sr-only" htmlFor="sign-in-email">
          Email
        </label>
        <input
          id="sign-in-email"
          type="email"
          placeholder={`email@${location.hostname}`}
          autoComplete="username webauthn"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          disabled={props.isPending}
          value={props.email}
          onChange={(event) => props.onChange(event.target.value)}
          className={`${FIELD} h-11 w-full rounded-full px-4 text-sm placeholder:text-subtle-foreground`}
        />
        {props.error ? <ErrorText>{props.error}</ErrorText> : null}
        <Button
          type="submit"
          size="lg"
          className="h-11 rounded-full"
          isDisabled={!valid}
          isPending={props.isPending}
        >
          Continue
        </Button>
      </form>
    </Layout>
  );
}

function CodeStep(props: {
  email: string;
  code: string;
  isVerifying: boolean;
  isResending: boolean;
  error: string | undefined;
  onChange: (digits: string) => void;
  onSubmit: () => void;
  onResend: () => void;
  onBack: () => void;
}) {
  const [wait, setWait] = useState(RESEND_AFTER_S);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  return (
    <Layout
      title="Enter code"
      sub={props.email}
      footer={
        wait > 0 ? (
          <span className="tabular-nums">{`Resend in 00:${String(wait).padStart(2, "0")}`}</span>
        ) : (
          <button
            type="button"
            disabled={props.isResending}
            onClick={() => {
              props.onResend();
              setWait(RESEND_AFTER_S);
            }}
            className="cursor-pointer text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            Resend code
          </button>
        )
      }
      back={<BackPill onPress={props.onBack}>Use another email</BackPill>}
    >
      <CodeBoxes
        value={props.code}
        invalid={!!props.error && props.code.length === 6}
        disabled={props.isVerifying}
        onChange={props.onChange}
        onSubmit={props.onSubmit}
      />
      {props.error ? <ErrorText>{props.error}</ErrorText> : null}
      <Button
        size="lg"
        className="h-11 rounded-full"
        isDisabled={props.code.length < 6}
        isPending={props.isVerifying}
        onPress={props.onSubmit}
      >
        Continue
      </Button>
    </Layout>
  );
}

function CodeBoxes({
  value,
  onChange,
  onSubmit,
  invalid,
  disabled,
}: {
  value: string;
  onChange: (digits: string) => void;
  onSubmit: () => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const [focused, setFocused] = useState(true);
  return (
    <div className="relative flex gap-2.5">
      {Array.from({ length: 6 }, (_, i) => {
        const current = focused && (i === value.length || (i === 5 && value.length === 6));
        return (
          <div
            // oxlint-disable-next-line react/no-array-index-key -- fixed 6-box layout
            key={i}
            aria-hidden="true"
            className={`${FIELD} flex h-11 flex-1 items-center justify-center rounded-xl text-lg tabular-nums ${
              invalid ? "border-danger" : current ? "border-ring" : ""
            }`}
          >
            {value[i] ?? ""}
          </div>
        );
      })}
      <input
        aria-label="6-digit code"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoFocus
        maxLength={6}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
        onKeyDown={(event) => event.key === "Enter" && onSubmit()}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent opacity-[0.011] outline-hidden"
      />
    </div>
  );
}

function Layout(props: {
  title: string;
  sub?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh w-full items-center justify-center bg-background px-6 pt-12 pb-28 text-foreground">
      <div className="flex w-full max-w-[360px] flex-col items-stretch">
        <div className="flex flex-col items-center gap-5 pb-10 text-center">
          <IconOmniMark size={48} />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl leading-8 font-medium tracking-[-0.02em]">{props.title}</h1>
            {props.sub ? <p className="text-sm text-muted-foreground">{props.sub}</p> : null}
          </div>
        </div>
        {props.children ? <div className="flex flex-col gap-2">{props.children}</div> : null}
        {props.footer ? (
          <p className="pt-6 text-center text-xs/4.5 text-subtle-foreground">{props.footer}</p>
        ) : null}
        {props.back ? <div className="flex justify-center pt-6">{props.back}</div> : null}
      </div>
    </main>
  );
}

function BackPill({ children, onPress }: { children: ReactNode; onPress: () => void }) {
  return (
    <Button
      intent="outline"
      size="sm"
      isCircle
      className="gap-1 ps-2.5 shadow-none"
      onPress={onPress}
    >
      <IconChevronLeft className="size-4" />
      {children}
    </Button>
  );
}

function Lead({ children }: { children: ReactNode }) {
  return (
    <span className="absolute top-0 bottom-0 start-4 flex w-4 items-center justify-center">
      {children}
    </span>
  );
}

function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-center text-[13px]/4.5 text-danger">
      {children}
    </p>
  );
}
