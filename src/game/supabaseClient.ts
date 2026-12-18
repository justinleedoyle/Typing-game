import { cloudReturnUrl } from "./cloudReturn";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../config";

// Single shared Supabase client. detectSessionInUrl lets the SDK pick up
// OAuth callbacks automatically when the browser lands back on the app
// after a Google redirect; persistSession + autoRefreshToken keep the
// session alive across reloads and refresh JWTs in the background.

// Only prompt on the return leg of a player-requested sign-in. Capture
// intent before the SDK removes callback parameters, never their values.
const RETURN_MARK = "almanac:awaiting-google";
let arrived = typeof location !== "undefined" && /[?&#](code|error)=/.test(location.search + location.hash);
export function returningFromGoogle(): boolean {
  if (!arrived) return false;
  arrived = false;
  try {
    const time = Number(sessionStorage.getItem(RETURN_MARK));
    sessionStorage.removeItem(RETURN_MARK);
    return time > 0 && Date.now() - time < 30 * 60_000;
  } catch { return false; }
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce",
  },
});

export async function currentUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error("Account status is temporarily unavailable.");
  return data.session?.user.id ?? null;
}

export async function currentUserDisplayName(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const name = typeof meta?.name === "string" && meta.name.trim() ? meta.name.trim() : "Google player";
  return name;
}

/** Check the actual sign-in service before leaving a playable page. A
 * sleeping project or interrupted connection should strand nobody. */
export async function signInWithGoogle(isCurrent: () => boolean): Promise<void> {
  const redirectTo = cloudReturnUrl(location);
  if (!redirectTo) throw new Error("Unknown return address");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  try {
    const response = await fetch(SUPABASE_URL + "/auth/v1/settings", {
      method: "GET", cache: "no-store", credentials: "omit", signal: controller.signal,
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
    });
    if (!response.ok || (await response.json()).external?.google !== true) throw new Error("Google unavailable");
  } finally { clearTimeout(timeout); }
  if (!isCurrent() || await currentUserId()) throw new Error("Sign-in changed");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google", options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url || new URL(data.url).origin !== new URL(SUPABASE_URL).origin) throw new Error("Sign-in unavailable");
  if (!isCurrent()) return;
  try { sessionStorage.setItem(RETURN_MARK, String(Date.now())); } catch { /* optional return prompt */ }
  location.assign(data.url);
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw new Error("Sign-out could not finish");
}
