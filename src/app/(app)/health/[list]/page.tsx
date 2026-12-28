import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { HealthListCount, HealthListRows } from "@/components/health/health";
import { ownPages } from "@/components/health/lists";
import { HealthListPage, ListSkeleton } from "@/components/health/pages";

type Props = PageProps<"/health/[list]">;

export const generateStaticParams = () => ownPages.map(({ id }) => ({ list: id }));

async function listOf({ params }: Props) {
  const { list } = await params;
  return ownPages.find(({ id }) => id === list) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: `${(await listOf(props)).label} · Hone` };
}

export default async function HealthList(props: Props) {
  const { id } = await listOf(props);
  return (
    <HealthListPage
      list={id}
      count={
        <Suspense>
          <HealthListCount list={id} />
        </Suspense>
      }
    >
      <Suspense fallback={<ListSkeleton list={id} />}>
        <HealthListRows list={id} />
      </Suspense>
    </HealthListPage>
  );
}
