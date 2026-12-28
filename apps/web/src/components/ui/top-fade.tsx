import { useEffect, useRef, type ComponentProps, type Ref, type RefObject } from "react";

/**
 * What scrolls softens and fades as it passes behind the bar above it: four backdrop blurs, each
 * stronger and shorter than the last, under the ground's fill (`[data-top-fade]` in styles.css). The
 * scroller runs up behind the whole bar, which stays above the fade (`relative z-20`). `under` a
 * list's stuck date it is shorter, to clear the first row.
 */
export function TopFade({
  ref,
  under = "bar",
  ...props
}: { ref?: Ref<HTMLDivElement>; under?: "bar" | "date" } & Pick<ComponentProps<"div">, "style">) {
  return (
    <div ref={ref} aria-hidden data-top-fade={under} {...props}>
      <div />
      <div />
      <div />
      <div />
    </div>
  );
}

const FADE_IN = 40;
const FADE_OUT = { "--fade-in": "0px" } as ComponentProps<"div">["style"];

/** The fade's props: out while `scroller` rests at the top, sliding in with the first pixels scrolled. */
export function useSlidingFade(scroller: RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const sync = () =>
      ref.current?.style.setProperty(
        "--fade-in",
        `${Math.max(0, Math.min(el.scrollTop, FADE_IN))}px`,
      );
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    return () => el.removeEventListener("scroll", sync);
  }, [scroller]);
  return { ref, style: FADE_OUT };
}
