import { PlusIcon } from "lucide-react";

import { MapSkeleton } from "@/components/graph/graph";
import { HealthListPage, HealthPage } from "@/components/health/pages";
import { health, listHref, ownPages } from "@/components/health/lists";
import { homeClass, HomeSkeleton } from "@/components/home-screen/home-view";
import { exportLine, exportTitle, importLine, importTitle, PageHead } from "@/components/import/page-head";
import { NewCapture } from "@/components/inbox/new-capture";
import { NewPrimitive } from "@/components/library/new-primitive";
import { NotLinkedSkeleton } from "@/components/library/not-linked";
import { ImportSources } from "@/components/library/screens";
import { deskClass, listPaneClass, unlinkedBody } from "@/components/library/unlinked-frame";
import { NoteBarEnd } from "@/components/notes/note-bar-end";
import { NoteFrame } from "@/components/notes/note-frame";
import { ArrangeSkeleton } from "@/components/pieces/arrange-step";
import { EssayActionsSkeleton, EssaySteps } from "@/components/pieces/essay-bar";
import { essayPanels } from "@/components/pieces/essay-panels";
import { EssayPage } from "@/components/pieces/essay-page";
import { StartEssay } from "@/components/pieces/essays-view";
import { GatherSkeleton, IdeasSkeleton } from "@/components/pieces/screens";
import { WriteSkeleton } from "@/components/pieces/write-step";
import { Settings } from "@/components/settings/settings";
import { TableSkeleton } from "@/components/shell/data-table";
import { CardsFrame } from "@/components/shell/cards-frame";
import { ControlsSkeleton } from "@/components/shell/controls-skeleton";
import { BarAction } from "@/components/shell/list-controls";
import { Crumb } from "@/components/shell/crumb";
import { Page, PageBar, PageBody } from "@/components/shell/page";
import { RowsSkeleton } from "@/components/shell/row";
import { PanelPlace } from "@/components/shell/side-panel";
import { leftUnlinked, notLinked } from "@/lib/notes/note-input";

/**
 * Every page as it stands before any of its data has come: its bar with its
 * name and its one action, and its body in the shape it will have. The frame
 * shows the one for the address while the writer's session is read, and the
 * pages whose whole fallback it is use the same one, so a page is drawn once
 * and nothing in it moves or blinks as the session, then the data, arrive.
 */

/** Atomic Essays, list or board. */
export function EssaysSkeleton() {
  return (
    <Page
      type="list"
      title="Atomic Essays"
      list={
        <ControlsSkeleton display>
          <StartEssay />
        </ControlsSkeleton>
      }
    >
      <TableSkeleton heading />
    </Page>
  );
}

/** The bar every step of an essay sits under, before the essay is read. */
function EssayBarSkeleton() {
  return (
    <PageBar type="list" heading={false} spread title={<Crumb href="/essays">Atomic Essays</Crumb>} views={<EssaySteps />}>
      <EssayActionsSkeleton />
    </PageBar>
  );
}

/** The Tags page before its tags have come. */
export function TagsSkeleton() {
  return (
    <Page
      type="list"
      bar="canvas"
      className={unlinkedBody}
      title="Tags"
      list={
        <ControlsSkeleton display>
          <BarAction label="New tag" icon={<PlusIcon aria-hidden="true" />} disabled />
        </ControlsSkeleton>
      }
    >
      <div className={deskClass}>
        <div className={listPaneClass}>
          <RowsSkeleton />
        </div>
      </div>
    </Page>
  );
}

