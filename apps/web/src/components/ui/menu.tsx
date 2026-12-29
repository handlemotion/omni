import { CheckIcon, ChevronRightIcon } from "@heroicons/react/20/solid";
import {
  Menu as MenuRoot,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem as MenuItemPrimitive,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator as MenuSeparatorPrimitive,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger as MenuTriggerPrimitive,
} from "@ui-sdk/react/menu";
import { cn } from "cn";
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useRef,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";
import { tv, type VariantProps } from "tailwind-variants";
import {
  dropdownItemStyles,
  DropdownKeyboard,
  dropdownSectionStyles,
  ItemDescription,
  ItemLabel,
} from "./dropdown";
import { useFluidHoverList } from "@/hooks/use-fluid-hover-list";
import { FluidHoverHighlight } from "./fluid-hover-highlight";
import { toSideAlign, type Placement } from "./placement";
import { popupSurface } from "./popover";
import { useSteadyTrigger } from "./steady-trigger";

type Key = string;

interface MenuState {
  selectionMode: "none" | "single" | "multiple";
  selected: Set<Key>;
  onAction?: (key: Key) => void;
  onSelectionChange?: (keys: Set<Key>) => void;
  actions: Map<Key, () => void>;
}

const MenuStateContext = createContext<MenuState>({
  selectionMode: "none",
  selected: new Set(),
  actions: new Map(),
});
const SubmenuContext = createContext(false);
const AfterCloseContext = createContext<(change: () => void) => void>((change) => change());

export interface MenuTriggerProps {
  isOpen?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The trigger element first, then its `<Menu>`. */
  children: ReactNode;
}

/**
 * The first child becomes the trigger through `render`, so it must forward its props and ref to
 * its DOM element (our `Button` and `TooltipTrigger` do).
 */
export function MenuTrigger({ isOpen, defaultOpen, onOpenChange, children }: MenuTriggerProps) {
  const [trigger, ...rest] = Children.toArray(children);
  const steady = useSteadyTrigger();
  return (
    <MenuRoot
      open={isOpen}
      defaultOpen={defaultOpen}
      onOpenChange={(open) => {
        steady.onOpenChange(open);
        onOpenChange?.(open);
      }}
      onOpenChangeComplete={steady.onOpenChangeComplete}
    >
      <MenuTriggerPrimitive
        ref={steady.ref as React.Ref<HTMLButtonElement>}
        render={trigger as ReactElement<Record<string, unknown>>}
      />
      <AfterCloseContext.Provider value={steady.afterClose}>{rest}</AfterCloseContext.Provider>
    </MenuRoot>
  );
}

export interface MenuProps<T> {
  placement?: Placement;
  popover?: {
    className?: string;
    offset?: number;
    /** Shift along the trigger's edge, as `offset` shifts away from it. */
    alignOffset?: number;
    placement?: Placement;
    /** Room kept from the window's edges (16px). Less for a trigger that sits closer. */
    collisionPadding?: number;
    /** What the menu lines up with and takes `--anchor-width` from, in place of its trigger. */
    anchor?: ComponentProps<typeof MenuContent>["anchor"];
    /** Where the menu is placed in the page, in place of beside its trigger (`document.body`). */
    container?: ComponentProps<typeof MenuContent>["container"];
  };
  className?: string;
  "aria-label"?: string;
  /** With a function as children, renders one item per entry (keyed by its `id`). */
  items?: Iterable<T>;
  children?: ReactNode | ((item: T) => ReactNode);
  onAction?: (key: Key) => void;
  selectionMode?: "none" | "single" | "multiple";
  selectedKeys?: Iterable<Key>;
  onSelectionChange?: (keys: Set<Key>) => void;
  /** Shown in place of the items when there are none. */
  renderEmptyState?: () => ReactNode;
}

export const menuStyles = tv({
  base: "grid max-h-[inherit] grid-cols-[auto_minmax(0,1fr)] gap-y-0 overflow-x-hidden overflow-y-auto overscroll-contain p-1 outline-hidden [&>[data-slot=menu-section]+[data-slot=menu-section]:not([class*='mt-']):not([class*='my-'])]:mt-3",
});

const MENU_ITEM_SELECTOR = "[role='menuitem'], [role='menuitemradio'], [role='menuitemcheckbox']";

const MENU_WIDTH = "w-max min-w-44 max-w-60";

function positionProps(
  nested: boolean,
  popover: MenuProps<object>["popover"],
  placement: Placement | undefined,
) {
  return {
    ...(nested ? {} : toSideAlign(popover?.placement ?? placement ?? "bottom start")),
    sideOffset: popover?.offset ?? 6,
    alignOffset: popover?.alignOffset ?? 0,
    collisionPadding: popover?.collisionPadding ?? 16,
    ...(popover?.anchor ? { anchor: popover.anchor } : {}),
    ...(popover?.container ? { container: popover.container } : {}),
  };
}

const ON_GRID = "col-span-full grid grid-cols-subgrid";

