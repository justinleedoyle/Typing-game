/** Only send players back to this game's entry points. Never replay a
 * callback query, fragments, or development shortcuts through Google. */
export function cloudReturnUrl({ origin, pathname }: Pick<Location, "origin" | "pathname">): string | null {
  const path = pathname.replace(/index\.html$/, "");
  if (origin === "https://almanac.justindoyle.io" && path === "/") return origin + "/";
  if (["https://justinleedoyle.github.io", "http://localhost:5173"].includes(origin)
    && path === "/Typing-game/") return origin + "/Typing-game/";
  return null;
}
