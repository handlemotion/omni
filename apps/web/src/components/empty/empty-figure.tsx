import { Cabinet, Dish, Drawer, Exploded, Loupe, Padlock, Plug } from "@lucasmarkes/hairline/react";

const FIGURES = {
  cabinet: Cabinet,
  dish: Dish,
  drawer: Drawer,
  exploded: Exploded,
  loupe: Loupe,
  padlock: Padlock,
  plug: Plug,
};

export type EmptyFigureName = keyof typeof FIGURES;

export function EmptyFigure({ figure }: { figure: EmptyFigureName }) {
  const Figure = FIGURES[figure];
  return <Figure aria-hidden className="w-full" />;
}
