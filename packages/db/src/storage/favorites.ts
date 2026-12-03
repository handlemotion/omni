import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { STORAGE_FILE_GROUPS, type StorageFileGroup } from "@omni/contracts";
import type { Db } from "../client.ts";
import {
  storageFavorites,
  storageLocks,
  storageNodes,
  storageVersions,
} from "../schema/storage.ts";
import type { Door } from "./access.ts";
import {
  driveOf,
  hasAncestor,
  isPageMime,
  lockJoin,
  nodeColumns,
  sameDrive,
  toNode,
  type Drive,
  type StorageNode,
  type StorageSpace,
} from "./core.ts";
import { inDrives } from "./find.ts";
import { reachLive } from "./tree.ts";
import { NOT_FOUND, type NotFound } from "./results.ts";

/** Favorites listed at most; the oldest past it stay saved and show once others go. */
export const STORAGE_FAVORITES_LIMIT = 100;
/** Files the breakdown lists as the largest. */
export const STORAGE_LARGEST_LIMIT = 10;

export type FavoriteResult = { status: "ok"; node: StorageNode } | NotFound;

/**
 * Where the bytes in a member's reach sit: per drive and per kind of file (live files only), what
 * Trash holds and what older versions keep, and the largest live files.
 */
export interface StorageBreakdown {
  drives: { space: StorageSpace; teamspaceId: string | null; bytes: number; files: number }[];
  groups: { group: StorageFileGroup; bytes: number; files: number }[];
  trashBytes: number;
  versionBytes: number;
  largest: StorageNode[];
}

const groupOf = (mime: SQL) => sql`case
  when ${isPageMime(mime)} then 'pages'
  when ${mime} like 'image/%' then 'images'
  when ${mime} like 'video/%' then 'videos'
  when ${mime} like 'audio/%' then 'audio'
  when ${mime} like 'text/%' or ${mime} in ('application/pdf', 'application/msword',
    'application/rtf', 'application/json', 'application/vnd.apple.pages',
    'application/vnd.apple.numbers', 'application/vnd.apple.keynote')
    or ${mime} like 'application/vnd.openxmlformats-officedocument.%'
    or ${mime} like 'application/vnd.ms-%'
    or ${mime} like 'application/vnd.oasis.opendocument.%' then 'documents'
  when ${mime} in ('application/zip', 'application/gzip', 'application/x-tar',
    'application/x-7z-compressed', 'application/vnd.rar', 'application/x-rar-compressed',
    'application/x-bzip2', 'application/x-xz') then 'archives'
  else 'other' end`;

const everyNode = (drives: Drive[]) => sql`with recursive tree as (
    select n.id, n.kind, n.size, n.mime_type, n.space, n.teamspace_id, n.attached,
      n.trashed_at is not null as trashed
    from ${storageNodes} n where (${inDrives(drives, "n")}) and n.parent_id is null
  union all
    select c.id, c.kind, c.size, c.mime_type, c.space, c.teamspace_id, c.attached,
      tree.trashed or c.trashed_at is not null
    from ${storageNodes} c join tree on c.parent_id = tree.id
)`;

interface Totals {
  space: StorageSpace;
  teamspace_id: string | null;
  file_group: StorageFileGroup;
  trashed: boolean;
  bytes: string;
  files: string;
}

function sum<K extends string>(rows: Totals[], key: (row: Totals) => K) {
  const out = new Map<K, { bytes: number; files: number }>();
  for (const row of rows) {
    const at = out.get(key(row)) ?? { bytes: 0, files: 0 };
    at.bytes += Number(row.bytes);
    at.files += Number(row.files);
    out.set(key(row), at);
  }
  return out;
}

