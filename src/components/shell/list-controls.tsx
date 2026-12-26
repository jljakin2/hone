"use client";

import {
  ArrowDownUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  LayoutListIcon,
  ListFilterIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { isEditable } from "@/components/inbox/editable";
import { BarStatus } from "@/components/shell/bar-status";
import { Found } from "@/components/shell/count";
import { Mark, type MarkOf } from "@/components/shell/mark";
import { EmptyAction } from "@/components/shell/list-empty";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox";
import {
  DropdownMenu,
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { listHref, type ListQuery } from "@/lib/list-query";

export type { ListQuery };

export type Choice = { value: string; label: string; mark?: MarkOf; count?: number };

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

/**
 * The page's views, as tabs beside its title: Linear's, where the bar holds
 * the title and the ways of looking at the list. Each is a link, so a view has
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
    <nav aria-label={views.label} className="ms-step-2 flex shrink-0 items-center gap-step-1 max-md:hidden">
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
 * The right side of a list's bar: search that narrows the list as it is typed
 * in, each filter as a compact menu that shows what it is set to, one Clear
 * for all of them, the sort, the page's one action and its menu. On a phone
 * search is an icon that opens over the bar, and the filters, the sort and
 * the views are in the menu.
 */
export function ListControls({
  path,
  query,
  search,
  filters = [],
  sort,
  views,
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
  sort?: ListChoice;
  /** The page's views, for the menu on a phone. */
  views?: ListChoice;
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
  // The filter a phone's menu asked to open, as a drawer of its own.
  const [opened, setOpened] = useState<string | null>(null);
  const typed = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The list stays as it is until the narrowed one arrives, so typing never empties the page.
  const go = (change: ListQuery) =>
    onChange
      ? onChange({ ...query, ...change })
      : startTransition(() => router.replace(listHref(path, query, change), { scroll: false }));

  const narrowed = Boolean(query.q) || filters.some((filter) => query[filter.key]);
  const sorted = Boolean(sort && query[sort.key]);
  // One Clear puts back everything the bar changed: the search, the filters and the order.
  const clear = () => {
    clearTimeout(typed.current);
    setText("");
    go({
      q: undefined,
      ...Object.fromEntries(filters.map((filter) => [filter.key, undefined])),
      ...(sort ? { [sort.key]: undefined } : {}),
    });
  };
  const count = found && narrowed && (
    <span aria-live="polite" data-found="" className="shrink-0 px-step-1 text-caption whitespace-nowrap text-muted-foreground tabular-nums">
      <Found {...found} />
    </span>
  );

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

  const sortValue = sort ? (query[sort.key] ?? sort.choices[0].value) : undefined;
  const sortLabel = sort?.choices.find((choice) => choice.value === sortValue)?.label;
  const viewValue = views ? (query[views.key] ?? views.choices[0].value) : undefined;
  const choose = (choice: ListChoice, value: string) =>
    go({ [choice.key]: value === choice.choices[0].value ? undefined : value });

  return (
    <>
      {/* What the list is narrowed to grows rightward into the bar's free middle, so setting a filter moves nothing else. */}
      {filters.length > 0 && (
        <div className="ms-step-2 flex shrink-0 items-center gap-step-1 max-md:hidden">
          {filters.map((filter) =>
            filter.searchable ? (
              <FilterCombobox
                key={filter.key}
                filter={filter}
                value={query[filter.key]}
                open={opened === filter.key}
                onOpenChange={(open) => setOpened(open ? filter.key : null)}
                onChange={(value) => go({ [filter.key]: value })}
              />
            ) : (
              <FilterMenu key={filter.key} filter={filter} value={query[filter.key]} onChange={(value) => go({ [filter.key]: value })} />
            ),
          )}

          {/* The search field has its own way to empty it. */}
          {(filters.some((filter) => query[filter.key]) || sorted) && (
            <Button type="button" variant="bar" size="bar" onClick={clear}>
              Clear
            </Button>
          )}
        </div>
      )}
      <BarStatus />
      <div className="flex min-w-0 shrink-0 items-center gap-step-1">
      {count && <span className="max-md:hidden">{count}</span>}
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
            {count && <span className="md:hidden">{count}</span>}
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

      {sort && (
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="bar"
                      size={sorted ? "bar" : "icon"}
                      data-set={sorted ? "" : undefined}
                      aria-label={`${sort.label}: ${sortLabel}`}
                      className="max-md:hidden"
                    />
                  }
                />
              }
            >
              <ArrowDownUpIcon aria-hidden="true" strokeWidth={1.5} />
              {/* An order the writer chose is named on its control; the page's own order is the icon alone. */}
              {sorted && sortLabel}
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {sort.label}: {sortLabel}
            </TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{sort.label}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={sortValue} onValueChange={(value: string) => choose(sort, value)}>
                {sort.choices.map((choice) => (
                  <DropdownMenuRadioItem key={choice.value} value={choice.value} closeOnClick>
                    {choice.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {children}

      {/* On a phone the views, the filters and the sort are in one menu. */}
      {(views || filters.length > 0 || sort) && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="muted" size="icon-bar" aria-label="View, filter and sort" className="relative md:hidden" />}
          >
            <SlidersHorizontalIcon aria-hidden="true" strokeWidth={1.5} />
            {/* A dot says a filter is set. */}
            {(filters.some((filter) => query[filter.key]) || sorted) && (
              <span aria-hidden="true" className="absolute end-step-2 top-step-2 size-1.5 rounded-full bg-foreground" />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              {views && (
                <ChoiceSub
                  icon={<LayoutListIcon aria-hidden="true" />}
                  choice={views}
                  value={viewValue!}
                  onChange={(value) => choose(views, value)}
                />
              )}
              {filters.map((filter) =>
                filter.searchable ? (
                  // Its drawer opens once this one has closed.
                  <DropdownMenuItem key={filter.key} onClick={() => setTimeout(() => setOpened(filter.key), 250)}>
                    <ListFilterIcon aria-hidden="true" />
                    {filter.label}
                    <DropdownMenuValue>
                      {filter.choices.find((choice) => choice.value === query[filter.key])?.label ?? `Any ${filter.label.toLowerCase()}`}
                    </DropdownMenuValue>
                    <ChevronRightIcon aria-hidden="true" />
                  </DropdownMenuItem>
                ) : (
                  <ChoiceSub
                    key={filter.key}
                    icon={<ListFilterIcon aria-hidden="true" />}
                    choice={{ ...filter, choices: [{ value: "", label: `Any ${filter.label.toLowerCase()}` }, ...filter.choices] }}
                    value={query[filter.key] ?? ""}
                    onChange={(value) => go({ [filter.key]: value || undefined })}
                  />
                ),
              )}
              {sort && (
                <ChoiceSub
                  icon={<ArrowDownUpIcon aria-hidden="true" />}
                  choice={sort}
                  value={sortValue!}
                  onChange={(value) => choose(sort, value)}
                />
              )}
            </DropdownMenuGroup>
            {(narrowed || sorted) && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem onClick={clear}>
                    <XIcon aria-hidden="true" />
                    Clear search, filters and sort
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      </div>
    </>
  );
}

/** A choice of one, as a sub-menu: on a phone, a drawer of its own. */
function ChoiceSub({
  icon,
  choice,
  value,
  onChange,
}: {
  icon: React.ReactNode;
  choice: ListChoice;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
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
                {one.mark && <Mark of={one.mark} />}
                {one.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

// A filter's trigger in the bar is the `bar` button. Unset, it is its name,
// quiet. Set, it is what it is set to, on the selection's ground, so a glance
// along the bar finds it.

/** A filter with a few choices: a menu of them, the one set ticked. */
function FilterMenu({
  filter,
  value,
  onChange,
}: {
  filter: ListFilter;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const set = filter.choices.find((choice) => choice.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="bar"
            size="bar"
            data-set={set ? "" : undefined}
            aria-label={set ? `${filter.label}: ${set.label}` : filter.label}
            className="max-md:hidden"
          />
        }
      >
        {set?.mark && <Mark of={set.mark} />}
        <span className="max-w-32 truncate">{set?.label ?? filter.label}</span>
        <ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Filter by {filter.label.toLowerCase()}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={value ?? ""} onValueChange={(next: string) => onChange(next || undefined)}>
            <DropdownMenuRadioItem value="" closeOnClick>
              Any {filter.label.toLowerCase()}
            </DropdownMenuRadioItem>
            <DropdownMenuSeparator />
            {filter.choices.map((choice) => (
              <DropdownMenuRadioItem key={choice.value} value={choice.value} closeOnClick>
                {choice.mark && <Mark of={choice.mark} />}
                {choice.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A filter with many choices, such as every tag: the same menu with a field to type in. */
function FilterCombobox({
  filter,
  value,
  open,
  onOpenChange,
  onChange,
}: {
  filter: ListFilter;
  value: string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (value: string | undefined) => void;
}) {
  const set = filter.choices.find((choice) => choice.value === value) ?? null;
  return (
    <Combobox
      items={filter.choices}
      value={set}
      open={open}
      onOpenChange={onOpenChange}
      onValueChange={(next: Choice | null) => onChange(next?.value === value ? undefined : next?.value)}
      isItemEqualToValue={(a: Choice, b: Choice) => a.value === b.value}
      itemToStringLabel={(choice: Choice) => choice.label}
    >
      <ComboboxTrigger
        render={
          <Button
            variant="bar"
            size="bar"
            data-set={set ? "" : undefined}
            aria-label={set ? `${filter.label}: ${set.label}` : filter.label}
            className="max-md:hidden"
          />
        }
      >
        <span className="max-w-32 truncate">{set?.label ?? filter.label}</span>
      </ComboboxTrigger>
      <ComboboxContent align="start" className="w-56 min-w-56" searchPlaceholder={`Find a ${filter.label.toLowerCase()}`}>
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

/** The page's one primary action: filled, with its key. On a phone, its icon alone. */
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
      <span className={tight ? "max-lg:hidden" : "max-md:hidden"}>{label}</span>
      {keys && (
        <Kbd aria-hidden="true" tone="primary" className="ms-step-1 max-md:hidden">
          {keys}
        </Kbd>
      )}
    </Button>
  );
}
