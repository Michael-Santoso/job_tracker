import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=no_code`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.session) {
    return NextResponse.redirect(`${origin}/login?error=exchange_failed`);
  }

  const { session } = data;

  // Save Google provider tokens to our backend so Calendar + Gmail services
  // can use them server-side without re-prompting the user
  if (session.provider_token) {
    try {
      await fetch(`${API}/api/integrations/google/tokens`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          access_token: session.provider_token,
          refresh_token: session.provider_refresh_token ?? null,
        }),
      });
    } catch {
      // Non-fatal — user is still logged in, Calendar/Gmail can be retried
    }
  }

  return NextResponse.redirect(`${origin}/`);
}
