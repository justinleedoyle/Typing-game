import { assertEqual, suite } from "./_assert";
import { canUseJourney, watchSaveOwner } from "../src/game/saveOwner";
import { cloudReturnUrl } from "../src/game/cloudReturn";

await suite("cloud return: only the game entry points can start sign-in", () => {
  for (const url of ["https://almanac.justindoyle.io/", "https://justinleedoyle.github.io/Typing-game/", "http://localhost:5173/Typing-game/"]) {
    for (const extra of ["", "?ref=play#book", "index.html?dev=great-battle"]) {
      assertEqual(cloudReturnUrl(new URL(url + extra)), url, "clean return to the same game");
    }
  }
  for (const url of ["https://almanac.justindoyle.io/other", "https://justinleedoyle.github.io/", "https://other.invalid/Typing-game/", "http://almanac.justindoyle.io/"]) {
    assertEqual(cloudReturnUrl(new URL(url)), null, "no guessing a return address on another host or path");
  }
});

await suite("Cloud saves: a changed player invalidates one visit, refocus and late events do not", () => {
  const binding = (id: string | null) => ({ matchesSaveOwner: (candidate: string | null) => id === candidate });
  for (const owner of [null, "player"]) {
    let current: ReturnType<typeof binding> | undefined;
    let changed = 0, disposed = 0;
    let deliver!: (value: string | null) => void;
    const stop = watchSaveOwner(() => current, () => changed++, notify => {
      deliver = notify;
      return () => { disposed++; };
    });
    deliver("during loading");
    current = binding(owner);
    deliver(owner); deliver(owner);
    assertEqual(changed, 0, "initial loading and refocusing the same account keep the current scene");
    deliver(owner === null ? "player" : null); deliver("another player");
    assertEqual(changed, 1, "restart once even when two events arrive before shutdown");
    stop();
    assertEqual(disposed, 1, "the subscription is removed on shutdown");
  }
  let deliver!: (value: string | null) => void;
  let changed = 0;
  const stop = watchSaveOwner(() => binding("player"), () => changed++, notify => { deliver = notify; return () => {}; });
  stop(); deliver(null);
  assertEqual(changed, 0, "an event delivered after shutdown cannot close a later scene");
});

await suite("Cloud saves: the title rechecks a loaded journey before play or transfer", async () => {
  const guest = { matchesSaveOwner: (id: string | null) => id === null };
  const account = { matchesSaveOwner: (id: string | null) => id === "player" };
  for (const store of [guest, account]) {
    for (const id of [null, "player", "another player"]) {
      assertEqual(await canUseJourney(store, async () => id), store.matchesSaveOwner(id), "only open this player's journey");
    }
    for (const unavailable of [async () => { throw new Error("temporarily unavailable"); }, () => new Promise<null>(() => {})]) {
      assertEqual(await canUseJourney(store, unavailable, 2), store === guest, "an offline lookup can only resume a guest journey");
    }
  }
});
