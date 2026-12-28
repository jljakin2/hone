/** What a list's address asks for: its search, filters, sort and view, by name. */
export type ListQuery = Record<string, string | undefined>;

/** The list's address with these changes. Anything empty is left out, so a plain list has a plain address. */
export function listHref(path: string, query: ListQuery, change: ListQuery = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...query, ...change })) if (value) params.set(key, value);
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

/** The value of `order` in a query whose sort runs the other way about. */
export const reversed = "reversed";

/** Turns a sorted list about, where its query asks for that. */
export const inDirection = <Item>(sorted: Item[], query: ListQuery): Item[] => (query.order === reversed ? [...sorted].reverse() : sorted);
