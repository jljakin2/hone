"use client";

import { ArrowDownUpIcon, ArrowUpDownIcon, ChevronRightIcon, Columns3Icon, LayoutGridIcon, LayoutListIcon, ListFilterIcon, Rows3Icon, SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { isEditable } from "@/components/inbox/editable";
import { BarStatus } from "@/components/shell/bar-status";
import { Found } from "@/components/shell/count";
import { EmptyAction } from "@/components/shell/list-empty";
import { useMenu } from "@/components/shell/menu";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuValue,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { hideColumns, showAsCards, useCards, useHiddenColumns } from "@/components/shell/use-columns";
import { cardsValue, type TableColumn } from "@/lib/list-columns";
import { listHref, type ListQuery, reversed } from "@/lib/list-query";

export type { ListQuery };

export type Choice = { value: string; label: string; count?: number };

/** One filter: a name, and the choices under it. A long list of choices can be typed into. */
export type ListFilter = { key: string; label: string; choices: Choice[]; searchable?: boolean };

/** A choice of one among a few, kept in the address under `key`. The first choice is the one an address without it means. */
export type ListChoice = { key: string; label: string; choices: Choice[] };

// The search field of the list on screen. Next keeps pages the writer has left
// in the document, hidden; React runs their effects' cleanup while they are
// hidden, so only the list on screen holds this.
let focusField: (() => void) | null = null;
// The search field of the list on screen, emptied with its query.
let emptyField: (() => void) | null = null;

/**
 * "Clear search", after a list's "Nothing matches" line: the field and the
 * query are emptied together and the cursor is left in the field, as the
 * field's own cross does.
 */
export function ClearSearch() {
  return <EmptyAction onClick={() => emptyField?.()}>Clear search</EmptyAction>;
}

/** Puts the cursor in the search field of the list on screen. False when there is none. */
export function focusListSearch() {
  focusField?.();
  return focusField !== null;
}

// In a bar short of room, out of the way of what the bar says (a delete's Undo) until that is gone.
const yields = "@max-[46rem]/bar:group-has-data-said/bar:hidden";

/**
 * The page's views, as tabs at the start of the bar: the ways of looking
 * at the list. Each is a link, so a view has
 * an address. On a phone they are in the page's menu.
 */
export function ListViews({
  path,
  query,
  views,
  onChange,
}: {
  path: string;
  query: ListQuery;
  views: ListChoice;
  /** For a list kept in the browser: called in place of going to the view's address. */
  onChange?: (query: ListQuery) => void;
}) {
  const current = query[views.key] ?? "";
  return (
    <nav aria-label={views.label} className={cn("flex shrink-0 items-center gap-step-1 max-md:hidden", yields)}>
      {views.choices.map((view, at) => {
        const here = at === 0 ? !current : current === view.value;
        const change = { [views.key]: at === 0 ? undefined : view.value };
        return onChange ? (
          <Button key={view.value} type="button" variant="tab" size="bar" aria-pressed={here} onClick={() => onChange({ ...query, ...change })}>
            {view.label}
          </Button>
        ) : (
          <Link
            key={view.value}
            href={listHref(path, query, change)}
            aria-current={here ? "page" : undefined}
            className={buttonVariants({ variant: "tab", size: "bar" })}
          >
            {view.label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * The right side of a list's bar: what the list is narrowed to, each with a
 * way to take it off, then search that narrows the list as it is typed in,
 * the one Display menu that groups, sorts and filters it (decision 0060), and
 * the page's one action. On a phone search is an icon that opens over the
 * bar, and the views are in the Display menu too.
 */
export function ListControls({
  path,
  query,
  search,
  filters = [],
  group,
  sort,
  views,
  columns,
  cards,
  focusSearch = false,
  found,
  onChange,
  children,
}: {
  /** How many the list shows of how many it holds, said beside the search once the list is narrowed. */
  found?: { shown: number; all: number };
  path: string;
  query: ListQuery;
  /** For a list kept in the browser: called with the whole query in place of going to its address. */
  onChange?: (query: ListQuery) => void;
  /** What the search field is called: "Search primitives". */
  search?: string;
  filters?: ListFilter[];
  /** What the list is grouped by. */
  group?: ListChoice;
  sort?: ListChoice;
  /** The page's views, for the menu on a phone. */
  views?: ListChoice;
  /** The columns of the list's table, to hide and show, and the name they are remembered under. */
  columns?: { list: string; columns: TableColumn[] };
  /** The list can be seen as cards too. The choice is remembered under its columns' name. */
  cards?: boolean;
  /** Arrived by Search: start with the cursor in the field. */
  focusSearch?: boolean;
  /** The page's one primary action. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(query.q ?? "");
  const [searching, setSearching] = useState(false);
  const typed = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The list stays as it is until the narrowed one arrives, so typing never empties the page.
  const go = (change: ListQuery) =>
    onChange
      ? onChange({ ...query, ...change })
      : startTransition(() => router.replace(listHref(path, query, change), { scroll: false }));

  const narrowed = Boolean(query.q) || filters.some((filter) => query[filter.key]);
  const set = filters.flatMap((filter) => {
    const choice = filter.choices.find((one) => one.value === query[filter.key]);
    return choice ? [{ filter, choice }] : [];
  });
  // One Reset puts back everything the bar changed: the search, the filters, the groups and the order.
  const clear = () => {
    clearTimeout(typed.current);
    setText("");
    go({
      q: undefined,
      ...Object.fromEntries(filters.map((filter) => [filter.key, undefined])),
      ...(sort ? { [sort.key]: undefined, order: undefined } : {}),
      ...(group ? { [group.key]: undefined } : {}),
    });
  };
  const count = found && narrowed && <Found {...found} />;
  const countClass = "px-step-1 text-caption whitespace-nowrap text-muted-foreground tabular-nums";

  function type(next: string) {
    setText(next);
    clearTimeout(typed.current);
    // A list in the browser narrows on the key; one on the server, once the typing pauses.
    if (onChange) go({ q: next.trim() || undefined });
    else typed.current = setTimeout(() => go({ q: next.trim() || undefined }), 150);
  }

  useEffect(() => () => clearTimeout(typed.current), []);

  useEffect(() => {
    if (!search) return;
    const empty = () => {
      type("");
      focusField?.();
    };
    emptyField = empty;
    return () => {
      if (emptyField === empty) emptyField = null;
    };
  });

  // Runs again when a kept page comes back on screen, which autoFocus would not.
  useEffect(() => {
    if (!search) return;
    const focus = () => {
      setSearching(true);
      field.current?.focus();
      // The field is hidden on a phone until then.
      requestAnimationFrame(() => field.current?.focus());
    };
    focusField = focus;
    if (focusSearch) focus();
    // "/" from anywhere on the page but a field.
    const press = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      if (isEditable(event.target) || document.querySelector('[role="dialog"], [role="menu"]')) return;
      if (!field.current?.closest("[data-page-bar]")?.checkVisibility()) return;
      event.preventDefault();
      focus();
    };
    window.addEventListener("keydown", press);
    return () => {
      if (focusField === focus) focusField = null;
      window.removeEventListener("keydown", press);
    };
  }, [focusSearch, search]);

  return (
    <>
      {/* What the list is narrowed to grows rightward into the bar's free middle, so setting a filter moves nothing else. */}
      {set.length > 0 && (
        <div className="ms-step-2 flex min-w-0 items-center gap-step-1 overflow-hidden max-md:hidden @max-[46rem]/bar:hidden">
          {set.map(({ filter, choice }) => (
            <Button
              key={filter.key}
              type="button"
              variant="bar"
              size="bar"
              data-set=""
              aria-label={`Stop filtering by ${filter.label.toLowerCase()}: ${choice.label}`}
              onClick={() => go({ [filter.key]: undefined })}
              className="min-w-0 shrink"
            >
              <span className="max-w-32 truncate">{choice.label}</span>
              <XIcon aria-hidden="true" />
            </Button>
          ))}
        </div>
      )}
      <BarStatus />
      {/* Whole or not there: a bar too short for it leaves it out. */}
      {count && (
        <span aria-live="polite" data-found="" className={cn(countClass, "order-2 shrink-0 max-md:hidden @max-[46rem]/bar:hidden")}>
          {count}
        </span>
      )}
      <div className="order-2 flex min-w-0 shrink-0 items-center gap-step-1">
      {search && (
        <>
          <form
            role="search"
            data-searching={searching || undefined}
            className="relative max-md:hidden max-md:data-searching:absolute max-md:data-searching:inset-0 max-md:data-searching:z-20 max-md:data-searching:flex max-md:data-searching:items-center max-md:data-searching:gap-step-1 max-md:data-searching:bg-background max-md:data-searching:px-step-2"
            onSubmit={(event) => {
              event.preventDefault();
              clearTimeout(typed.current);
              go({ q: text.trim() || undefined });
            }}
          >
            <SearchIcon
              aria-hidden="true"
              strokeWidth={1.5}
              className="pointer-events-none absolute start-step-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground max-md:start-step-4"
            />
            <Input
              ref={field}
              variant="search"
              type="search"
              name="q"
              aria-label={search}
              placeholder="Search"
              value={text}
              autoComplete="off"
              onChange={(event) => type(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  if (text) type("");
                  else {
                    event.currentTarget.blur();
                    setSearching(false);
                  }
                } else if (event.key === "ArrowDown") {
                  const first = event.currentTarget
                    .closest("[data-page-bar]")
                    ?.parentElement?.querySelector<HTMLElement>("[data-page-body] a[data-row-link]");
                  if (first) {
                    event.preventDefault();
                    first.focus();
                  }
                }
              }}
              className="peer flex-1 md:w-36"
            />
            {text ? (
              <Button
                type="button"
                variant="muted"
                size="icon-xs"
                thumb
                aria-label="Clear search"
                onClick={() => {
                  type("");
                  field.current?.focus();
                }}
                className="absolute end-step-1 top-1/2 -translate-y-1/2 max-md:relative max-md:end-0 max-md:top-0 max-md:translate-y-0"
              >
                <XIcon aria-hidden="true" strokeWidth={1.5} className="size-4" />
              </Button>
            ) : (
              <Kbd aria-hidden="true" className="absolute end-step-2 top-1/2 -translate-y-1/2 peer-focus:hidden max-md:hidden">
                /
              </Kbd>
            )}
            {count && (
              <span aria-live="polite" data-found="" className={cn(countClass, "shrink-0 md:hidden")}>
                {count}
              </span>
            )}
            <Button
              type="button"
              variant="ghost"
              size="tap"
              className="md:hidden"
              onClick={() => setSearching(false)}
            >
              Done
            </Button>
          </form>
          <Button
            type="button"
            variant="muted"
            size="icon-bar"
            aria-label={search}
            aria-pressed={Boolean(query.q)}
            className="md:hidden"
            onClick={() => {
              setSearching(true);
              requestAnimationFrame(() => field.current?.focus());
            }}
          >
            <SearchIcon aria-hidden="true" strokeWidth={1.5} />
          </Button>
        </>
      )}

      {(filters.length > 0 || group || sort || views || columns) && (
        <DisplayMenu
          query={query}
          views={views}
          group={group}
          sort={sort}
          columns={columns}
          cards={cards}
          filters={filters}
          narrowed={set.length > 0}
          onChange={go}
          onReset={narrowed || (sort && query.order) || [group, sort].some((choice) => choice && query[choice.key]) ? clear : undefined}
        />
      )}
      {children}
      </div>
    </>
  );
}

/**
 * How the list is shown, in one menu on every list: what it is grouped by,
 * its order, and what it is narrowed to (Linear's display menu). A filter
 * with a long list of choices, such as every tag, opens a list to type into.
 */
export function DisplayMenu({
  query,
  views,
  group,
  sort,
  columns,
  cards = false,
  filters = [],
  narrowed = false,
  onChange,
  onReset,
}: {
  query: ListQuery;
  views?: ListChoice;
  group?: ListChoice;
  sort?: ListChoice;
  columns?: { list: string; columns: TableColumn[] };
  cards?: boolean;
  filters?: ListFilter[];
  /** Whether a filter is set, which a dot says where the bar has no room to name it. */
  narrowed?: boolean;
  onChange: (change: ListQuery) => void;
  /** Puts everything back as it was. Left out when nothing has been changed. */
  onReset?: () => void;
}) {
  const menu = useMenu();
  const asCards = useCards(cards ? columns?.list : undefined);
  const button = useRef<HTMLButtonElement>(null);
  // The filter whose list to type into is open.
  const [searching, setSearching] = useState<string | null>(null);
  const choice = (one: ListChoice, icon: React.ReactNode, className?: string) => (
    <ChoiceSub
      icon={icon}
      choice={one}
      value={query[one.key] ?? one.choices[0].value}
      onChange={(value) => onChange({ [one.key]: value === one.choices[0].value ? undefined : value, ...(one === sort ? { order: undefined } : {}) })}
      className={className}
    />
  );
  return (
    <>
      <DropdownMenu open={menu.open} onOpenChange={menu.setOpen} onOpenChangeComplete={(open) => !open && menu.settle()}>
        <DropdownMenuTrigger render={<Button ref={button} variant="bar" size="bar-panel" aria-label="Display" className="relative" />}>
          <SlidersHorizontalIcon aria-hidden="true" strokeWidth={1.5} />
          <span className="max-md:hidden @max-[46rem]/bar:hidden">Display</span>
          {narrowed && <span aria-hidden="true" className="absolute end-step-2 top-step-2 size-1.5 rounded-full bg-foreground md:@min-[46rem]/bar:hidden" />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {(views || group || sort || columns) && (
            <DropdownMenuGroup>
              {/* On a computer the views are tabs in the bar. */}
              {views && choice(views, <LayoutListIcon aria-hidden="true" />, "md:hidden")}
              {cards && columns && <ViewSub list={columns.list} cards={asCards} />}
              {group && choice(group, <Rows3Icon aria-hidden="true" />)}
              {sort && choice(sort, <ArrowDownUpIcon aria-hidden="true" />)}
              {sort && (
                <DropdownMenuCheckboxItem checked={query.order === reversed} onCheckedChange={(on) => onChange({ order: on ? reversed : undefined })}>
                  <ArrowUpDownIcon aria-hidden="true" />
                  Reverse the order
                </DropdownMenuCheckboxItem>
              )}
              {columns && !asCards && <ColumnsSub {...columns} />}
            </DropdownMenuGroup>
          )}
          {filters.length > 0 && (
            <>
              {(group || sort || columns) && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                <DropdownMenuLabel>Filter</DropdownMenuLabel>
                {filters.map((filter) => {
                  const any = `Any ${filter.label.toLowerCase()}`;
                  return filter.searchable ? (
                    <DropdownMenuItem key={filter.key} onClick={() => menu.pick(() => setSearching(filter.key))}>
                      <ListFilterIcon aria-hidden="true" />
                      {filter.label}
                      <DropdownMenuValue>{filter.choices.find((one) => one.value === query[filter.key])?.label ?? any}</DropdownMenuValue>
                      <ChevronRightIcon aria-hidden="true" />
                    </DropdownMenuItem>
                  ) : (
                    <ChoiceSub
                      key={filter.key}
                      icon={<ListFilterIcon aria-hidden="true" />}
                      choice={{ ...filter, choices: [{ value: "", label: any }, ...filter.choices] }}
                      value={query[filter.key] ?? ""}
                      onChange={(value) => onChange({ [filter.key]: value || undefined })}
                    />
                  );
                })}
              </DropdownMenuGroup>
            </>
          )}
          {onReset && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={onReset}>
                  <XIcon aria-hidden="true" />
                  Reset
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {filters
        .filter((filter) => filter.searchable)
        .map((filter) => (
          <FilterCombobox
            key={filter.key}
            filter={filter}
            value={query[filter.key]}
            anchor={button}
            open={searching === filter.key}
            onOpenChange={(open) => setSearching(open ? filter.key : null)}
            onChange={(value) => onChange({ [filter.key]: value })}
          />
        ))}
    </>
  );
}

const viewChoice: ListChoice = {
  key: "view",
  label: "View",
  choices: [
    { value: "table", label: "Table" },
    { value: cardsValue, label: "Cards" },
  ],
};

/** Whether the list is a table or cards, remembered for the list. Cards show words, which the server sends only for them. */
function ViewSub({ list, cards }: { list: string; cards: boolean }) {
  const router = useRouter();
  return (
    <ChoiceSub
      icon={<LayoutGridIcon aria-hidden="true" />}
      choice={viewChoice}
      value={cards ? cardsValue : "table"}
      onChange={(value) => {
        showAsCards(list, value === cardsValue);
        router.refresh();
      }}
    />
  );
}

/** A table's columns, each to hide or show, remembered for the list. The title is always there, and is not among them. */
function ColumnsSub({ list, columns }: { list: string; columns: TableColumn[] }) {
  const hidden = useHiddenColumns(list);
  const shown = columns.filter((column) => !hidden.includes(column.id)).length;
  return (
    <DropdownMenuSub>
      {/* A phone's rows have no columns, but the line under each title leaves out the same ones. */}
      <DropdownMenuSubTrigger>
        <Columns3Icon aria-hidden="true" />
        Columns
        <DropdownMenuValue>{shown === columns.length ? "All" : `${shown} of ${columns.length}`}</DropdownMenuValue>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuGroup>
          <DropdownMenuLabel>Columns</DropdownMenuLabel>
          {columns.map((column) => (
            <DropdownMenuCheckboxItem
              key={column.id}
              checked={!hidden.includes(column.id)}
              onCheckedChange={(on) => hideColumns(list, on ? hidden.filter((id) => id !== column.id) : [...hidden, column.id])}
            >
              {column.label}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** A choice of one, as a sub-menu: on a phone, a drawer of its own. */
function ChoiceSub({
  icon,
  choice,
  value,
  onChange,
  className,
}: {
  icon: React.ReactNode;
  choice: ListChoice;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className={className}>
        {icon}
        {choice.label}
        <DropdownMenuValue>{choice.choices.find((one) => one.value === value)?.label}</DropdownMenuValue>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuGroup>
          <DropdownMenuLabel>{choice.label}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={value} onValueChange={(next: string) => onChange(next)}>
            {choice.choices.map((one) => (
              <DropdownMenuRadioItem key={one.value} value={one.value} closeOnClick>
                <span className="truncate">{one.label}</span>
                {one.count !== undefined && <DropdownMenuValue>{one.count.toLocaleString("en-GB")}</DropdownMenuValue>}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** A filter with many choices, such as every tag: the same menu with a field to type in, where the Display menu was. */
function FilterCombobox({
  filter,
  value,
  anchor,
  open,
  onOpenChange,
  onChange,
}: {
  filter: ListFilter;
  value: string | undefined;
  /** The button it opens under, and hands the cursor back to. */
  anchor: React.RefObject<HTMLButtonElement | null>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (value: string | undefined) => void;
}) {
  const set = filter.choices.find((choice) => choice.value === value) ?? null;
  return (
    <Combobox
      // Enter picks the first that fits what is typed.
      autoHighlight
      items={filter.choices}
      value={set}
      open={open}
      onOpenChange={onOpenChange}
      onValueChange={(next: Choice | null) => onChange(next?.value === value ? undefined : next?.value)}
      isItemEqualToValue={(a: Choice, b: Choice) => a.value === b.value}
      itemToStringLabel={(choice: Choice) => choice.label}
    >
      <ComboboxContent anchor={anchor} align="end" finalFocus={anchor} className="w-64 min-w-64" searchPlaceholder={`Find a ${filter.label.toLowerCase()}`}>
        <ComboboxInput
          showTrigger={false}
          aria-label={`Find a ${filter.label.toLowerCase()}`}
          placeholder={`Find a ${filter.label.toLowerCase()}`}
          className="max-md:hidden"
        />
        <ComboboxEmpty>No {filter.label.toLowerCase()} by that name.</ComboboxEmpty>
        <ComboboxList>
          {(choice: Choice) => (
            <ComboboxItem key={choice.value} value={choice}>
              <span className="truncate">{choice.label}</span>
              {choice.count !== undefined && (
                <span className="ms-auto text-caption text-muted-foreground tabular-nums">{choice.count}</span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/** The page's one primary action: filled, with its key. On a phone and in a bar short of room, its icon alone. */
export function BarAction({
  label,
  icon,
  keys,
  tight = false,
  docked = false,
  ...props
}: {
  label: string;
  icon: React.ReactNode;
  keys?: string;
  /** In a bar that is short of room on a small computer screen too: the icon alone until the screen is wide. */
  tight?: boolean;
  /** A phone's dock offers the same thing from every page (app-frame/phone-dock.tsx): there this is left out of the bar. */
  docked?: boolean;
} & Omit<React.ComponentProps<typeof Button>, "children">) {
  return (
    <Button variant="action" size="bar-action" aria-label={label} aria-keyshortcuts={keys} className={cn("md:ms-step-1", docked && "max-md:hidden")} {...props}>
      {icon}
      <span className={tight ? "max-lg:hidden" : "max-md:hidden @max-[46rem]/bar:hidden"}>{label}</span>
      {keys && (
        <Kbd aria-hidden="true" tone="primary" className="ms-step-1 max-md:hidden @max-[46rem]/bar:hidden">
          {keys}
        </Kbd>
      )}
    </Button>
  );
}