export function Menu<T extends { id?: Key }>({
  className,
  placement,
  popover,
  items,
  children,
  onAction,
  selectionMode = "none",
  selectedKeys,
  onSelectionChange,
  renderEmptyState,
  ...props
}: MenuProps<T>) {
  const nested = useContext(SubmenuContext);
  const afterClose = useContext(AfterCloseContext);
  const actions = useRef(new Map<Key, () => void>()).current;
  const selected = new Set(selectedKeys ?? []);
  const hover = useFluidHoverList({
    itemSelector: MENU_ITEM_SELECTOR,
    highlightedSelector: "[data-highlighted]",
    heldSelector: "[data-open]",
  });
  const rows =
    typeof children === "function"
      ? [...(items ?? [])].map((item, i) => (
          <MenuKey key={item.id ?? i}>{(children as (item: T) => ReactNode)(item)}</MenuKey>
        ))
      : children;
  const empty = Children.count(rows) === 0;
  const Content = nested ? MenuSubContent : MenuContent;
  return (
    <MenuStateContext.Provider
      value={{ selectionMode, selected, onAction, onSelectionChange, actions }}
    >
      <Content
        {...positionProps(nested, popover, placement)}
        className={cn("fixed", MENU_WIDTH, popupSurface, "overflow-hidden", popover?.className)}
        aria-label={props["aria-label"]}
      >
        <div className="relative flex max-h-[inherit] min-h-0 flex-col" {...hover.containerProps}>
          <FluidHoverHighlight
            {...hover.highlightProps}
            className={
              hover.activeElement?.dataset.intent === "danger" ? "bg-danger-subtle" : "bg-accent"
            }
          />
          <div data-slot="menu-list" className={menuStyles({ className })}>
            {empty && renderEmptyState ? (
              <div className="col-span-full">{renderEmptyState()}</div>
            ) : selectionMode === "single" ? (
              <MenuRadioGroup
                className={ON_GRID}
                value={[...selected][0] ?? null}
                onValueChange={(key) =>
                  afterClose(() => {
                    onSelectionChange?.(new Set([key]));
                    actions.get(key)?.();
                  })
                }
              >
                {rows}
              </MenuRadioGroup>
            ) : (
              rows
            )}
          </div>
        </div>
      </Content>
    </MenuStateContext.Provider>
  );
}

function MenuKey({ children }: { children: ReactNode }) {
  return children;
}

export interface MenuItemProps extends VariantProps<typeof dropdownItemStyles> {
  /** Identifies the item to the menu's `onAction` and selection. */
  id?: Key;
  /** The text typeahead matches, when the content isn't plain text. */
  textValue?: string;
  onAction?: () => void;
  isDisabled?: boolean;
  className?: string;
  children?: ReactNode;
}

const ITEM_END = "pe-8";

const FLUID_ACTIVE_DEFAULT = [
  "data-fluid-hover-active:text-accent-foreground",
  "data-fluid-hover-active:*:data-[slot=keyboard]:text-accent-foreground",
  "data-fluid-hover-active:[&_svg:not([class*='text-'])]:text-accent-foreground",
  "data-fluid-hover-active:[&_.text-muted-foreground]:text-accent-foreground/80",
  "data-fluid-hover-active:*:[[slot=description]]:text-accent-foreground",
  "data-fluid-hover-active:*:[[slot=label]]:text-accent-foreground",
  "forced-colors:data-fluid-hover-active:bg-[Highlight] forced-colors:data-fluid-hover-active:text-[HighlightText]",
].join(" ");

const FLUID_ACTIVE_DANGER = [
  "data-fluid-hover-active:text-danger-subtle-foreground",
  "data-fluid-hover-active:*:data-[slot=keyboard]:text-danger-subtle-foreground",
  "data-fluid-hover-active:[&_svg:not([class*='text-'])]:text-danger-subtle-foreground",
  "data-fluid-hover-active:*:[[slot=description]]:text-danger-subtle-foreground",
  "data-fluid-hover-active:*:[[slot=label]]:text-danger-subtle-foreground",
  "forced-colors:data-fluid-hover-active:text-[Mark]",
].join(" ");

const FLUID_ACTIVE_WARNING = [
  "data-fluid-hover-active:text-warning-subtle-foreground",
  "data-fluid-hover-active:*:data-[slot=keyboard]:text-warning-subtle-foreground",
  "data-fluid-hover-active:[&_svg:not([class*='text-'])]:text-warning-subtle-foreground",
  "data-fluid-hover-active:*:[[slot=description]]:text-warning-subtle-foreground",
  "data-fluid-hover-active:*:[[slot=label]]:text-warning-subtle-foreground",
].join(" ");

function fluidActiveStyles(intent: MenuItemProps["intent"]) {
  if (intent === "danger") return FLUID_ACTIVE_DANGER;
  if (intent === "warning") return FLUID_ACTIVE_WARNING;
  return FLUID_ACTIVE_DEFAULT;
}

