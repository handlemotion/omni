import { cn } from "cn";

/** One key, as dorks' `Kbd` draws it: a faint chip of the foreground, the key in meta text. */
export function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-4.5 w-fit min-w-4.5 items-center justify-center gap-0.5 rounded-sm bg-foreground/4 px-1 font-sans text-xs leading-none font-medium text-muted-foreground select-none dark:bg-foreground/7 [&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      {...props}
    />
  );
}

export function KbdGroup({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-0.5", className)}
      {...props}
    />
  );
}
