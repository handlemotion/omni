/**
 * Where an old Pages link (`/pages/…`) opens now that pages live in Drive: the same place under
 * `/files` (a page or a folder by its drive and id, Drafts as Drive's Drafts), a space Pages' home
 * narrowed to (`?space=`) as that space's top, and the home as Drive's. The mailbox, and a file
 * or comments open beside the page, come along.
 */
export function drivePlaceOfPages(rest: string | undefined, search: Record<string, unknown>) {
  const query = new URLSearchParams();
  for (const key of ["mailbox", "file", "comments"]) {
    const value = search[key];
    if (typeof value === "string" && value) query.set(key, value);
  }
  const path = rest?.replace(/^\/+|\/+$/g, "") ?? "";
  const space = typeof search.space === "string" && search.space ? search.space : undefined;
  const place = path
    ? `/files/${path}`
    : space
      ? `/files/t/${encodeURIComponent(space)}`
      : "/files";
  return query.size ? `${place}?${query}` : place;
}
