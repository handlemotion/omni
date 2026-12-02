import type { KeyboardEvent, ReactNode } from "react";
import { ShellPanel } from "@/components/shell/shell-panel";
import type { SettingsRowMenuItem } from "@/components/settings/kit/settings-row-menu";
import type { InlineRename } from "@/hooks/use-inline-rename.ts";
import { useOptimisticSearch } from "@/hooks/use-optimistic-search.ts";
import type { StorageNode } from "@/lib/storage.ts";
import { PreviewPanel } from "./preview/preview-panel.tsx";
import { UploadsPanel } from "./uploads-panel.tsx";
import { isOmniDoc } from "@omni/docs/file";
import { IconPaperclip, IconX } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { GridList, GridListItem } from "@/components/ui/grid-list";
import type { FolderSource } from "./folder-view.tsx";
import type { OpenFile } from "@/hooks/use-open-storage-file.ts";
import { RowTile } from "./row-tile.tsx";

function PageAttachmentSidebar(props: {
  source: FolderSource;
  open: OpenFile;
  onClose: () => void;
}) {
  const { source, open, onClose } = props;
  const { list } = source;
  return (
    <aside aria-label="Page Attachments" className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-bar shrink-0 items-center justify-between gap-2 border-b px-4 md:mt-1.5 md:border-b-0">
        <h2 className="text-md">Attachments</h2>
        <Button size="sq-sm" intent="outline" aria-label="Close Attachments" onPress={onClose}>
          <IconX />
        </Button>
      </div>
      <GridList
        aria-label="Attached Items"
        items={list.nodes}
        className="min-h-0 flex-1 overflow-y-auto p-2 md:mb-1.5 md:me-1.5 md:rounded-xl md:border md:border-card-edge md:bg-background"
        onAction={(id) => open.select(String(id))}
        renderEmptyState={() => (
          <div className="px-2 py-4 text-sm text-muted-foreground">No Attachments Yet</div>
        )}
      >
        {(node) => (
          <GridListItem
            id={node.id}
            textValue={node.name}
            href={
              node.kind === "folder" || isOmniDoc(node.mimeType)
                ? source.folderHref(node)
                : undefined
            }
            className="h-12 cursor-pointer gap-3 rounded-lg px-2 hover:bg-hover"
          >
            <RowTile node={node} url={source.fileUrl(node)} />
            <span className="truncate text-sm">{node.name}</span>
          </GridListItem>
        )}
      </GridList>
      {list.hasNextPage && (
        <Button
          size="sm"
          intent="outline"
          onPress={() => void list.fetchNextPage()}
          isPending={list.isFetchingNextPage}
          className="m-2 self-start"
        >
          Show More
        </Button>
      )}
    </aside>
  );
}

export function PageWithAttachments(props: {
  node: StorageNode;
  source: FolderSource;
  open: OpenFile;
  title: ReactNode;
  shell: boolean;
  rename: InlineRename;
  menu: (node: StorageNode) => SettingsRowMenuItem[];
  editing: { writable: boolean; sharedLive: boolean } | undefined;
  body: ReactNode;
  actions: ReactNode;
  onKeyDown: (event: KeyboardEvent) => void;
}) {
  const { node, source, open } = props;
  const [view, setView] = useOptimisticSearch("view");
  const showSidebar = view === "attachments";
  const attached = open.node;
  return (
    <>
      <PreviewPanel
        node={node}
        url={source.fileUrl(node)}
        trail={() => props.title}
        menu={props.editing ? [] : props.menu(node)}
        fullScreen
        shell={props.shell}
        canWrite={props.editing?.writable ?? source.canWrite}
        canComment={source.canComment}
        canExport={source.canExport}
        shareId={source.shareId}
        sharedLive={props.editing?.sharedLive === true}
        rename={props.rename}
        pageActions={
          <Button
            size="sm"
            intent="outline"
            aria-expanded={showSidebar}
            onPress={() => setView(showSidebar ? null : "attachments")}
          >
            <IconPaperclip data-slot="icon" />
            Attachments
          </Button>
        }
        afterBody={
          <PageAttachmentCards source={source} actions={props.actions}>
            {props.body}
          </PageAttachmentCards>
        }
      />
      <PageAttachmentPane
        source={source}
        open={open}
        show={showSidebar}
        onClose={() => setView(null)}
        rename={props.rename}
        onKeyDown={props.onKeyDown}
        menu={attached ? props.menu(attached) : []}
      />
      <UploadsPanel />
    </>
  );
}

function PageAttachmentCards(props: {
  source: FolderSource;
  children: ReactNode;
  actions: ReactNode;
}) {
  const { source } = props;
  if (!source.canWrite && !source.list.nodes.length && !source.list.isPending) return null;
  return (
    <section aria-label="Attachments">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm text-muted-foreground">Attachments</h2>
        <div className="flex gap-2">{props.actions}</div>
      </div>
      <div className="-mx-4">{props.children}</div>
    </section>
  );
}

function PageAttachmentPane(props: {
  source: FolderSource;
  open: OpenFile;
  show: boolean;
  onClose: () => void;
  rename: InlineRename;
  menu: SettingsRowMenuItem[];
  onKeyDown: (event: KeyboardEvent) => void;
}) {
  const { source, open } = props;
  const { node } = open;
  const { download } = source;
  if (!props.show && !node) return null;
  return (
    <ShellPanel>
      <div
        className={`absolute inset-y-0 end-0 z-20 flex h-svh max-w-full border-s bg-background md:static md:z-auto md:shrink-0 md:border-s-0 md:bg-transparent ${node ? `w-md ${ATTACHED}` : "w-72"}`}
        onKeyDown={props.onKeyDown}
      >
        {node ? (
          <PreviewPanel
            key={node.id}
            node={node}
            url={source.fileUrl(node)}
            menu={props.menu}
            rename={props.rename}
            fullScreen={false}
            shell={false}
            canWrite={source.canWrite}
            canComment={source.canComment}
            canExport={source.canExport}
            shareId={source.shareId}
            onDownload={download && (() => download(node))}
            onClose={() => open.select(null)}
          />
        ) : (
          <PageAttachmentSidebar source={source} open={open} onClose={props.onClose} />
        )}
      </div>
    </ShellPanel>
  );
}

const ATTACHED =
  "md:my-1.5 md:me-1.5 md:h-auto md:overflow-hidden md:rounded-xl md:border md:border-card-edge md:bg-background";
