import { cn } from "cn";
import { lazy, Suspense, type ReactNode } from "react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import type { EmptyFigureName } from "./empty-figure.tsx";

const EmptyFigure = lazy(() =>
  import("./empty-figure.tsx").then((m) => ({ default: m.EmptyFigure })),
);

/**
 * Top to bottom: the figure (208px, 20px above the text), a title, a description only when it
 * helps, an identifier a person may quote (`meta`, meta-sized and selectable), then, 24px below,
 * the actions as small buttons, wrapping onto a second row when they outgrow the column.
 */
export function EmptyState(props: {
  figure: EmptyFigureName;
  title: string;
  description?: string;
  meta?: string;
  children?: ReactNode;
  /** Spacing for a smaller frame than a page (the command menu's list). */
  className?: string;
}) {
  return (
    <Empty className={cn("gap-6 p-8 pb-24", props.className)}>
      <EmptyHeader className="gap-1">
        <EmptyMedia className="mb-5 w-52 [--hairline-plate:var(--color-background)] [&_svg]:pointer-events-auto">
          <Suspense fallback={<div className="aspect-[4/3] w-full" />}>
            <EmptyFigure figure={props.figure} />
          </Suspense>
        </EmptyMedia>
        <EmptyTitle>{props.title}</EmptyTitle>
        {props.description && <EmptyDescription>{props.description}</EmptyDescription>}
        {props.meta && (
          <EmptyDescription className="text-xs tabular-nums select-text">
            {props.meta}
          </EmptyDescription>
        )}
      </EmptyHeader>
      {props.children && (
        <EmptyContent className="flex-row flex-wrap justify-center gap-2">
          {props.children}
        </EmptyContent>
      )}
    </Empty>
  );
}
