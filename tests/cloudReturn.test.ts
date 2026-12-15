import { assertEqual, suite } from "./_assert";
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
