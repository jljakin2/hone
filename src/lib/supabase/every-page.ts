// The API returns at most 1,000 rows per request.
const pageSize = 1000;

/** Reads every row, a page at a time. The order must not change between pages. */
export async function everyPage<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  size = pageSize,
) {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await read(from, from + size - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}
