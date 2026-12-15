import { cloudReturnUrl } from "../cloudReturn";
import { saveJourneySummary } from "../saveChoice";
import { SaveReloadRequiredError, type SaveStore, type SyncedBackend, type SaveState } from "../saveState";
import { currentUserId, signInWithGoogle, signOut } from "../supabaseClient";
import { showRecoveryDialog, type RecoveryDialog, type RecoveryDialogAction } from "./recoveryDialog";

interface CloudOptions {
  store: SaveStore;
  /** Guest copies can be offered before play, never over a live scene. */
  backend?: SyncedBackend;
  returning?: boolean;
  close(reload: boolean): void;
}

export function showCloudSaves(options: CloudOptions): { destroy(): void } {
  let closed = false;
  let changed = false;
  let dialog: RecoveryDialog;
  const destroy = () => {
    closed = true;
    dialog.destroy();
    window.removeEventListener("pageshow", back);
  };
  const close = () => {
    if (closed) return;
    destroy();
    options.close(changed);
  };
  const back = (event: PageTransitionEvent) => { if (event.persisted) close(); };
  const cancel = (label: string): RecoveryDialogAction => ({ label, shortcut: "Escape", onSelect: close });
  const show = (title: string, message: string, actions: RecoveryDialogAction[], detail?: string) => {
    if (closed) return;
    dialog?.destroy();
    dialog = showRecoveryDialog({ title, message, detail, actions, journey: true });
  };
  const fail = (reason: string) => {
    changed = !!options.backend;
    show("Cloud saves", reason, [cancel("Go back")]);
  };
  const accountChanged = () => {
    changed = true;
    show("Account changed", "Return to the title to open the current journey. Your other journey has been kept.", [cancel("Return to the title")]);
  };
  const run = async (task: "leave" | "connect" | "copy", owner: string | null, guest?: SaveState) => {
    dialog.setBusy(true);
    dialog.setMessage(task === "copy" ? "Checking both journeys again…" : "Saving before you leave…");
    try {
      await options.store.flush();
      if (closed) return;
      if (await currentUserId() !== owner || !options.store.matchesSaveOwner(owner)) return accountChanged();
    } catch (error) {
      if (error instanceof SaveReloadRequiredError) return accountChanged();
      return fail("Saving could not finish. Keep the game open and try again when connected.");
    }
    if (closed) return;
    try {
      if (task === "connect") {
        dialog.setMessage("Checking Google sign-in…");
        await signInWithGoogle(() => !closed);
      } else if (task === "leave") {
        await signOut();
        changed = true;
        close();
      } else if (guest && options.backend) {
        await options.backend.importGuestSave(guest);
        changed = true;
        show("Journey copied", "Your account now has a copy. The guest journey is still here when you sign out.", [cancel("Return to the title")]);
      }
    } catch {
      if (closed) return;
      if (task === "connect") {
        show("Google sign-in is unavailable", "Your guest journey is still here. You can keep playing or try again later.", [
          cancel("Keep playing"), { label: "Try again", onSelect: () => { void run("connect", null); } },
        ]);
      } else if (task === "leave") {
        fail("Sign-out could not finish. Check your connection and try again.");
      } else {
        fail("The account copy could not be confirmed. Your guest journey is safe. Return to the title to check the current saves.");
      }
    }
  };

  async function open() {
    const owner = await currentUserId();
    if (closed) return;
    if (!options.store.matchesSaveOwner(owner)) return accountChanged();
    if (!owner) {
      if (!cloudReturnUrl(location)) return fail("Cloud saves are available at almanac.justindoyle.io and the original GitHub Pages address. You can play here as a guest.");
      show(options.returning ? "Sign-in didn’t finish" : "Cloud saves",
        "Play here as a guest, or sign in with Google to continue on another device.", [
          cancel("Keep playing as a guest"),
          { label: "Sign in with Google", onSelect: () => { void run("connect", null); } },
        ], "Guest progress stays in this browser. If your account is empty, you can choose to copy your journey after signing in.");
      return;
    }
    const guest = await options.backend?.guestForEmptyAccount();
    if (closed) return;
    const leave = { label: "Sign out on this device", onSelect: () => { void run("leave", owner); } };
    if (guest) {
      show("Bring your journey with you?", "Your Google account has no journey yet. You can copy this guest journey and keep the original here.", [
        cancel("Keep them separate"),
        { label: "Copy this journey to my account", onSelect: () => { void run("copy", owner, guest); } },
        leave,
      ], saveJourneySummary(guest));
      return;
    }
    const error = options.store.getLastError();
    show("Signed in with Google", error
      ? "Cloud saves could not be reached. Check your connection before changing devices."
      : "Use the same Google account on either play link to continue your journey.", [
        cancel(options.backend ? "Back to the title" : "Keep playing"), leave,
      ], "To return to a guest journey, sign out in the browser where you played it.");
  }

  window.addEventListener("pageshow", back);
  show("Cloud saves", "Checking this browser’s journey…", [cancel("Go back")]);
  void open().catch(() => fail("We couldn’t check both journeys. They’ve been kept separate. Try again when connected."));
  return { destroy };
}
