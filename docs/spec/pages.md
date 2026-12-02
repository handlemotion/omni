# Wok Pages and Drive

Wok Pages is the writing module in the web and desktop app. Drive is the file library.
Each opens on the first space the member can reach. The same workspace and teamspace membership
governs both modules.

- **Pages** opens at `/<workspace>/pages`. A space lists its native pages in the main pane and
  sidebar, including pages previously filed in Drive folders. Subpages appear under their parent
  page. New Page creates a native page at the top of the selected space, or in private Drafts
  when there is no selected space.
- **Drive** opens at `/<workspace>/files`. A space lists its folders and uploaded files.
  Markdown files stay in Drive, render as formatted Markdown, and can still be edited in place.
  An explicit conversion preserves the file’s ID and version history and makes it a native page.
- Workspace search offers Drive and Pages scopes. Drive search and Recents omit native pages and
  their descendants. Pages search includes native pages, including subpages.

A page opens in the existing editor, with its draggable attachment cards below the page text.
The header’s Attachments button opens the same items in a right sidebar. Opening an attachment
preview keeps the editor on screen. Files, folders and subpages can be filed under a page. An
existing Wok doc keeps its ID, body, history and shares. Legacy member-facing `/files` links for
native pages and their attachment folders open the corresponding Pages route.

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
