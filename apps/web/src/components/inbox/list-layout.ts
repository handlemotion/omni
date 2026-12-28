import { ListLayout, Rect, Size } from "react-aria-components/Virtualizer";

const INSET = 8;
const HEADING = 48;
const FIRST_HEADING = 44;

type Header<T> = ListLayout<T>["buildSectionHeader"];

/**
 * The mail list's rows, 8px in from its ends. Its date headers stick to the top of the list, and
 * the first one holds the 8px itself, so no row shows above it. The rows are always laid out from
 * the first: after a change of width React Aria starts at the first visible row, which would drop
 * the header stuck above it.
 */
export class MailListLayout<T> extends ListLayout<T> {
  // oxlint-disable-next-line landmines/no-explicit-return-types -- React Aria doesn't export the inferred type's name (TS2883)
  protected override buildCollection(): ListLayout<T>["rootNodes"] {
    this.requestedRect = this.requestedRect.union(new Rect(0, 0, 1, 1));
    const [first] = this.virtualizer?.collection ?? [];
    const nodes = super.buildCollection(first?.type === "section" ? 0 : INSET);
    if (nodes.length) {
      this.contentSize = new Size(this.contentSize.width, this.contentSize.height + INSET);
    }
    return nodes;
  }

  // oxlint-disable-next-line landmines/no-explicit-return-types -- as above
  protected override buildSectionHeader(...args: Parameters<Header<T>>): ReturnType<Header<T>> {
    const header = super.buildSectionHeader(...args);
    header.layoutInfo.rect.height = header.layoutInfo.rect.y === 0 ? FIRST_HEADING : HEADING;
    header.layoutInfo.estimatedSize = false;
    header.layoutInfo.isSticky = true;
    header.layoutInfo.zIndex = 1;
    return header;
  }
}
