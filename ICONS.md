# Icons

The app's icons are Central Icons (`DESIGN.md`). The one set drawn here is the **module marks**
(`apps/web/src/components/icons/modules.tsx`): one icon per module, shown on its tile in the
module strip and on a tab showing one of its pages. Nothing else uses this style.

## Origin

Asked for "like Streamline's Core Flat": flat filled shapes, no outlines, each icon in two tones
of one hue, a light body with its identifying detail in the deep tone. Size, corners and weight
come from where the marks sit: `size-icon` (15px) beside 13px text, on 28px strip tiles whose
corners are `rounded-md`.

## Rules

- Canvas `0 0 15 15`, one unit one CSS pixel. Live area 1–14 on both axes.
- Outer silhouette edges on whole pixels (crisp at 1x); details on the half-pixel grid (crisp at 2x).
- Two flat tones per icon, opaque, from the `mark-<module>` and `mark-<module>-tint` tokens.
  The tint is the body; the deep tone is the part that names the object (an envelope's flap, a
  folder's back and tab, a page's lines, a calendar's header and rings, a microphone's stand). Deep
  parts paint over the body; no opacity, no strokes, no gradients.
- Detail lines are outlined 1.5 strokes with round caps.
- Body corner radius 2 on bodies about 10–13 wide (1.75 on the folder, 1.25 on its tab); a
  capsule is fully round.
- Gaps between a detail and the body it does not overlap: at least 1 (microphone: 1.5 at the sides,
  1.75 below).
- Hues: Mail blue, Drive yellow/orange, Pages green, Calendar red, Meetings pink. A new module takes
  a hue none of these use. The same values serve both themes: the tints stay light enough to hold
  on the dark material.

## Pipeline

Geometry in `paper` + `paperjs-offset`; each icon is a list of `[tone, shape]` layers, back to
front. The files keep only the resulting path data, with a `fill-mark-*` class per layer.

```js
import paper from "paper";
import { PaperOffset } from "paperjs-offset";
import fs from "node:fs";
const { offset, offsetStroke } = PaperOffset;
paper.setup(new paper.Size(15, 15));

const N = 15,
  W = 1.5; // canvas units = display px; detail stroke weight
const rr = (x, y, w, h, r) =>
  new paper.Path.Rectangle({ rectangle: [x, y, w, h], radius: r, insert: false });
const line = (d, w = W) =>
  offsetStroke(new paper.Path({ pathData: d, insert: false }), w / 2, {
    cap: "round",
    join: "round",
    insert: false,
  });
const poly = (pts) => new paper.Path({ segments: pts, closed: true, insert: false });
const round = (shape, r) => offset(offset(shape, -r, { insert: false }), r, { insert: false });
const union = (...s) => s.reduce((a, b) => a.unite(b, { insert: false }));
const d = (item) => item.pathData.replace(/(\d+\.\d{3})\d+/g, "$1");

/** One icon's layers, back to front, each [tone, shape], to its SVG. */
export function toSvg(layers, colors) {
  const paths = layers.map(
    ([tone, item]) => '<path fill="' + colors[tone] + '" d="' + d(item) + '"/>',
  );
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    N +
    '" height="' +
    N +
    '" viewBox="0 0 ' +
    N +
    " " +
    N +
    '" fill="none">' +
    paths.join("") +
    "</svg>"
  );
}
```

## Decisions

- Colour, not `currentColor`: the marks keep their hues in every state (idle tab, hover, current
  tile). The tile or tab around them shows the state.
- No fillable body for a selected state: the style is already filled.
- The calendar's rings merge with its header in the deep tone, as the reference's calendar does.

## Neighbours

Render new marks beside the envelope and the calendar.
