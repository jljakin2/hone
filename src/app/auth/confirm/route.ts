import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";

// Where the confirmation email lands. Supabase sends either a one-time code
// (its default email) or a token hash (a customised email template).
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const target = request.nextUrl.clone();
  target.search = "";
  target.pathname = "/";

  const supabase = await createClient();
  let confirmed = false;
  if (code) {
    confirmed = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    confirmed = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  }

  if (!confirmed) {
    target.pathname = "/sign-in";
    target.searchParams.set("confirm", "failed");
  }
  return NextResponse.redirect(target);
}
