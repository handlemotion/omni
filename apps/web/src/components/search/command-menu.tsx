import { lazy, Suspense, useState } from "react";
import { useShortcut } from "@/hooks/use-shortcuts.ts";

export type { Scope } from "./command-menu-panel.tsx";

const CommandMenuDialog = lazy(() =>
  import("./command-menu-panel.tsx").then((m) => ({ default: m.CommandMenuDialog })),
);

/** Mounted once by the workspace shell: binds ⌘K and renders the menu. */
export function CommandMenu() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [opening, setOpening] = useState(0);
  const show = () => {
    setMounted(true);
    setOpening((n) => n + 1);
    setOpen(true);
  };
  useShortcut("commandMenu", () => (open ? setOpen(false) : show()));

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <CommandMenuDialog open={open} opening={opening} onOpenChange={setOpen} />
    </Suspense>
  );
}