async function breakdown(db: Db, drives: Drive[]) {
  if (!drives.length) {
    return {
      drives: [],
      groups: [],
      trashBytes: 0,
      versionBytes: 0,
      largest: [],
    } satisfies StorageBreakdown;
  }
  const tree = everyNode(drives);
  const [totals, versions, largest] = await Promise.all([
    db.execute(sql`${tree}
      select space, teamspace_id, ${groupOf(sql`lower(mime_type)`)} as file_group, trashed,
        coalesce(sum(size), 0) as bytes, count(*) as files
      from tree where kind = 'file'
      group by space, teamspace_id, file_group, trashed`) as unknown as Promise<Totals[]>,
    db.execute(sql`${tree}
      select coalesce(sum(v.size), 0) as bytes
      from ${storageVersions} v join tree on tree.id = v.node_id`) as unknown as Promise<
      { bytes: string }[]
    >,
    db.execute(sql`${tree}
      select id from tree where kind = 'file' and not trashed and not attached
      order by size desc, id limit ${STORAGE_LARGEST_LIMIT}`) as unknown as Promise<
      { id: string }[]
    >,
  ]);
  const live = totals.filter((row) => !row.trashed);
  const byDrive = sum(live, (row) => `${row.space}:${row.teamspace_id ?? ""}`);
  const byGroup = sum(live, (row) => row.file_group);
  const nodes = largest.length
    ? await db
        .select(nodeColumns)
        .from(storageNodes)
        .leftJoin(storageLocks, lockJoin)
        .where(
          inArray(
            storageNodes.id,
            largest.map((row) => row.id),
          ),
        )
    : [];
  return {
    drives: [...byDrive].map(([key, total]) => {
      const [space, teamspaceId] = key.split(":") as [StorageSpace, string];
      return { space, teamspaceId: teamspaceId || null, ...total };
    }),
    groups: STORAGE_FILE_GROUPS.flatMap((group) => {
      const total = byGroup.get(group);
      return total ? [{ group, ...total }] : [];
    }),
    trashBytes: totals
      .filter((row) => row.trashed)
      .reduce((bytes, row) => bytes + Number(row.bytes), 0),
    versionBytes: Number(versions[0]?.bytes ?? 0),
    largest: nodes.map(toNode).toSorted((a, b) => b.size - a.size || a.id.localeCompare(b.id)),
  } satisfies StorageBreakdown;
}

/**
 * A member's Favorites, and where the bytes in their reach sit. A favorite is kept only on what
 * their own drives hold (their spaces), and is listed only while it is live there: one in Trash,
 * or moved out of their reach, comes back when it does.
 */
export function favoriteOperations(db: Db, door: Door, memberId: string) {
  const drives = () => door.drives(db);
  return {
    async favorite(nodeId: string) {
      const found = await reachLive(db, door, nodeId);
      if (!found || found.node.attached) return NOT_FOUND satisfies FavoriteResult;
      const drive = driveOf(found.node);
      if (!(await drives()).some((each) => sameDrive(each, drive))) {
        return NOT_FOUND satisfies FavoriteResult;
      }
      await db
        .insert(storageFavorites)
        .values({ memberId, nodeId, orgId: found.node.orgId })
        .onConflictDoNothing();
      return { status: "ok", node: toNode(found.node) } satisfies FavoriteResult;
    },

    async unfavorite(nodeId: string) {
      await db
        .delete(storageFavorites)
        .where(and(eq(storageFavorites.memberId, memberId), eq(storageFavorites.nodeId, nodeId)));
    },

    async favorites() {
      const reach = await drives();
      if (!reach.length) return [] satisfies StorageNode[];
      const rows = await db
        .select(nodeColumns)
        .from(storageFavorites)
        .innerJoin(storageNodes, eq(storageNodes.id, storageFavorites.nodeId))
        .leftJoin(storageLocks, lockJoin)
        .where(
          and(
            eq(storageFavorites.memberId, memberId),
            sql`(${inDrives(reach, "storage_nodes")})`,
            sql`${storageNodes.trashedAt} is null`,
            sql`not ${hasAncestor(storageNodes.parentId, sql`up.trashed_at is not null`)}`,
          ),
        )
        .orderBy(asc(storageFavorites.createdAt), asc(storageFavorites.nodeId))
        .limit(STORAGE_FAVORITES_LIMIT);
      return rows.map(toNode) satisfies StorageNode[];
    },

    async breakdown() {
      return breakdown(db, await drives());
    },
  };
}
