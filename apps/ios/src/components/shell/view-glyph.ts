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
  IconReceiptBill,
  IconShared,
  IconShoppingBag,
  IconStar,
  IconSuitcase,
  IconTag,
  IconTicket,
  type Glyph,
} from "@/components/icons.ts";

const GLYPHS: Partial<Record<string, Glyph>> = {
  receipt: IconReceiptBill,
  ticket: IconTicket,
  card: IconCreditCard,
  bank: IconBank,
  bag: IconShoppingBag,
  package: IconPackage,
  plane: IconAirplane,
  calendar: IconCalendar,
  home: IconHome,
  work: IconSuitcase,
  people: IconShared,
  news: IconNewspaper,
  book: IconBook,
  code: IconCode,
  star: IconStar,
};

/** A member's view's icon, as the web's; the tag for none, or one this build doesn't know. */
export const viewGlyph = (icon: string | undefined) => GLYPHS[icon ?? "tag"] ?? IconTag;
