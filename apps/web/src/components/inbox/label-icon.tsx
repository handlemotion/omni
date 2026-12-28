import type { ComponentType } from "react";
import {
  IconAirplane,
  IconBank,
  IconBook,
  IconCalendar,
  IconCode,
  IconCreditCard,
  IconHome,
  IconNewspaper,
  IconPackage,
  IconPeople,
  IconReceiptBill,
  IconShoppingBag,
  IconStar,
  IconSuitcase,
  IconTag,
  IconTicket,
} from "@/components/icons/central";
import { Label } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { LabelIcon } from "@/lib/labels.ts";

type Glyph = ComponentType<{ className?: string; "data-slot"?: string }>;

/** Each view icon's name and glyph, in the order the picker and the menu offer them. */
export const LABEL_GLYPHS = {
  tag: { name: "Tag", glyph: IconTag },
  receipt: { name: "Receipt", glyph: IconReceiptBill },
  ticket: { name: "Ticket", glyph: IconTicket },
  card: { name: "Card", glyph: IconCreditCard },
  bank: { name: "Bank", glyph: IconBank },
  bag: { name: "Shopping", glyph: IconShoppingBag },
  package: { name: "Package", glyph: IconPackage },
  plane: { name: "Travel", glyph: IconAirplane },
  calendar: { name: "Calendar", glyph: IconCalendar },
  home: { name: "Home", glyph: IconHome },
  work: { name: "Work", glyph: IconSuitcase },
  people: { name: "People", glyph: IconPeople },
  news: { name: "News", glyph: IconNewspaper },
  book: { name: "Book", glyph: IconBook },
  code: { name: "Code", glyph: IconCode },
  star: { name: "Star", glyph: IconStar },
} as const satisfies Record<LabelIcon, { name: string; glyph: Glyph }>;

export const LABEL_ICONS = Object.keys(LABEL_GLYPHS) as LabelIcon[];

/** A view's icon; the tag for one this build doesn't know, or an API that sends none yet. */
export function labelGlyph(label: { id: string; icon?: string }) {
  const known: Partial<Record<string, { glyph: Glyph }>> = LABEL_GLYPHS;
  return (known[label.icon ?? "tag"] ?? LABEL_GLYPHS.tag).glyph;
}

/** One icon out of the set, as a grid under its label. */
export function LabelIconPicker(props: { value: LabelIcon; onChange: (icon: LabelIcon) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Label elementType="span">Icon</Label>
      <ToggleGroup
        aria-label="Icon"
        size="sq-sm"
        disallowEmptySelection
        selectedKeys={[props.value]}
        onSelectionChange={(keys) => {
          const icon = LABEL_ICONS.find((id) => keys.has(id));
          if (icon) props.onChange(icon);
        }}
        className="-m-0.5 grid w-fit grid-cols-8"
      >
        {LABEL_ICONS.map((id) => {
          const { name, glyph: Icon } = LABEL_GLYPHS[id];
          return (
            <ToggleGroupItem key={id} id={id} aria-label={name}>
              <Icon />
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </div>
  );
}
