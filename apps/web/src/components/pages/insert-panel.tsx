import { useDragAndDrop } from "react-aria-components/useDragAndDrop";
import { IconGrip, IconX } from "@/components/icons/central";
import { PANEL_ISLAND, useInShellPanel } from "@/components/shell/shell-panel";
import { Button } from "@/components/ui/button";
import { GridList, GridListItem } from "@/components/ui/grid-list";
import { BLOCK_DRAG_TYPE, BLOCKS, insertBlock } from "../storage/editor/blocks.ts";
import { useOpenEditor } from "./open-page.ts";

/**
 * The open page's right panel: the blocks a page can hold. Pressing one adds it after the block
 * being written; dragging one drops it where it lands in the page.
 */
export default function InsertPanel(props: { pageId: string; onClose: () => void }) {
  const editor = useOpenEditor(props.pageId);
  const inPanel = useInShellPanel();
  const writable = !!editor?.isEditable;
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((key) => ({ [BLOCK_DRAG_TYPE]: String(key) })),
    getAllowedDropOperations: () => ["copy"],
    isDisabled: !writable,
  });
  return (
    <aside aria-label="Insert" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        className={`flex h-bar shrink-0 items-center justify-between gap-2 ps-4 pe-2 ${inPanel ? "" : "border-b"}`}
      >
        <h2 className="text-md">Insert</h2>
        <Button size="sq-sm" intent="outline" aria-label="Close Insert" onPress={props.onClose}>
          <IconX />
        </Button>
      </div>
      <GridList
        aria-label="Blocks"
        items={BLOCKS}
        disabledKeys={writable ? [] : BLOCKS.map((block) => block.id)}
        dragAndDropHooks={dragAndDropHooks}
        onAction={(id) => {
          const block = BLOCKS.find((each) => each.id === id);
          if (editor && block) insertBlock(editor, block);
        }}
        className={`min-h-0 flex-1 gap-1.5 overflow-y-auto ${inPanel ? "bg-transparent" : "p-2"}`}
      >
        {(block) => (
          <GridListItem
            id={block.id}
            textValue={block.label}
            className={`h-10 shrink-0 cursor-pointer gap-3 px-3 hover:bg-hover disabled:cursor-default disabled:opacity-50 ${PANEL_ISLAND}`}
          >
            <block.icon className="size-icon shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{block.label}</span>
            <IconGrip aria-hidden className="size-icon shrink-0 text-subtle-foreground" />
          </GridListItem>
        )}
      </GridList>
    </aside>
  );
}
