import { ListLayout, Size } from "react-aria-components/Virtualizer";

const BAR = 44;
const START = 8;
const END = 10;

/** The mail list's rows: they start under the top bar, which they scroll behind, and end short of the window's edge. */
export class MailListLayout<T> extends ListLayout<T> {
  // oxlint-disable-next-line landmines/no-explicit-return-types -- React Aria doesn't export the inferred type's name (TS2883)
  protected override buildCollection(): ListLayout<T>["rootNodes"] {
    const nodes = super.buildCollection(BAR + START);
    if (nodes.length) {
      this.contentSize = new Size(this.contentSize.width, this.contentSize.height + END);
    }
    return nodes;
  }
}
