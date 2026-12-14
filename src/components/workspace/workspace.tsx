import { redirect } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { createClient } from "@/lib/supabase/server";

export async function Workspace() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/sign-in");

  // Row-level security returns only the workspace this person belongs to,
  // and only their own membership in it.
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("name, workspace_members(user_id)")
    .single();

  const email = auth.claims.email ?? "You";

  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">Workspace</p>
        <h1 className="text-2xl font-semibold tracking-tight">
          {workspace?.name ?? "No workspace yet"}
        </h1>
      </div>
      <Separator />
      <section className="flex flex-col gap-3" aria-labelledby="members-heading">
        <h2 id="members-heading" className="text-sm font-medium">
          Members
        </h2>
        <ul aria-label="Members" className="flex flex-col gap-2">
          {workspace?.workspace_members.map((member) => (
            <li key={member.user_id} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{email}</span>
              <Badge variant="outline">Owner</Badge>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