/** `path` is an address, with `*` for one part of it that varies. The first that fits is shown. */
export const routeSkeletons: { path: string; page: React.ReactNode }[] = [
  {
    path: "/",
    page: (
      <Page type="list" title="Home" className={homeClass}>
        <HomeSkeleton />
      </Page>
    ),
  },
  {
    path: "/inbox",
    page: (
      <Page
        type="list"
        title="Inbox"
        list={
          <ControlsSkeleton>
            <NewCapture icon={<PlusIcon aria-hidden="true" />} />
          </ControlsSkeleton>
        }
      >
        <TableSkeleton />
      </Page>
    ),
  },
  {
    path: "/sources",
    page: (
      <Page
        type="list"
        title="Sources"
        list={
          <ControlsSkeleton display>
            <ImportSources />
          </ControlsSkeleton>
        }
      >
        <TableSkeleton heading />
      </Page>
    ),
  },
  {
    path: "/notecards",
    page: (
      <CardsFrame list="primitives">
        <Page
          type="list"
          title="Primitives"
          list={
            <ControlsSkeleton display>
              <NewPrimitive />
            </ControlsSkeleton>
          }
        >
          <TableSkeleton heading />
        </Page>
      </CardsFrame>
    ),
  },
  { path: "/essays", page: <EssaysSkeleton /> },
  { path: "/tags", page: <TagsSkeleton /> },
  { path: "/tags/*", page: <TagsSkeleton /> },
  {
    path: "/graph",
    page: (
      <Page type="canvas" title="Graph">
        <MapSkeleton />
      </Page>
    ),
  },
  {
    path: notLinked.href,
    page: (
      <Page type="list" bar="canvas" className={unlinkedBody} title={notLinked.label}>
        <NotLinkedSkeleton />
      </Page>
    ),
  },
  {
    path: leftUnlinked.href,
    page: (
      <Page
        type="list"
        title={leftUnlinked.label}
        views={
          <span className="text-ui">
            <Crumb href={notLinked.href}>{notLinked.label}</Crumb>
          </span>
        }
      >
        <RowsSkeleton />
      </Page>
    ),
  },
  { path: health.href, page: <HealthPage /> },
  ...ownPages.map(({ id }) => ({ path: listHref(id), page: <HealthListPage list={id} /> })),
  {
    path: "/notes/*",
    page: (
      <>
        <PageBar type="wide" heading={false} title="" end={<NoteBarEnd />} />
        <PageBody type="canvas">
          <NoteFrame />
        </PageBody>
      </>
    ),
  },
  {
    path: "/pieces/new",
    page: (
      <Page type="document" heading={false} title={<Crumb href="/essays">Atomic Essays</Crumb>}>
        <h1 className="text-title text-balance">Start an atomic essay</h1>
      </Page>
    ),
  },
  {
    path: "/pieces/*",
    page: (
      <>
        <EssayBarSkeleton />
        <PanelPlace name={essayPanels.details} atFirst />
        <EssayPage className="gap-step-5">
          <IdeasSkeleton />
        </EssayPage>
      </>
    ),
  },
  {
    path: "/pieces/*/gather",
    page: (
      <>
        <EssayBarSkeleton />
        <PanelPlace name={essayPanels.details} atFirst />
        <div className="@container/essay flex flex-1 flex-col md:details-open:pe-(--container-details)">
          <div className="essay-top flex flex-1 flex-col">
            <PageBody type="list" className="gap-step-4 pt-0">
              <GatherSkeleton />
            </PageBody>
          </div>
        </div>
      </>
    ),
  },
  {
    path: "/pieces/*/arrange",
    page: (
      <>
        <EssayBarSkeleton />
        <PanelPlace name={essayPanels.details} atFirst />
        <PageBody type="canvas">
          <ArrangeSkeleton />
        </PageBody>
      </>
    ),
  },
  {
    path: "/pieces/*/write",
    page: (
      <>
        <EssayBarSkeleton />
        <PanelPlace name={essayPanels.details} atFirst />
        <WriteSkeleton />
      </>
    ),
  },
  {
    path: "/settings",
    // The page itself, with the two things only the session knows left blank, and out of reach until they are there.
    page: (
      <Page type="document" title="Settings">
        <div inert aria-busy="true">
          <Settings email="" workspaceName="" user="" />
        </div>
      </Page>
    ),
  },
  {
    path: "/import",
    page: (
      <Page type="document" heading={false} title="Import">
        <PageHead title={importTitle}>{importLine}</PageHead>
      </Page>
    ),
  },
  {
    path: "/export",
    page: (
      <Page type="document" heading={false} title="Export">
        <PageHead title={exportTitle}>{exportLine}</PageHead>
      </Page>
    ),
  },
];
