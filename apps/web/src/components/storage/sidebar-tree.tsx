import { SidebarTreeRow } from "@/components/shell/sidebar-tree-row";
import { SidebarSection } from "@/components/ui/sidebar";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { storagePath } from "@/lib/storage.ts";
import { useDriveRowMenu } from "./sidebar-menus.tsx";

/** A space's row in Drive's sidebar: it opens the space's folders and files. */
export function SidebarGroup(props: {
  teamspaceId: string;
  label: string;
  mailbox?: string | undefined;
}) {
  const { teamspaceId } = props;
  const path = storagePath({ teamspaceId });
  const { href, place } = useWorkspacePaths();
  const mail = props.mailbox ? `?mailbox=${encodeURIComponent(props.mailbox)}` : "";
  const menu = useDriveRowMenu({ teamspaceId }, path, undefined, false);
  return (
    <SidebarSection>
      {menu.dialogs}
      <div {...menu.props}>
        <SidebarTreeRow
          heading
          href={href(path + mail)}
          depth={0}
          isCurrent={place === path}
          label={props.label}
        />
      </div>
    </SidebarSection>
  );
}
