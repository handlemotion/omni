import type { ComponentType } from "react";
import { LABEL_PALETTE, type LabelColor } from "@/lib/labels.ts";
import type { MailLabel } from "@/lib/types.ts";

/** A label's colour dot, sized like an icon so it lines up in the sidebar and in menus. */
export function LabelDot(props: { color: LabelColor; className?: string | undefined }) {
  return (
    <span
      aria-hidden
      data-slot="icon"
      className={`flex size-icon shrink-0 items-center justify-center ${props.className ?? ""}`}
    >
      <span
        className={`grid size-3.5 place-items-center rounded-full ${LABEL_PALETTE[props.color].pill}`}
      >
        <span className={`size-1.5 rounded-full ${LABEL_PALETTE[props.color].dot}`} />
      </span>
    </span>
  );
}

const dots = new Map<LabelColor, ComponentType<{ className?: string }>>();

/** `LabelDot` as a menu icon component, one per colour so menus keep a stable component. */
export function labelDotIcon(color: LabelColor) {
  let icon = dots.get(color);
  if (!icon) {
    icon = ({ className }) => <LabelDot color={color} className={className} />;
    dots.set(color, icon);
  }
  return icon;
}

/** A label's small pill on a row, before the subject. */
export function LabelPill({ label }: { label: Pick<MailLabel, "name" | "color"> }) {
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center rounded-md px-1.5 text-xs font-medium ${LABEL_PALETTE[label.color].pill}`}
    >
      {label.name}
    </span>
  );
}
