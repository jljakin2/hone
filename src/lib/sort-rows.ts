import type { TableColumn } from "./list-columns";
import { inDirection, type ListQuery } from "./list-query";

type Row = { title: string; cells?: Record<string, string | number | null | undefined> };

/**
 * A table's rows in the order its query asks for, for a list kept in the
 * browser: the most or the newest first, or by the words, and then by title.
 * What a column does not hold comes after what it does.
 */
export function sortRows<Item extends Row>(items: Item[], columns: TableColumn[], query: ListQuery, first: string): Item[] {
  const byTitle = (a: Row, b: Row) => Number(!a.title) - Number(!b.title) || a.title.localeCompare(b.title);
  const column = columns.find((one) => one.sort === (query.sort ?? first));
  if (!column) return inDirection([...items].sort(byTitle), query);
  const of = (row: Row) => {
    const value = row.cells?.[column.id] ?? (column.as === "count" ? 0 : "");
    return column.order && value ? column.order.indexOf(String(value)) : value;
  };
  return inDirection(
    [...items].sort((a, b) => {
      const [one, two] = [of(a), of(b)];
      const by = typeof one === "number" && typeof two === "number" ? one - two : Number(one === "") - Number(two === "") || String(one).localeCompare(String(two));
      return (column.falls ? -by : by) || byTitle(a, b);
    }),
    query,
  );
}
