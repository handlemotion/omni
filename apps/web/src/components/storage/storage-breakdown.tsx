import { formatBytes, type StorageBreakdown } from "@omni/client";
import { useNavigate } from "@tanstack/react-router";
import { Skeleton } from "skullet/react";
import { ListFailed } from "@/components/inbox/thread-list";
import {
  SettingsGroup,
  SettingsSection,
  SettingsSections,
} from "@/components/settings/kit/settings-layout";
import { SettingsMeterRow } from "@/components/settings/kit/settings-meter-row";
import { SettingsValueRow } from "@/components/settings/kit/settings-value-row";
import { settingsRowClassName } from "@/components/settings/kit/settings-row";
import { GridList, GridListItem } from "@/components/ui/grid-list";
import { Heading } from "@/components/ui/heading";
import { useStorageUsage, useTeamspaces } from "@/hooks/use-storage.ts";
import { useStorageBreakdown } from "@/hooks/use-storage-favorites.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { storageFileUrl } from "@/lib/urls.ts";
import { useStorageLinks } from "@/hooks/use-storage-links.ts";
import { SPACE_LABEL } from "./file-list.tsx";
import { RowTile } from "./row-tile.tsx";
import { StorageFrame } from "./storage-frame.tsx";

type Breakdown = StorageBreakdown;

const GROUP_LABEL: Record<Breakdown["groups"][number]["group"], string> = {
  images: "Images",
  videos: "Videos",
  audio: "Audio",
  documents: "Documents",
  pages: "Pages",
  archives: "Archives",
  other: "Other files",
};

const SAMPLE: Breakdown = {
  usedBytes: 1_200_000_000,
  spaces: [
    { space: "teamspace", teamspaceId: "a", bytes: 800_000_000, files: 120 },
    { space: "teamspace", teamspaceId: "b", bytes: 300_000_000, files: 40 },
  ],
  groups: [
    { group: "images", bytes: 600_000_000, files: 90 },
    { group: "videos", bytes: 400_000_000, files: 6 },
    { group: "documents", bytes: 100_000_000, files: 64 },
  ],
  trashBytes: 60_000_000,
  versionBytes: 40_000_000,
  elsewhereBytes: 0,
  largest: [],
};

const files = (count: number) => `${count.toLocaleString()} ${count === 1 ? "file" : "files"}`;

/** Where the workspace's bytes sit: by kind and by space, Trash and versions, the largest files. */
export function StorageBreakdownPage() {
  const breakdown = useStorageBreakdown();
  return (
    <StorageFrame title={<Heading className="truncate text-md">Storage</Heading>}>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {breakdown.isError ? (
          <div className="flex h-full flex-col">
            <ListFailed retry={() => void breakdown.refetch()} />
          </div>
        ) : (
          <div className="mx-auto w-full max-w-160 px-6 pt-6 pb-16 md:px-12">
            <Skeleton
              id="drive-storage-breakdown"
              data={breakdown.data}
              sample={SAMPLE}
              label="Loading storage"
            >
              {(state) => <Sections breakdown={state} />}
            </Skeleton>
          </div>
        )}
      </div>
    </StorageFrame>
  );
}

function Sections({ breakdown }: { breakdown: Breakdown }) {
  const total = Math.max(breakdown.usedBytes, 1);
  return (
    <SettingsSections>
      <Total usedBytes={breakdown.usedBytes} />
      {breakdown.groups.length > 0 && (
        <SettingsSection title="By Kind">
          <SettingsGroup>
            {breakdown.groups
              .toSorted((a, b) => b.bytes - a.bytes)
              .map((group) => (
                <SettingsMeterRow
                  key={group.group}
                  label={GROUP_LABEL[group.group]}
                  amount={`${formatBytes(group.bytes)} · ${files(group.files)}`}
                  value={group.bytes}
                  max={total}
                />
              ))}
          </SettingsGroup>
        </SettingsSection>
      )}
      <BySpace breakdown={breakdown} total={total} />
      <SettingsSection title="Also Stored">
        <SettingsGroup>
          <SettingsValueRow label="Trash" value={formatBytes(breakdown.trashBytes)} />
          <SettingsValueRow label="Older versions" value={formatBytes(breakdown.versionBytes)} />
          {breakdown.elsewhereBytes > 0 && (
            <SettingsValueRow
              label="Spaces you are not in"
              value={formatBytes(breakdown.elsewhereBytes)}
            />
          )}
        </SettingsGroup>
      </SettingsSection>
      {breakdown.largest.length > 0 && <Largest nodes={breakdown.largest} />}
    </SettingsSections>
  );
}

function Total({ usedBytes }: { usedBytes: number }) {
  const usage = useStorageUsage().data;
  const cap = usage ? (usage.limitBytes ?? usage.allowanceBytes) : null;
  return (
    <SettingsSection title="Workspace">
      <SettingsGroup>
        {cap === null ? (
          <SettingsValueRow label="Used" value={formatBytes(usedBytes)} />
        ) : (
          <SettingsMeterRow
            label="Used"
            amount={`${formatBytes(usedBytes)} of ${formatBytes(cap)}`}
            value={usedBytes}
            max={cap}
            warn={usedBytes >= cap * 0.9}
          />
        )}
      </SettingsGroup>
    </SettingsSection>
  );
}

function BySpace({ breakdown, total }: { breakdown: Breakdown; total: number }) {
  const { teamspaces } = useTeamspaces();
  if (!breakdown.spaces.length) return null;
  const name = (space: Breakdown["spaces"][number]) =>
    space.teamspaceId
      ? (teamspaces.find((each) => each.id === space.teamspaceId)?.name ?? "Space")
      : SPACE_LABEL[space.space === "personal" ? "personal" : "shared"];
  return (
    <SettingsSection title="By Space">
      <SettingsGroup>
        {breakdown.spaces
          .toSorted((a, b) => b.bytes - a.bytes)
          .map((space) => (
            <SettingsMeterRow
              key={`${space.space}:${space.teamspaceId ?? ""}`}
              label={name(space)}
              amount={`${formatBytes(space.bytes)} · ${files(space.files)}`}
              value={space.bytes}
              max={total}
            />
          ))}
      </SettingsGroup>
    </SettingsSection>
  );
}

function Largest({ nodes }: { nodes: Breakdown["largest"] }) {
  const links = useStorageLinks();
  const navigate = useNavigate();
  const { place } = useWorkspacePaths();
  return (
    <SettingsSection title="Largest Files">
      <SettingsGroup>
        <GridList
          aria-label="Largest files"
          items={nodes}
          className="divide-y divide-border bg-transparent"
          onAction={(id) => {
            const node = nodes.find((each) => each.id === id);
            if (node && place) void navigate({ href: links.node(node) });
          }}
        >
          {(node) => (
            <GridListItem
              id={node.id}
              textValue={node.name}
              className={`${settingsRowClassName} pe-4 gap-3 rounded-none hover:bg-hover`}
            >
              <RowTile node={node} url={storageFileUrl(node.id)} />
              <span className="min-w-0 flex-1 truncate text-sm">{node.name}</span>
              <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                {formatBytes(node.size)}
              </span>
            </GridListItem>
          )}
        </GridList>
      </SettingsGroup>
    </SettingsSection>
  );
}
