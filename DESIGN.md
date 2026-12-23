# Wok design

Read this before you design or build any UI. It says where the design system lives and how to use
it. It holds no values: colors, sizes, and radii live in code, so they cannot drift from here.

## Sources of truth

| What               | Where                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The designs        | Figma, file [Wok](https://www.figma.com/design/TdBkazABvzieUn4TYp5wQk/Wok). Implement from it; when code and Figma disagree, ask.                                   |
| Tokens             | `apps/web/src/styles.css`. Raw values in `:root` (dark ones in its `prefers-color-scheme: dark` block), exposed to Tailwind as semantic classes in `@theme inline`. |
| Primitives         | `apps/web/src/components/ui/`: Intent UI components (React Aria + Tailwind), adapted to our tokens. Added with the shadcn CLI.                                      |
| Icons              | `apps/web/src/components/icons/`: the app's own marks (sign-in arrow, dashed log out, the modules' marks in `modules.tsx`, drawn to `ICONS.md`), nothing else.      |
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
  cards, sidebars. Menus and popovers are solid `overlay` (white in light, a step above the card in dark).
- **The shell is a grey frame around a white island.** A 44px title bar runs across the
  window's top and a module rail down its left, both on the window's material (`shell`: a solid
  grey, the same in a browser and the desktop app, never see-through). Under the bar
  and right of the rail, one white island (`background`) holds the module's nav, the page and a
  page's right panel, edge to edge and parted only by 1px hairlines in `border`; its top-left
  corner is rounded and a hairline runs along its top. The title bar holds the workspace
  switcher, then Notifications (a drawer at the island's left, exactly its height); Search is a row in
  every module's nav. The
  rail holds one tile per module, its own mark, the shown one on a white tile, and at its foot the
  teammates over Settings (`ModuleRail`, `components/shell/module-rail.tsx`). Hovers and the current tile on
  the material use `shell-hover` and `shell-current`; rows inside the island use the
  sidebar's own accent. A page fills the island's height (`--shell-height`), never `h-svh`.
  A page's own title row (the mail list's, Drive's, Calendar's, Settings') is plain
  `background` with no line under it. A right panel's header (a file's, an event's) is `BAR`: white like the island,
  with a hairline under it. A page's right panel goes in `ShellPanel`
  (`components/shell/shell-panel.tsx`). A column's resize grip (`ResizeGrip`) is a small pill
  floating just left of the hairline beside it, shown on hover, focus and drag; the hairline
  never changes. Rows, cards, pills, buttons and inputs inside a surface keep their rounding.
  The desktop app and a browser draw the same shell, with no tab row.
- **One top row.** The title bar is 44px; under it, the island's first row (the nav's first
  item, the page's header and a right panel's header) is level.
- **A module's nav opens with its name**, as plain text level with the page's title. Calendar's
  opens with its month instead, and on a phone the switcher names the module.
- **An open email fills the page.** It takes the list's place at any width, never a panel beside
  it; back returns to the list where it was left.
  The subject and the emails share one 768px column, centred on the page. Each email, and the
  reply, is its own island: a bordered card, 12px apart, with no dividers. Its header
  is the sender's picture, name and address over the recipients, with Reply, Forward, ⋯ and the time at the end.
- **An open email's header is two rows, with no line under them.** The bar, in bare icons: back, previous and next on
  the left, what to do with the thread on the right. Under it, the subject in full (two lines at
  most) and the thread's labels. It stays put while the messages scroll.
- **Buttons in a page.** A page's own bars (a module's header, a panel's header) use bordered
  buttons (`outline`) or `primary`, icon-only ones included; an open email's bar is the exception. A bare icon (`plain`, `ghost`) is
  for the outer shell and the rails only.
- **Brand.** The brand is orange (`brand`): sign-in, onboarding and its toasts. A primary
  button is light blue (`primary-button`). `primary` is the accent color: selected and active components, with
  `primary-foreground` text on it. Use it sparingly; most controls are neutral.
- **Inputs stay calm.** Focus shows as a `ring`-colored border only: no glow, no tint.
- **Control sizes.** Buttons and inputs share a size scale: `md` is the default, `lg` the larger
  one. Pick the size the frame shows; don't resize a control with classes.
- **Destructive actions.** `<Button intent="danger">`: filled red with a darker edge. Use it only
  for actions that delete or can't be undone, and say what happens on the button itself.
- **Icons come from Central Icons.** Except the module marks above, every icon is a Central glyph exported from
  `@/components/icons/central` under our own `Icon<Name>` (add one there if it's missing). Never
  draw an icon inline, paste SVG paths, or add a one-off icon file; when a glyph looks wrong, pick
  another Central glyph. Where a glyph comes in sizes (`Small`, `Medium`, `Large`), use `Medium`,
  always: it matches the rest of the set. The glyphs come from Central's npm packages, never from
  this repository: copying a glyph's SVG into the repo would publish it, which Central's licence
  forbids.
- **Module marks.** A module itself (its tile in the module strip, a tab showing one of its pages)
  is drawn with its mark: the app's own flat two-tone icon in the module's colours
  (`components/icons/modules.tsx`, the `mark-*` tokens), at `size-icon`, in colour whatever the
  state. Draw a new module's mark to `ICONS.md`. They are for modules only; every other icon is
  Central.
- **Line glyphs in the sidebar.** Sidebar rows (each module's places, lists and trees, Drive's
  folders and Favorites included) and the rows of the menu the sidebar's New opens use Central's
  outlined glyphs (`central-icons-outlined`), at `size-icon`, in the row's text colour, as every
  other icon is. Filled glyphs (`Icon<Name>Filled`) are for a few marked states only.
- **File types a brand owns show its mark.** PDF, Word, Excel and PowerPoint files show their
  brand's icon from svgl (`@ridemountainpig/svgl-react`), in its own colours, wherever a file's
  type is drawn: `FileGlyph` and `FileTile` for files, `AttachmentGlyph` for attachment chips
  (`components/storage/file-glyph.tsx`). Every other type stays a Central glyph. Add a brand mark
  there, never at the call site. The one exception is the sidebar: its file and folder rows take
  the type's line glyph (`SidebarGlyph`), no brand marks.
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
- **Surfaces.** Lists, card grids, sections, sidebar trees, detail panels and page headers follow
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
