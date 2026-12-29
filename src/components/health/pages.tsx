import { Crumb } from "@/components/shell/crumb";
import { TableSkeleton } from "@/components/shell/data-table";
import { Page } from "@/components/shell/page";
import { RowsSkeleton } from "@/components/shell/row";

import { health, healthLists, type OwnPage } from "./lists";
import { NumbersStrip } from "./numbers-strip";

/** Rows of each list the Health page shows before "See all". */
export const topRows = 4;

export function ListsSkeleton() {
  return (
    <>
      {healthLists.map(({ id }) => (
        <RowsSkeleton key={id} heading rows={topRows} />
      ))}
    </>
  );
}

/** The Health page: the numbers, then the lists. Without them, their places while they are read. */
export function HealthPage({ numbers = <NumbersStrip />, children = <ListsSkeleton /> }: { numbers?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <Page type="list" title={health.label} icon="health" className="gap-step-6">
      {numbers}
      {children}
    </Page>
  );
}

/** Tags are a plain list, as on their own page; the rest are tables. */
export const ListSkeleton = ({ list }: { list: OwnPage }) => (list === "tags-used-once" ? <RowsSkeleton /> : <TableSkeleton />);

/** One of its lists in full, with the way back. */
export function HealthListPage({ list, count, children = <ListSkeleton list={list} /> }: { list: OwnPage; count?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <Page
      type="list"
      title={healthLists.find(({ id }) => id === list)!.label}
      icon={healthLists.find(({ id }) => id === list)!.icon}
      count={count}
      views={
        <span className="text-ui">
          <Crumb href={health.href}>{health.label}</Crumb>
        </span>
      }
    >
      {children}
    </Page>
  );
}
