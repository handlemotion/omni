# Wok Pages and Drive

Wok Pages is the writing module in the web and desktop app. Drive is the file library.
Drive opens on the first space the member can reach; Pages opens on all of them. The same
workspace and teamspace membership governs both modules.

- **Pages** opens at `/<workspace>/pages`, its home: every native page in the member’s spaces
  as cards, grouped by space, including pages previously filed in Drive folders. Its sidebar
  lists All Pages, Drafts and the spaces. A space has no page of its own: picking one narrows the
  home to its pages (`?space=<id>`), and the old `/pages/t/<id>` link opens that view. A
  space’s section reads its pages only once it nears the screen. Subpages appear in their
  parent page’s sidebar. New Page creates a native page at the top of the space on screen (the
  open page’s, or the one the home shows), or in private Drafts when there is none.
- **Drive** opens at `/<workspace>/files`, on the first space. A space lists its folders and
  uploaded files. Its sidebar lists New (`N`: New folder, Upload files, Upload folder into the folder or space on
  screen, else the first space, and New Space, each run by its letter while the menu is open), Home, Recents, Shared with me, Favorites, then each
  space as a folding title over its folders (the title is not a link; the folders are), then
  Trash and Storage (with the bytes the workspace stores). Home (`/files/home`) shows the
  member's Favorites, then their most recently changed files, as cards. Favorites are each
  member's own (`storage_favorites`): any file or folder in their spaces, added and removed from
  an item's menu, listed while it is live (one restored from Trash comes back), gone with the
  item when it is deleted for good. Storage (`/files/storage`) splits the bytes the member can
  see by kind of file and by space (live files only), then Trash, older versions and the spaces
  they are not in, and lists the largest files (`GET /api/storage/usage/breakdown`).
  Markdown files stay in Drive, render as formatted Markdown, and can still be edited in place.
  An explicit conversion preserves the file’s ID and version history and makes it a native page.
- Workspace search offers Drive and Pages scopes. Drive search and Recents omit native pages and
  their descendants. Pages search includes native pages, including subpages.

A page opens in the existing editor, with its draggable attachment cards below the page text.
While it is open the sidebar belongs to the page: one row drawn as the module strip, a tile back
to its space (named in its tooltip), then three tabs.
Contents lists its headings (the one being read marked, each scrolled to when picked) and its
subpages; Tasks lists its to-dos, which tick there as in the text; Attachments lists its files
and folders (`?view=tasks`, `?view=attachments`). The right panel, Insert, lists the blocks the
editor’s `/` menu offers: pressing one adds it after the block being written, dragging one drops
it where it lands. The header’s Insert button shows or hides it, remembered per browser; it is
absent for someone who may only read. Opening an attachment preview takes the right panel and
keeps the editor on screen. Files, folders and subpages can be filed under a page. An existing
Wok doc keeps its ID, body, history and shares. A folder link opens in the module that shows the
folder, whichever module its URL names: `/files` links for native pages and their attachment
folders open the Pages route, and `/pages` links for Drive folders (a page's trail above it)
open Drive's. That move happens before the page shows, so neither module remembers the other's
URL, and a module whose remembered page sends it elsewhere opens on its home next time.

## Storage

- A page is a `text/vnd.omni.doc` node. It can contain attachments and subpages, which follow the
  same access, cycle, trash and restore rules as other children. New native page bodies and
  revisions use `orgs/<orgId>/pages/` in object storage. Drive Markdown keeps its file type and
  ordinary object namespace. Existing bodies and versions remain readable via their stored object
  keys. The modules share node identity, permissions and lifecycle metadata.
- `GET /api/pages/spaces/:id` lists the space's top-level pages, including pages whose ancestors
  are ordinary folders, before pagination. Drive asks `GET /api/storage/nodes` for `type=drive`
  to list folders and files. Existing unscoped queries and `type=page` remain compatible.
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
