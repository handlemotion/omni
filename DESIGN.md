# Wok design

Read this before you design or build any UI. It says where the design system lives and how to use
it. It holds no values: colors, sizes, and radii live in code, so they cannot drift from here.

## Sources of truth

| What               | Where                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The designs        | Figma, file [Wok](https://www.figma.com/design/TdBkazABvzieUn4TYp5wQk/Wok). Implement from it; when code and Figma disagree, ask.                                   |
| Tokens             | `apps/web/src/styles.css`. Raw values in `:root` (dark ones in its `prefers-color-scheme: dark` block), exposed to Tailwind as semantic classes in `@theme inline`. |
| Primitives         | `apps/web/src/components/ui/`: Intent UI components (React Aria + Tailwind), adapted to our tokens. Added with the shadcn CLI.                                      |
| Icons              | `apps/web/src/components/icons/`: the app's own marks (sign-in arrow, dashed log out), nothing else.                                                                |
| Icon set           | Central Icons (round outlined, radius 3, stroke 1.5), minimal glyphs: `@/components/icons/central`, `Icon<Name>`.                                                   |
| Feature components | `apps/web/src/components/<feature>/` (for example `auth/`): compositions of primitives. Routes render these and stay thin.                                          |
| Registry config    | `apps/web/components.json`. Add a primitive with `npx shadcn@latest add @intentui/<name>` from `apps/web`.                                                          |

## Rules

- **Never invent.** Build only what the Figma frame shows: no added text, borders, rings,
  shadows, opacity, offsets or sizes. Take every value from the frame (`get_design_context`) and
  check the result against Figma's own render, pixel for pixel. A state the frame doesn't show
  (error, sent, loading) is a question for the designer, not something to fill in.
- **Always use components.** Build from `components/ui` primitives. No raw `<button>`, `<input>`
  or hand-styled boxes in feature code. If a primitive can't express the design, change the
  primitive (a new variant or size) so every screen gets it, rather than overriding it in place.
- **Only semantic classes.** Use the token classes (`bg-background`, `bg-surface`,
  `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `size-icon`, ...).
  Never hex values, arbitrary colors, or Tailwind palette colors (`gray-200`) in components.
- **Add a token only when a design uses it.** A new value goes into `styles.css` first, named for
  its role, not its look. Keep the file short.
- **Two themes, one set of tokens.** The app follows the system's appearance. Every raw value in
  `:root` that would read wrong on a dark ground gets its dark value in the dark block; a token
  built from others (`color-mix` of `foreground`, `background`) follows by itself, so mix with
  `background`, never `white`. In dark, raised things get lighter (material, then the card, then
  overlays), not shadowed. Text on an inverted fill takes that fill's own foreground
  (`tooltip-foreground`, `primary-foreground`, `media-foreground`), never `text-background`.
  What senders or files draw for a light page (an email's HTML, a logo) sits on `paper`, white
  in both themes. Check a change in both themes.
- **Background vs. surface.** `background` is the app canvas. `surface` is anything raised on it:
  cards. Menus and popovers are solid `overlay` (white in light, a step above the card in dark).
- **The shell is a sidebar and a list on one ground, with the open email as an island.** `shell`
  runs edge to edge. The 270px sidebar (`Sidebar`, `components/shell/sidebar.tsx`) holds the
  workspace's mark and name (its menu), the accounts shown, Compose and Mail's views as 32px rows,
  10px corners, the current one filled `shell-current`, then the member's own under Views, ending in
  New view; at its foot search and settings. Icons are `subtle-foreground` until their row is
  hovered or current. The list has no box of its own; its date headers stick to its top, easing in,
  on the line of the workspace's name, the rows blurring out behind them under `TopFade`. Settings
  swaps the views for its own pages,
  with Back above them. The desktop app swaps the sidebar's ends: the icons sit in the top row, beside
  a Mac's traffic lights and on their centre line, and the workspace is at the foot, its menu opening
  upwards. A page fills `--shell-height`, never `h-svh`. On a phone the sidebar gives way to
  `TopBar`: two 44px rows, the second the views as tabs that scroll sideways.
- **The sidebar and the list share their lines.** The workspace's name starts where the views' names
  do (44px), and its mark is centred over their icons (26px). Its name sits on the line of the
  list's first date, and the accounts on the first row's: a change to one side's heights moves the
  other's. At the rows' other end, counts are centred under the shortcut keys.
- **New mail floats.** The composer (`ComposePane`) is a window at the bottom right, over the page,
  with `--shadow-overlay`: it minimizes to a bar and expands to the middle. On a phone it fills the
  screen.
- **An open email sits beside the list.** It is an island at the right, on `card` with an
  `island-border` and no shadow, 6px from the window's edges and 551px wide until resized: the list
  narrows to make room, and another row opens in it. On a phone it fills the page. The island and
  the composer share the `island` radius (16px), the largest in the app.
  Single-email threads fill the panel's full width on the panel's surface; multi-message threads
  render each message as an indented card on an elevated surface (`thread-card`) with a subtle
  border so white HTML emails stay distinct from the panel. Single emails and threads whose
  messages share a normalized subject show one large title with the thread's solid label pills
  beneath it above the message(s); each message's sender row then shows the avatar, name,
  recipients (with the sender's address in the expandable details), and the time at the end with
  no divider below it. Threads with differing subjects keep each message's subject and hairline
  divider inside its header. Single-message actions (Reply, Forward, ⋯) float as a pill at the
  right edge between the sender row and body on hover or focus.
- **An open email's top toolbar stays put while the messages scroll**, for both single emails and
  multi-message threads. It shows the message count (and thread labels when subjects differ) on
  the left (on a phone, Back, previous and next as well) and the thread's actions and Close on the
  right, over a hairline.
- **Buttons in a page.** A page's own bars use bordered buttons (`outline`) or `primary`,
  icon-only ones included; an open email's bar and the composer's are the exceptions. Buttons are
  fully round. The sidebar's rows and its accounts button have 10px corners instead. A phone's
  top bar has 32px tall pills: each view text-only (filled `shell-current` when current), Search a
  filled field (`shell-field`) that searches mail on Enter, the accounts bordered, Compose `primary`,
  and the workspace's mark alone, dimming slightly on hover.
- **Lists scroll to the window's edge**, with 8px above the first date and below the last row. Only
  Settings on a phone scrolls behind the top bar, under `TopFade`.
- **Brand.** The brand is orange (`brand`): sign-in, onboarding and its toasts. A primary
  button is light blue (`primary-button`). `primary` is the accent color: selected and active components, with
  `primary-foreground` text on it. Use it sparingly; most controls are neutral.
- **Inputs stay calm.** Focus shows as a `ring`-colored border only: no glow, no tint.
- **Control sizes.** Buttons and inputs share a size scale: `md` is the default, `lg` the larger
  one. Pick the size the frame shows; don't resize a control with classes.
- **Destructive actions.** `<Button intent="danger">`: filled red with a darker edge. Use it only
  for actions that delete or can't be undone, and say what happens on the button itself.
- **Icons come from Central Icons Filled (`central-icons-filled`).** Every icon is a filled Central
  glyph exported from `@/components/icons/central` under our own `Icon<Name>` (add one there if
  it's missing). Never draw an icon inline, paste SVG paths, or add a one-off icon file; when a
  glyph looks wrong, pick another Central glyph. Where a glyph comes in sizes (`Small`, `Medium`,
  `Large`), use `Medium`, always: it matches the rest of the set. The glyphs come from Central's
  npm packages, never from this repository: copying a glyph's SVG into the repo would publish it,
  which Central's licence forbids.
- **File types a brand owns show its mark.** PDF, Word, Excel and PowerPoint files show their
  brand's icon from svgl (`@ridemountainpig/svgl-react`), in its own colours, wherever a file's
  type is drawn: `FileGlyph` and `FileTile` for files, `AttachmentGlyph` for attachment chips
  (`components/storage/file-glyph.tsx`). Every other type stays a Central glyph. Add a brand mark
  there, never at the call site.
- **Keys.** A shortcut is printed with `Keys` (`components/ui/keys.tsx`, from dorks): one `Kbd`
  chip per key, ⌘ ⇧ ⌥ as glyphs. Never a bare letter or a hand-styled key.
- **Menus.** Every menu item leads with an icon (14px, muted, the label after it); a menu
  without icons is not allowed. A person, workspace or mailbox leads with its avatar instead.
  `SettingsRowMenu` requires an `icon` per item, so a missing one fails the type check.
- **DNS records.** `DnsRecordsTable` (`components/domain/dns-records-table.tsx`), everywhere
  records are shown: one row per record with its Type, Name and Value labelled, a status badge,
  and a copy button on each value. Never a value without its record type.
- **Inset actions.** An action inside a field (submit arrow, clear, reveal) is
  `<Button size="inset">` placed in an `InputGroup`; the group handles position and padding.
- **Balance, measured in ink.** Every UI change follows the `design-balance` skill
  (`.claude/skills/design-balance`): plan each mark's distance from the edges of its own box,
  measure the rendered pixels with its scripts (not element boxes), fix tightness by adding room,
  and keep detail minimal (no restating subtitles, no status lines under fields). Report the
  numbers.
- **Balanced padding.** Equal padding on opposite sides of a container, and the same gap between
  siblings of the same kind. Take spacing from the Tailwind scale.
- **Optical alignment.** Center things where they look centered, not where the math puts them
  (a card sits slightly above the true middle; an icon aligns to the text's cap height). When you
  nudge for optics, leave a short comment saying so.
- **Surfaces.** Lists, card grids, sections, detail panels and page headers follow
  the `surface-patterns` skill (`.claude/skills/surface-patterns`): two type sizes per surface,
  the gap scale, floating rows, one card, and the layout traps it lists.
- **Tactility.** Depth, press and motion follow the `tactile-design` skill
  (`.claude/skills/tactile-design`), layered on the Figma look without restyling it: cards keep
  their subtle border and never take a drop shadow; a primary button is flat (its fill,
  `primary-button`, edge to edge, no highlight); other buttons get their depth from a darker
  edge and an inset top highlight (`--shadow-button`), with no outer drop; overlays use
  `--shadow-overlay`, never a big soft blur; buttons squeeze to `scale(.97)` on native `:active`
  (not React Aria's `pressed`), except menu triggers; menus
  grow from their trigger; motion uses the `ease-out` curve and has a reduced-motion path. The
  skill's colours, wells and grounds don't apply: Figma and the tokens decide the look.
- **Loading.** Data that's on its way renders with `skullet` (`import { Skeleton } from "skullet/react"`),
  never a spinner or a skeleton div. An action in progress is `<Button isPending>`: it dims like a
  disabled button, a spinner takes the icon's place, and a text-only button shimmers its text.
- **Hover and current.** Icons are muted by default and turn `foreground` on hover. The item for the page you're on is _current_ (`isCurrent`,
  which sets `aria-current="page"`): foreground icon and the `accent` fill. "Selected" is for picking items in a list, not for navigation.
- **Weight.** Text is regular weight unless the design shows otherwise.
- **Numbers.** Counts, times and anything that lines up in a column use `tabular-nums`, so digits
  don't shift as values change.
