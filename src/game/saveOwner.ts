import type { SaveBackend, SaveStore } from "./saveState";
import { currentUserId, supabase } from "./supabaseClient";

type Binding = Pick<SaveBackend, "matchesSaveOwner">;
type Notify = (owner: string | null) => void;

function subscribe(notify: Notify): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT") notify(session?.user.id ?? null);
  });
  return () => data.subscription.unsubscribe();
}

/** The sign-in event may just mean the same player refocused the tab.
 * A real change invalidates this scene once, even if two events arrive
 * before the scene manager handles the transition. No SDK calls in callbacks. */
export function watchSaveOwner(current: () => Binding | undefined, changed: () => void, listen = subscribe): () => void {
  let active = true;
  const unsubscribe = listen(owner => {
    if (!active) return;
    const binding = current();
    if (binding?.matchesSaveOwner && !binding.matchesSaveOwner(owner)) {
      active = false;
      changed();
    }
  });
  return () => { active = false; unsubscribe(); };
}

/** A background tab can miss a change while the title is loading.
 * Keep the guest adventure playable if identity cannot be checked. */
export async function canUseJourney(
  store: Pick<SaveStore, "matchesSaveOwner">,
  read = currentUserId,
  timeoutMs = 4000,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const owner = await Promise.race([read(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Account check timed out")), timeoutMs);
    })]);
    return store.matchesSaveOwner(owner);
  } catch {
    return store.matchesSaveOwner(null);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}
