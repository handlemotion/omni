import { lazy, Suspense, useState, type KeyboardEvent, type ReactNode } from "react";
import type { SettingsRowMenuItem } from "@/components/settings/kit/settings-row-menu";
import type { InlineRename } from "@/hooks/use-inline-rename.ts";
import { useIsMobile } from "@/hooks/use-mobile.ts";
import type { StorageNode } from "@/lib/storage.ts";
import { PreviewPanel } from "./preview/preview-panel.tsx";
import { UploadsPanel } from "./uploads-panel.tsx";
import { IconPlus } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import type { FolderSource } from "./folder-view.tsx";
import type { OpenFile } from "@/hooks/use-open-storage-file.ts";
import { ShellPane } from "@/components/shell/shell-panel";

const InsertPanel = lazy(() => import("./editor/insert-panel.tsx"));

const INSERT_KEY = "omni:page-insert";

function useInsertShown() {
  const phone = useIsMobile();
  const [kept, setKept] = useState(() => localStorage.getItem(INSERT_KEY) !== "closed");
  const [onPhone, setOnPhone] = useState(false);
  const set = (open: boolean) => {
    if (phone) return setOnPhone(open);
    localStorage.setItem(INSERT_KEY, open ? "open" : "closed");
    setKept(open);
  };
  return [phone ? onPhone : kept, set] as const;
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
  const writable = props.editing?.writable ?? source.canWrite;
  const [inserting, setInserting] = useInsertShown();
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
        canWrite={writable}
        outline={false}
        canComment={source.canComment}
        canExport={source.canExport}
        shareId={source.shareId}
        sharedLive={props.editing?.sharedLive === true}
        rename={props.rename}
        pageActions={
          writable && (
            <Button
              size="sm"
              intent="outline"
              aria-expanded={inserting}
              onPress={() => setInserting(!inserting)}
            >
              <IconPlus data-slot="icon" />
              Insert
            </Button>
          )
        }
        afterBody={
          <PageAttachmentCards source={source} actions={props.actions}>
            {props.body}
          </PageAttachmentCards>
        }
      />
      <PageAttachmentPane
        pageId={node.id}
        source={source}
        shell={props.shell}
        open={open}
        insert={writable && inserting}
        onClose={() => setInserting(false)}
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
  pageId: string;
  source: FolderSource;
  shell: boolean;
  open: OpenFile;
  insert: boolean;
  onClose: () => void;
  rename: InlineRename;
  menu: SettingsRowMenuItem[];
  onKeyDown: (event: KeyboardEvent) => void;
}) {
  const { source, open } = props;
  const { node } = open;
  const { download } = source;
  if (!props.insert && !node) return null;
  return (
    <ShellPane
      shell={props.shell}
      island={!!node}
      width={node ? 448 : 288}
      inPlace="absolute inset-y-0 end-0 z-20 flex max-w-full border-s bg-background md:static md:z-auto md:shrink-0"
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
        <Suspense fallback={null}>
          <InsertPanel pageId={props.pageId} onClose={props.onClose} />
        </Suspense>
      )}
    </ShellPane>
  );
}
