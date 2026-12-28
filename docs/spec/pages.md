# Wok pages in Drive

> Dormant since Dec 28, 2026: the web app and `/mcp` are mail only (`docs/spec/modules.md`).

A Wok page is a native document (`text/vnd.omni.doc`). Pages used to have their own module; it
is retired, and pages live in Drive with everything else.

- The workspace switcher lists Mail, Drive, Calendar and Meetings. There is no Pages module, nav or
  search scope.
- Drive lists pages beside folders and files, in a space's top, a folder, Recents and search. A
  page opens as its own place in Drive (`/<workspace>/files/<drive>/<pageId>`): the page in the
  editor, with its attachments and subpages as cards below the text. A file, folder or subpage
  filed under a page opens from there, from search, or by its link.
- Old Pages links open their place in Drive: `/pages/<drive>/<id>` goes to
  `/files/<drive>/<id>`, `/pages?space=<id>` and `/pages/t/<id>` to that space's top,
  `/pages/drafts` and `/files/drafts` to the member's private Drafts folder in My files, and
  `/pages` to Drive. The mailbox and a file or comments open beside the page come along.
- MCP links (`drive_*` tools) open a page in Drive, as its own place.
- Markdown files stay in Drive, render as formatted Markdown, and can still be edited in place.
  An explicit conversion preserves the file’s ID and version history and makes it a native page.

The editor's Insert panel lists the blocks the editor's `/` menu offers: pressing one adds it
after the block being written, dragging one drops it where it lands. The header's Insert button
shows or hides it, remembered per browser; it is absent for someone who may only read. Opening an
attachment preview takes the right panel and keeps the editor on screen. An existing Wok doc keeps
its ID, body, history and shares.

## Storage

- A page is a `text/vnd.omni.doc` node. It can contain attachments and subpages, which follow the
  same access, cycle, trash and restore rules as other children. New native page bodies and
  revisions use `orgs/<orgId>/pages/` in object storage. Drive Markdown keeps its file type and
  ordinary object namespace. Existing bodies and versions remain readable via their stored object
  keys. The modules share node identity, permissions and lifecycle metadata.
- `GET /api/storage/nodes` lists a folder's or a page's children, pages included. `type=drive` no
  longer leaves pages out (it reads as no filter); `type=page` still lists pages only.
  `GET /api/storage/search` and `/recent` find pages and everything filed under them;
  `library=drive` reads as no filter, `library=pages` still finds pages only.
- `GET /api/pages/spaces/:id` (a space's top pages) stays for clients that shipped with Pages;
  nothing in the web app calls it. Remove it, the `type=page` and `library` query values, once
  no shipped client asks for them.
- An upload directly into a page sets `pageAttachment: true` to create a visible child.
  Editor image uploads still use the inline path. Their nodes stay out of attachment listings and
  remain readable where an editor needs them. A shared page lists its attachments through its
  existing sharing door and download policy.
- Finder sync and ZIP exports still represent a page as a file for compatibility. Page attachments
  are available inside Wok. Moving a folder across the page boundary updates Finder visibility for
  its descendants. A folder selected directly for ZIP export still includes its regular files.
  iOS and MCP can continue to use the existing storage endpoints.

[Teamspaces](teamspaces.md) specifies space membership and [Docs](docs.md) specifies the editor,
exports and history.

## Later cleanup

Nothing was dropped from the database: pages are ordinary `storage_nodes` rows and keep their
bodies under `orgs/<orgId>/pages/`. Once no shipped client calls them, remove `GET
/api/pages/spaces/:id` (`apps/worker/src/pages/routes.ts`, `listPages` in `@omni/db`), the
`type=page` and `library` storage query values, and the `/pages` redirect routes.
