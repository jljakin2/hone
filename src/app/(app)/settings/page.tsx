import type { Metadata } from "next";

import { session } from "@/components/app-frame/app-frame";
import { Settings } from "@/components/settings/settings";
import { Page } from "@/components/shell/page";

export const metadata: Metadata = { title: "Settings · Hone" };

export default async function SettingsPage() {
  const { claims, workspace } = await session();
  return (
    <Page type="document" title="Settings" icon="settings">
      <Settings email={claims.email ?? ""} workspaceName={workspace?.name ?? ""} user={claims.sub} />
    </Page>
  );
}
