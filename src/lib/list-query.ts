/** What a list's address asks for: its search, filters, sort and view, by name. */
export type ListQuery = Record<string, string | undefined>;

/** The list's address with these changes. Anything empty is left out, so a plain list has a plain address. */
export function listHref(path: string, query: ListQuery, change: ListQuery = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...query, ...change })) if (value) params.set(key, value);
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}
