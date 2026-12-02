import { useRef, type ReactNode } from "react";
import { SkeletonBox } from "skullet/react";
import { IconChevronRight } from "@/components/icons/central";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { SidebarItem, SidebarLabel, useSidebar } from "@/components/ui/sidebar";

const INDENT_PX = 16;
const INTENT_MS = 50;

export function SidebarTreeRow(props: {
  href?: string;
  isCurrent: boolean;
  depth: number;
  /** A section's own header (a Drive space): small muted text, no icon. */
  heading?: boolean;
  icon?: ReactNode;
  label: string;
  /** Trailing detail before the chevron (a count). */
  detail?: ReactNode;
  expand?: { value: boolean; toggle: () => void };
  /** Pressing the row itself, as it follows its link. */
  onPress?: () => void;
  /** The pointer rests on the row: load what it opens before it is pressed. */
  onIntent?: () => void;
}) {
  const { state, isMobile } = useSidebar();
  const intent = useRef<ReturnType<typeof setTimeout>>(undefined);
  const rail = state === "collapsed" && !isMobile;
  if (rail && props.depth > 0) return null;
  const expand = rail ? undefined : props.expand;
  if (props.heading && !props.href) return <SectionTitle label={props.label} expand={expand} />;
  return (
    <div className="group/tree relative">
      <SidebarItem
        href={props.href}
        isCurrent={props.isCurrent}
        onPress={props.onPress}
        onHoverStart={() => {
          const onIntent = props.onIntent;
          if (onIntent) intent.current = setTimeout(onIntent, INTENT_MS);
        }}
        onHoverEnd={() => clearTimeout(intent.current)}
        style={rail ? undefined : { paddingInlineStart: 8 + props.depth * INDENT_PX }}
        className={cn(expand && "pe-8", props.heading && "text-label text-subtle-foreground")}
      >
        {props.icon}
        <SidebarLabel>{props.label}</SidebarLabel>
        {props.detail !== undefined && (
          <span className="ms-auto shrink-0 text-xs text-subtle-foreground tabular-nums">
            {props.detail}
          </span>
        )}
      </SidebarItem>
      {expand && (
        <Button
          intent="plain"
          size="sq-xs"
          aria-label={`${expand.value ? "Collapse" : "Expand"} ${props.label}`}
          aria-expanded={expand.value}
          onPress={expand.toggle}
          className="absolute end-1 top-1 opacity-0 transition-opacity duration-150 group-hover/tree:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none"
        >
          <IconChevronRight
            className={`transition-transform duration-150 ease-out motion-reduce:transition-none ${expand.value ? "rotate-90" : ""}`}
          />
        </Button>
      )}
    </div>
  );
}

function SectionTitle(props: {
  label: string;
  expand: { value: boolean; toggle: () => void } | undefined;
}) {
  const { expand } = props;
  return (
    <SidebarItem
      onPress={expand?.toggle}
      aria-expanded={expand?.value}
      className="group/title text-label text-subtle-foreground hover:text-foreground"
    >
      <SidebarLabel>{props.label}</SidebarLabel>
      {expand && (
        <IconChevronRight
          aria-hidden
          className={cn(
            "ms-auto size-3.5 opacity-0 transition duration-150 ease-out group-hover/title:opacity-100 motion-reduce:transition-none",
            expand.value && "rotate-90",
          )}
        />
      )}
    </SidebarItem>
  );
}

/** A level's rows while they load. */
export function SidebarTreeBones(props: { depth: number }) {
  return (
    <div style={{ paddingInlineStart: 8 + props.depth * INDENT_PX }}>
      {[55, 40, 65].map((width) => (
        <div key={width} className="flex h-8 items-center gap-2.5">
          <SkeletonBox width={15} height={15} radius="var(--radius-sm)" />
          <SkeletonBox width={`${width}%`} height={8} />
        </div>
      ))}
    </div>
  );
}