export function MenuItem({
  className,
  intent,
  children,
  id,
  textValue,
  onAction,
  isDisabled,
}: MenuItemProps) {
  const menu = useContext(MenuStateContext);
  const key = id ?? textValue ?? "";
  const label = textValue || (typeof children === "string" ? children : undefined);
  const content = (
    <>
      {typeof children === "string" ? <MenuLabel>{children}</MenuLabel> : children}
      {menu.selectionMode !== "none" && (
        <MenuItemIndicator
          render={
            <CheckIcon
              data-slot="check-indicator"
              className="absolute end-2.5 top-1/2 size-3.5 -translate-y-1/2 text-foreground"
            />
          }
        />
      )}
    </>
  );
  const shared = {
    label,
    disabled: isDisabled,
    "data-intent": intent,
    className: (state: { highlighted: boolean; disabled: boolean; checked?: boolean }) =>
      dropdownItemStyles({
        intent,
        isFocused: false,
        isDisabled: state.disabled,
        isSelected: state.checked,
        className: cn(
          "bg-transparent focus:bg-transparent hover:bg-transparent",
          fluidActiveStyles(intent),
          ITEM_END,
          className,
        ),
      }),
  };

  if (menu.selectionMode === "single") {
    if (onAction) menu.actions.set(key, onAction);
    else menu.actions.set(key, () => menu.onAction?.(key));
    return (
      <MenuRadioItem value={key} closeOnSelect {...shared}>
        {content}
      </MenuRadioItem>
    );
  }
  if (menu.selectionMode === "multiple") {
    return (
      <MenuCheckboxItem
        value={key}
        checked={menu.selected.has(key)}
        closeOnSelect={false}
        onCheckedChange={(checked) => {
          const next = new Set(menu.selected);
          if (checked) next.add(key);
          else next.delete(key);
          menu.onSelectionChange?.(next);
          onAction?.();
        }}
        {...shared}
      >
        {content}
      </MenuCheckboxItem>
    );
  }
  return (
    <MenuItemPrimitive
      value={key}
      destructive={intent === "danger"}
      onSelect={() => {
        onAction?.();
        menu.onAction?.(key);
      }}
      {...shared}
    >
      {content}
    </MenuItemPrimitive>
  );
}

export interface MenuSubMenuProps {
  /** A `MenuItem` (the row that opens it) first, then its `<Menu>`. */
  children: ReactNode;
  delay?: number;
}

export function MenuSubMenu({ children, delay }: MenuSubMenuProps) {
  const [item, ...rest] = Children.toArray(children);
  const row = isValidElement<MenuItemProps>(item) ? item.props : {};
  return (
    <MenuSub delay={delay}>
      <MenuSubTrigger
        disabled={row.isDisabled}
        className={dropdownItemStyles({
          intent: row.intent,
          className: cn(
            "bg-transparent focus:bg-transparent hover:bg-transparent",
            fluidActiveStyles(row.intent),
            "data-open:text-accent-foreground data-open:*:[.text-muted-foreground]:text-accent-foreground data-open:*:[svg]:text-accent-foreground",
            ITEM_END,
            row.className,
          ),
        })}
      >
        {row.children}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 end-1.5 flex items-center"
        >
          <ChevronRightIcon
            data-slot="chevron"
            className="size-4 text-muted-foreground group-data-fluid-hover-active:text-accent-foreground group-data-open:text-accent-foreground"
          />
        </span>
      </MenuSubTrigger>
      <SubmenuContext.Provider value={true}>{rest}</SubmenuContext.Provider>
    </MenuSub>
  );
}

export interface MenuHeaderProps extends React.ComponentProps<"div"> {
  separator?: boolean;
}

export function MenuHeader({ className, separator = false, ...props }: MenuHeaderProps) {
  return (
    <div
      className={cn(
        "col-span-full px-2.5 py-2 text-base sm:text-sm",
        separator && "-mx-1 border-b sm:px-3 sm:pb-2.5",
        className,
      )}
      {...props}
    />
  );
}

const { section, header } = dropdownSectionStyles();

export interface MenuSectionProps {
  label?: string;
  /** Spacing and alignment for the label, which belongs to the rows below it. */
  labelClassName?: string;
  className?: string;
  children?: ReactNode;
}

export function MenuSection({ className, labelClassName, label, children }: MenuSectionProps) {
  return (
    <MenuGroup data-slot="menu-section" className={section({ className })}>
      {label && (
        <MenuGroupLabel className={header({ className: labelClassName })}>{label}</MenuGroupLabel>
      )}
      {children}
    </MenuGroup>
  );
}

/** Inset hairline dividing groups inside the menu's `p-1` frame. */
export function MenuSeparator({ className }: { className?: string }) {
  return (
    <MenuSeparatorPrimitive className={cn("col-span-full -mx-1 my-1 h-px bg-border", className)} />
  );
}
export const MenuShortcut = DropdownKeyboard;
/** A row's label: one line, truncated once the menu reaches its max width. */
export function MenuLabel({ className, ...props }: React.ComponentProps<typeof ItemLabel>) {
  return <ItemLabel className={cn("truncate", className)} {...props} />;
}
export const MenuDescription = ItemDescription;
