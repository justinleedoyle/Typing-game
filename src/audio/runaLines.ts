/**
 * Voiced-Runa script — Phase 1.
 *
 * Per the story canon ([RESEARCH_AND_PLAN.md §5.5.1]), Runa narrates
 * everything via the Almanac's magecraft. Every line here is delivered by
 * the same voice actor — a single warm-but-dry cartographer voice with a
 * range of tones rather than multiple narrators.
 *
 * IDs are stable. They become audio filenames (`runa_${id}.mp3`) and
 * lookup keys in the NarrationManager (see task #5). Editing an ID requires
 * regenerating that line's audio.
 *
 * Tones guide ElevenLabs delivery direction at generation time. They are
 * not consumed by the runtime — captions just use `text` verbatim.
 *
 *   intimate    — direct to Wren, warm and close. She's been waiting for him.
 *   reading     — descriptive, reading the world to Wren. Slight wonder.
 *   urgent      — calling out danger. Controlled, not shouted.
 *   instruction — game prompts (kindle, type its name). Slightly clinical.
 *   wonder      — moments of stillness and awe (the mountain speaks).
 *   tender      — the fox, the sibling, the lost knight. Soft.
 *
 * Lines marked `isNew: true` are added during the Connection Pass — they
 * didn't exist in the codebase before voicing began. They need to be wired
 * into their scenes in task #5.
 */

export type RunaTone =
  | "intimate"
  | "reading"
  | "urgent"
  | "instruction"
  | "wonder"
  | "tender";

export type RunaScene =
  | "title"
  | "opening"
  | "hub"
  | "winter"
  | "sunken"
  | "forge"
  | "sky"
  | "wood"
  | "ambient"
  | "finale";

export interface RunaLine {
  /** Stable ID; becomes `runa_${id}.mp3` filename. */
  id: string;
  /** Scene this line belongs to. */
  scene: RunaScene;
  /** What triggers this line — for documentation and debugging. */
  trigger: string;
  /** Spoken text. Also rendered verbatim as the caption. */
  text: string;
  /** Delivery direction. Drives ElevenLabs voice settings at generation. */
  tone: RunaTone;
  /** True if this line is added during the Connection Pass (didn't exist before). */
  isNew?: boolean;
}

// ─── TITLE ────────────────────────────────────────────────────────────────────

const TITLE_LINES: readonly RunaLine[] = [
  {
    id: "title_waking",
    scene: "title",
    trigger: "TitleScene — the prompt line on idle",
    text: "The cartographer is waking up.",
    tone: "intimate",
  },
];

// ─── OPENING ──────────────────────────────────────────────────────────────────
//
// §5.5.2 narration. 8 of these are WIRED into OpeningScene via
// narration.say(id) (Connection Pass).
//
// §5.5.8 PROSE PASS (done): beats 4, 5, 6, 7, 8, 10 had their `Runa: "…"` /
// `Narrator: …` speaker-tag styling stripped so the opening matches the
// prefix-less realm narration, and the bodies were lifted — anchored to the
// §5.5.2 canon, which the prior draft had drifted from and in places degraded
// (e.g. the beat-5 "brass → Bjarn" logic, and restored beats like "He will
// come here. Soon."). Because the beats are wired, editing `text` here updates
// the caption directly — these are no longer byte-identical to old `main`.
//
// 2 stay UNWIRED: opening_beat3_sibling_doorway and opening_beat9_sibling_farewell
// are gender-conditional (the scene shows a different caption for boy-Wren's
// sibling Saga vs girl-Wren's sibling Magnus), so one say(id) can't byte-match
// both branches. Their `text` mirrors the scene's boy-branch (Saga) narration
// as the canonical record; the scene (OpeningScene.beat3/beat9) is the source
// of truth for what actually renders. Beat 2.5 (the boy/girl gender prompt) has
// no line and stays setNarrator as a functional prompt.

const OPENING_LINES: readonly RunaLine[] = [
  {
    id: "opening_beat1_intro",
    scene: "opening",
    trigger: "OpeningScene.beat1() — first reading card",
    text: "In Holdfast, the last quiet place in the world, a child has waited all evening to be called downstairs. At last, a voice from the study. “Are you there?”",
    tone: "reading",
  },
  {
    id: "opening_beat2_runa_descends",
    scene: "opening",
    trigger: "OpeningScene.beat2() — Runa fades in at the desk",
    text: "By the lamp stands Runa, the royal cartographer. Ink to the elbows, half-blind in one eye, the good eye already on you. She has been waiting, too.",
    tone: "reading",
  },
  {
    id: "opening_beat3_sibling_doorway",
    scene: "opening",
    trigger: "OpeningScene.beat3() — sibling fades in at the doorway",
    text: "At the doorway, a small figure in nightclothes hangs back, a drawing held to the chest like a shield.",
    tone: "tender",
  },
  {
    id: "opening_beat4_type_name",
    scene: "opening",
    trigger: "OpeningScene.beat4() — type Wren's name",
    text: "The kingdom has gone a hundred years without a Portalwright. Tonight we find out if it has one again. You are Wren. Hands on the keys — type Wren.",
    tone: "intimate",
  },
  {
    id: "opening_beat5_type_typewriter",
    scene: "opening",
    trigger: "OpeningScene.beat5() — type the name of the typewriter",
    text: "Good. Listen closely. Even typewriters have names. Yours is brass, old and a little stubborn. Type its name, Bjarn.",
    tone: "intimate",
  },
  {
    id: "opening_beat6_almanac_speech",
    scene: "opening",
    trigger: "OpeningScene.beat6() — Quiet Lord foreshadow + Almanac reveal",
    text: "The Quiet Lord wants a world where you call a friend’s name and nobody answers. His army is coming here. Take this Almanac, Wren. It remembers who you meet and what you do.",
    tone: "reading",
  },
  {
    id: "opening_beat7_portal_wakes",
    scene: "opening",
    trigger: "OpeningScene.beat7() — first portal flickers awake",
    text: "A thread of frost creeps along the arch. Can you hear them, Wren? Wolves, howling on the far side.",
    tone: "reading",
  },
  {
    id: "opening_beat8_winter_woken",
    scene: "opening",
    trigger: "OpeningScene.beat8() — type 'wake' to stir the winter arch",
    text: "Type “wake” to stir the arch. You needn’t step through yet, Wren. You’re readier than you feel.",
    tone: "intimate",
  },
  {
    id: "opening_beat9_sibling_farewell",
    scene: "opening",
    trigger: "OpeningScene.beat9() — sibling presses the drawing tighter",
    text: "At the doorway, she holds the drawing out at last — both hands, no more hiding it. Wren. I made you something.",
    tone: "tender",
  },
  {
    id: "opening_beat10_bridge_to_hub",
    scene: "opening",
    trigger: "OpeningScene.beat10() — fade to Portal Chamber",
    text: "Runa leads you to the five arches in the royal library. “You’ll hear me through the Almanac, Wren. Even on the other side.”",
    tone: "reading",
  },
];

// ─── HUB (Portal Chamber) ─────────────────────────────────────────────────────
//
// Voice-ready via NarrationManager (option (a)): the hub's Runa-narrator beats
// route through narration.say(id) as the top caption, like every other scene.
// Functional hub prompts are owned by their stations: the active arch plaque,
// shelf cabinet, account panel, and typed station targets.
//
// WIRED (say-routed): hub_first_arrival (first visit, nothing cleared yet),
// hub_desk_{none,winter,sunken,forge,sky,wood} (desk reflections, keyed by
// last-cleared realm via DESK_LINE_IDS in PortalChamberScene), hub_all_cleared,
// hub_post_battle. The desk text is reconciled to the previously-shipped local
// map (warm contractions: "you're", "that's"), so it reads identically — only
// relocated to the top caption and de-prefixed (the old `Runa: "…"` tag is gone).
//
// NOT say-routed (kept as records): hub_portals_prompt is now represented by
// the active arch plaque instead of a narration beat; hub_portal_opens and
// hub_return_greeting_winter have no beat yet — candidates for a future portal
// send-off / per-realm return greeting.

const HUB_LINES: readonly RunaLine[] = [
  {
    id: "hub_first_arrival",
    scene: "hub",
    trigger: "PortalChamberScene first entry — replaces silent fade-in",
    text: "Five arches, Wren. The people beyond them need us. Soon we’ll need them, too.",
    tone: "intimate",
    isNew: true,
  },
  {
    id: "hub_portals_prompt",
    scene: "hub",
    trigger: "PortalChamberScene — at the portals zone",
    text: "Type the glowing arch's name to step through. Backspace to cancel.",
    tone: "instruction",
  },
  {
    id: "hub_portal_opens",
    scene: "hub",
    trigger: "PortalChamberScene — between typing portal name and scene transition",
    text: "Step through. I will be with you.",
    tone: "intimate",
    isNew: true,
  },
  {
    id: "hub_return_greeting_winter",
    scene: "hub",
    trigger: "PortalChamberScene re-entry after Winter Mountain clear",
    text: "You came back. Sit a moment. The mountain travels with you, whether you noticed or not.",
    tone: "intimate",
    isNew: true,
  },
  {
    id: "hub_desk_none",
    scene: "hub",
    trigger: "PortalChamberScene desk zone — no realm cleared yet",
    text: "The Winter Mountain is the closest. Its arch is lit. Go when you're ready.",
    tone: "intimate",
  },
  {
    id: "hub_desk_winter",
    scene: "hub",
    trigger: "PortalChamberScene desk zone — Winter Mountain cleared",
    text: "You carried something home from the mountain. I can still see the snow in it.",
    tone: "intimate",
  },
  {
    id: "hub_desk_winter_crossing",
    scene: "hub",
    trigger: "PortalChamberScene desk — completed recorded Winter crossing",
    text: "The stones you set were still holding when you returned. Remember that, Wren. You can leave something sound behind you.",
    tone: "intimate",
    isNew: true,
  },
  {
    id: "hub_desk_winter_bank",
    scene: "hub",
    trigger: "PortalChamberScene desk — completed recorded Winter bank route",
    text: "Your old footprints were gone, and you found another way along the bank. Remember that, Wren. You can trust your own footing.",
    tone: "intimate",
    isNew: true,
  },
  {
    id: "hub_desk_sunken",
    scene: "hub",
    trigger: "PortalChamberScene desk zone — Sunken Bell cleared (Phase 2)",
    text: "The bell is quiet now. I hear its absence from here — the silence it left behind.",
    tone: "intimate",
  },
  {
    id: "hub_desk_sunken_freed",
    scene: "hub",
    trigger: "PortalChamberScene desk — Aurland was freed",
    text: "Aurland is free of the bell. There is room for a different kind of quiet in Tide-Glass now.",
    tone: "intimate",
  },
  {
    id: "hub_desk_sunken_unrecorded",
    scene: "hub",
    trigger: "PortalChamberScene desk — Bell fate is not recorded",
    text: "The Sunken Bell has a place in the Almanac now. Even the deep can be remembered.",
    tone: "intimate",
  },
  {
    id: "hub_desk_forge",
    scene: "hub",
    trigger: "PortalChamberScene desk zone — Clockwork Forge cleared (Phase 3)",
    text: "The forge is breathing again. Whether that's Forn's work or yours, hard to tell.",
    tone: "intimate",
  },
  {
    id: "hub_desk_forge_cabal",
    scene: "hub",
    trigger: "PortalChamberScene desk — Wren helped the apprentices",
    text: "The apprentices changed the forge's rhythm. I wonder what they will choose to make with their own hands.",
    tone: "intimate",
  },
  {
    id: "hub_desk_forge_unrecorded",
    scene: "hub",
    trigger: "PortalChamberScene desk — Forge path is not recorded",
    text: "The Forge's page is warm to the touch. The brass remembers its makers.",
    tone: "intimate",
  },
  {
    id: "hub_desk_sky",
    scene: "hub",
    trigger: "PortalChamberScene desk zone — Sky-Island cleared (Phase 3)",
    text: "Every page that ever lit — nothing burned is truly gone. The Almanac remembers the sky.",
    tone: "intimate",
  },
  {
    id: "hub_desk_sky_kind",
    scene: "hub",
    trigger: "PortalChamberScene desk — Wren answered the Scholar-Spirit kindly",
    text: "You told the Scholar-Spirit it kept the light. That is a good thing to bring home.",
    tone: "intimate",
  },
  {
    id: "hub_desk_sky_untethered",
    scene: "hub",
    trigger: "PortalChamberScene desk — Wren cut the spirit's tether",
    text: "You loosened the tether, and the sky has more room. The Almanac remembers what you set free.",
    tone: "intimate",
  },
  {
    id: "hub_desk_wood",
    scene: "hub",
    trigger: "PortalChamberScene desk zone — Haunted Wood cleared (Phase 4)",
    text: "I used to think the wood was empty. Now I know how many people were waiting to be heard.",
    tone: "intimate",
  },
  {
    id: "hub_desk_wood_inga",
    scene: "hub",
    trigger: "Wren returned the lost name",
    text: "Inga. Let’s write it here together, Wren. Now two more people know her name.",
    tone: "intimate",
  },
  {
    id: "hub_desk_wood_waiting",
    scene: "hub",
    trigger: "The lost ghost is still waiting",
    text: "You can remember someone without knowing her name. Tell me about the little ghost.",
    tone: "intimate",
  },
  {
    id: "hub_desk_again",
    scene: "hub",
    trigger: "The Quiet Lord drove Wren back",
    text: "Take a breath. I’ll keep the lamp lit. Type defend holdfast when you’re ready.",
    tone: "intimate",
  },
  {
    id: "hub_desk_saga",
    scene: "hub",
    trigger: "Back from the study with Saga",
    text: "You know what Saga drew in that window? Our lamp. She wanted you to see your way home.",
    tone: "intimate",
  },
  {
    id: "hub_desk_magnus",
    scene: "hub",
    trigger: "Back from the study with Magnus",
    text: "Magnus kept asking me how far you were from home. For once, I wished my maps could tell me.",
    tone: "intimate",
  },
  {
    id: "hub_desk_home",
    scene: "hub",
    trigger: "Homecoming with no recorded sibling",
    text: "All those maps, and the sound I waited for was your footsteps on the stairs.",
    tone: "intimate",
  },
  {
    id: "hub_all_cleared",
    scene: "hub",
    trigger: "PortalChamberScene — all 5 realms cleared, Holdfast call",
    text: "Holdfast needs you, Wren.",
    tone: "urgent",
  },
  {
    id: "hub_post_battle",
    scene: "hub",
    trigger: "PortalChamberScene — after Great Battle, revisit and Almanac guidance",
    text: "I hear you, Wren. Holdfast is safe. Every arch is open.",
    tone: "wonder",
  },
];

// ─── WINTER MOUNTAIN ──────────────────────────────────────────────────────────
//
// §5.5.6 narration. 21 of these are now WIRED into WinterMountainScene via
// narration.say(id) (Connection Pass — the 5th and final realm). Their `text`
// is reconciled 1:1 to the caption the scene already displayed, so wiring is
// zero-regression. Most already byte-matched (these lines were written with the
// scene); the three lowercase "primal" beats — winter_boss_rise,
// winter_boss_defeated, winter_wave_reset — had their `text` lowercased here to
// match the scene's actual captions.
//
// 26 stay UNWIRED because their captions are dynamic (array-indexed or branch
// variables) — one setNarrator call serving many lines — which can't byte-match
// a single say(id) without refactoring the emit site (the same rule that left
// the other realms' dynamic captions as setNarrator):
//   • winter_idle_river — no idle hook exists in the scene (drafted-but-no-beat).
//   • winter_revisit_{bury,pelt,fallback} — startRevisit picks one by branch var.
//   • winter_river_{pine,ice,branch} — runRiverBeats uses a narrations[idx] array.
//   • winter_heldur_ask_{name,story,holdfast} — runHeldurExchange uses the
//     HELDUR_NARRATOR_PROMPTS[idx] array.
//   • winter_wave{1,2,3}_intro — startWave uses WAVES[idx].intro.
//   • winter_{huntress,firefly,bury,pelt}_passage{1,2} — runPassageChain emits
//     step.narrator from a per-branch array.
//   • winter_nearmiss_{no_fox,no_huntress,pelt} — startFoxGate picks one by branch.
//   • winter_truename_reaction_{1,2} — emitted from the TRUE_NAME_REACTIONS array.

const WINTER_LINES: readonly RunaLine[] = [
  // Arrival
  {
    id: "winter_intro_arrival",
    scene: "winter",
    trigger: "WinterMountainScene.startAct1() — scene opens",
    text: "The portal closes behind you. Snow muffles the world. The frozen river stretches ahead.",
    tone: "reading",
  },
  {
    id: "winter_idle_river",
    scene: "winter",
    trigger: "WinterMountainScene — idle pause >10s on the river (NEW ambient hook)",
    text: "Take your time. The river is not going anywhere.",
    tone: "intimate",
    isNew: true,
  },

  // Revisit (when Winter has already been cleared)
  {
    id: "winter_revisit_bury",
    scene: "winter",
    trigger: "WinterMountainScene revisit — fork 2 was 'bury'",
    text: "The cairn is still standing.",
    tone: "wonder",
  },
  {
    id: "winter_revisit_pelt",
    scene: "winter",
    trigger: "WinterMountainScene revisit — fork 2 was 'pelt'",
    text: "The mountain remembers the weight you carried.",
    tone: "wonder",
  },
  {
    id: "winter_revisit_fallback",
    scene: "winter",
    trigger: "WinterMountainScene revisit — no fork 2 choice on record",
    text: "The mountain is quieter than you left it.",
    tone: "wonder",
  },

  // River beats (Act 1)
  {
    id: "winter_river_pine",
    scene: "winter",
    trigger: "WinterMountainScene.runRiverBeats(0) — type 'lift'",
    text: "A fallen pine blocks the path.",
    tone: "reading",
  },
  {
    id: "winter_river_ice",
    scene: "winter",
    trigger: "WinterMountainScene.runRiverBeats(1) — type 'step'",
    text: "The ice looks thin here. Place your feet carefully.",
    tone: "reading",
  },
  {
    id: "winter_river_branch",
    scene: "winter",
    trigger: "WinterMountainScene.runRiverBeats(2) — type 'duck'",
    text: "A low branch catches the light. Duck under it.",
    tone: "reading",
  },

  // Wayshrine (Heldur)
  {
    id: "winter_wayshrine_intro",
    scene: "winter",
    trigger: "WinterMountainScene.startHeldur() — Heldur fades in",
    text: "An old wayshrine. A knight stands frozen over it, armored in frost.",
    tone: "reading",
  },
  {
    id: "winter_heldur_ask_name",
    scene: "winter",
    trigger: "WinterMountainScene.runHeldurExchange(0) — type 'name'",
    text: "Ask his name.",
    tone: "instruction",
  },
  {
    id: "winter_heldur_ask_story",
    scene: "winter",
    trigger: "WinterMountainScene.runHeldurExchange(1) — type 'story'",
    text: "Ask his story.",
    tone: "instruction",
  },
  {
    id: "winter_heldur_ask_holdfast",
    scene: "winter",
    trigger: "WinterMountainScene.runHeldurExchange(2) — type 'Holdfast'",
    text: "Speak the name he last guarded.",
    tone: "intimate",
  },
  {
    id: "winter_heldur_eyes_open",
    scene: "winter",
    trigger: "WinterMountainScene — Heldur's eyes open after the third exchange",
    text: "His eyes open.",
    tone: "wonder",
  },

  // Cold decay → kindle (Act 1 → Act 2 transition)
  {
    id: "winter_cold_decay",
    scene: "winter",
    trigger: "WinterMountainScene — COLD_DECAY_NARRATOR fires when wolves draw near",
    text: "Wren — something moves in the trees. The cold is pressing in. Keep your candles lit.",
    tone: "urgent",
  },
  {
    id: "winter_kindle_prompt",
    scene: "winter",
    trigger: "WinterMountainScene.promptKindle() — candles dim, type 'kindle'",
    text: "The cold dims your light. Type 'kindle' to keep the candles burning.",
    tone: "urgent",
  },
  {
    id: "winter_kindle_steady",
    scene: "winter",
    trigger: "WinterMountainScene — 'kindle' completed, flames restored",
    text: "The flames steady. Press on.",
    tone: "intimate",
  },

  // Wave intros (Act 2)
  {
    id: "winter_wave1_intro",
    scene: "winter",
    trigger: "WinterMountainScene.startWave(0) — first wolf wave",
    text: "Type the wolves' names to drive them back. Hold Shift on the first letter to call a thunderclap.",
    tone: "instruction",
  },
  {
    id: "winter_wave2_intro",
    scene: "winter",
    trigger: "WinterMountainScene.startWave(1) — second wolf wave",
    text: "More eyes glint in the dark. The pack tightens.",
    tone: "urgent",
  },
  {
    id: "winter_wave3_intro",
    scene: "winter",
    trigger: "WinterMountainScene.startWave(2) — third wolf wave (boss)",
    text: "The snow shifts. They come faster now. Something larger watches.",
    tone: "urgent",
  },

  // Boss
  {
    id: "winter_boss_rise",
    scene: "winter",
    trigger: "WinterMountainScene.spawnBoss() — pack leader appears",
    text: "the pack leader rises. type its name to fell it.",
    tone: "urgent",
  },
  {
    id: "winter_boss_defeated",
    scene: "winter",
    trigger: "WinterMountainScene.onBossDefeated()",
    text: "the old one slumps. the trail breathes again.",
    tone: "wonder",
  },

  // Wave failure
  {
    id: "winter_wave_reset",
    scene: "winter",
    trigger: "WinterMountainScene.resetWave() — all candles snuffed",
    text: "the dark presses in. steady your hands and try again.",
    tone: "tender",
  },

  // Fox encounter (between waves)
  {
    id: "winter_fox_intro",
    scene: "winter",
    trigger: "WinterMountainScene — small white fox appears in clearing",
    text: "A clearing. A small white fox sits in the snow — hurt. She watches you without moving.",
    tone: "tender",
  },
  {
    id: "winter_fox_offer_light",
    scene: "winter",
    trigger: "WinterMountainScene — Wren offers light to the wounded fox",
    text: "You cup a little light in your palm. The fox takes one step toward its warmth, then waits.",
    tone: "tender",
  },
  {
    id: "winter_fox_give_space",
    scene: "winter",
    trigger: "WinterMountainScene — Wren gives the wounded fox room",
    text: "You step back and kneel. With room to turn away, the fox takes a step toward you.",
    tone: "tender",
  },
  {
    id: "winter_fox_light_trusted",
    scene: "winter",
    trigger: "WinterMountainScene — fox trusts Wren beside the offered light",
    text: "The fox's ear tilts toward your voice. For a moment she rests beside the small light. You leave her room to turn away.",
    tone: "tender",
  },
  {
    id: "winter_fox_space_trusted",
    scene: "winter",
    trigger: "WinterMountainScene — fox trusts the room Wren leaves her",
    text: "The fox's ear tilts toward your voice. You keep your hand open and let her choose the distance. She no longer flinches at your voice.",
    tone: "tender",
  },
  {
    id: "winter_fox_spared_ear",
    scene: "winter",
    trigger: "WinterMountainScene — chose to spare the fox",
    text: "The fox's ear tilts. She watches you from the treeline as you move on.",
    tone: "tender",
  },
  {
    id: "winter_fox_dismissed",
    scene: "winter",
    trigger: "WinterMountainScene — chose not to engage the fox",
    text: "The fox vanishes into the snow. The trail is quiet.",
    tone: "reading",
  },

  // Fork 1 — huntress vs fireflies
  {
    id: "winter_fork1_intro",
    scene: "winter",
    trigger: "WinterMountainScene — trail forks before Act 3",
    text: "The trail forks. Someone calls from the drift to your left. A trail of fireflies hovers to your right.",
    tone: "reading",
  },
  {
    id: "winter_huntress_intro",
    scene: "winter",
    trigger: "WinterMountainScene.startHuntressBranch() — huntress fades in",
    text: "A woman, half-buried in snow, lifts her head as you approach.",
    tone: "tender",
  },
  {
    id: "winter_huntress_passage1",
    scene: "winter",
    trigger: "WinterMountainScene huntress passage 1 — type 'free her hands'",
    text: "She speaks a few words in the wolf-tongue. The howls behind you fade.",
    tone: "wonder",
  },
  {
    id: "winter_huntress_passage2",
    scene: "winter",
    trigger: "WinterMountainScene huntress passage 2 — type 'she gives you her horn'",
    text: "She presses a spiral horn into your hand and gestures uphill.",
    tone: "tender",
  },
  {
    id: "winter_firefly_intro",
    scene: "winter",
    trigger: "WinterMountainScene.startFireflyBranch() — fireflies glow above the snow",
    text: "A drift of fireflies glows just above the snow.",
    tone: "wonder",
  },
  {
    id: "winter_firefly_passage1",
    scene: "winter",
    trigger: "WinterMountainScene firefly passage 1 — type 'follow the lights'",
    text: "The lights lead you to a hollow tree. A paper lantern waits inside; the fireflies settle behind its thin walls.",
    tone: "wonder",
  },
  {
    id: "winter_firefly_passage2",
    scene: "winter",
    trigger: "WinterMountainScene firefly passage 2 — type 'take the lantern'",
    text: "You lift the lantern from the hollow. Its three lights glow steadily in your hands.",
    tone: "tender",
  },

  // Fork 2 — bury vs pelt (aftermath of boss)
  {
    id: "winter_fork2_intro",
    scene: "winter",
    trigger: "WinterMountainScene.startFork2() — pack leader still",
    text: "The pack leader is still. What do you do?",
    tone: "intimate",
  },
  {
    id: "winter_bury_passage1",
    scene: "winter",
    trigger: "WinterMountainScene bury passage 1 — type 'carry the stones'",
    text: "Stone by stone, you build the cairn. The mountain is quiet.",
    tone: "tender",
  },
  {
    id: "winter_bury_passage2",
    scene: "winter",
    trigger: "WinterMountainScene bury passage 2 — type 'let him rest here'",
    text: "The pack will not follow here again.",
    tone: "wonder",
  },
  {
    id: "winter_pelt_passage1",
    scene: "winter",
    trigger: "WinterMountainScene pelt passage 1 — type 'claim the pelt'",
    text: "The old one's pelt is heavy with winter. You roll it carefully.",
    tone: "reading",
  },
  {
    id: "winter_pelt_passage2",
    scene: "winter",
    trigger: "WinterMountainScene pelt passage 2 — type 'carry it home'",
    text: "It smells of frost and old forests. It will mean something at the battle.",
    tone: "intimate",
  },

  // Fox companion gate (kindness check)
  {
    id: "winter_fox_companion_accept",
    scene: "winter",
    trigger: "WinterMountainScene — all 3 kindness conditions met, fox returns",
    text: "The small white fox pads back into the clearing. She watches you steadily.",
    tone: "tender",
  },
  {
    id: "winter_fox_companion_yes",
    scene: "winter",
    trigger: "WinterMountainScene — player whispers to the fox, she comes",
    text: "She steps forward. Her nose brushes your hand. She is coming with you.",
    tone: "tender",
  },
  {
    id: "winter_fox_companion_no",
    scene: "winter",
    trigger: "WinterMountainScene — player doesn't whisper, fox leaves",
    text: "She holds your gaze a moment longer. Then she slips into the pines.",
    tone: "tender",
  },

  // Near-miss kindness lines (2 of 3 conditions met)
  {
    id: "winter_nearmiss_no_fox",
    scene: "winter",
    trigger: "WinterMountainScene — huntress + bury done, but fox never spared",
    text: "The fox you passed on the trail has gone back into the pines. Only her tracks remain.",
    tone: "tender",
  },
  {
    id: "winter_nearmiss_no_huntress",
    scene: "winter",
    trigger: "WinterMountainScene — fox spared + bury done, but firefly fork taken",
    text: "The fox steps into the clearing, nose working. She looks past you — searching for something, or someone. She waits a long moment. Then turns back into the pines.",
    tone: "tender",
  },
  {
    id: "winter_nearmiss_pelt",
    scene: "winter",
    trigger: "WinterMountainScene — fox spared + huntress done, but pelt taken",
    text: "The fox pads to the clearing's edge. Her eye finds the pelt in your hands. She holds very still. Then she steps back. She is gone.",
    tone: "tender",
  },

  // True-name passage (realm clear)
  {
    id: "winter_truename_intro",
    scene: "winter",
    trigger: "WinterMountainScene.startTrueNamePassage() — final passage begins",
    text: "The mountain speaks. Type back what it says.",
    tone: "wonder",
  },
  {
    id: "winter_truename_reaction_1",
    scene: "winter",
    trigger: "WinterMountainScene — Runa's reaction after Wren types 'the winter mountain settles'",
    text: "The wind drops by half.",
    tone: "wonder",
  },
  {
    id: "winter_truename_reaction_2",
    scene: "winter",
    trigger: "WinterMountainScene — Runa's reaction after Wren types 'its old breath warms'",
    text: "Color creeps back into the stones.",
    tone: "wonder",
  },
  // (TRUE_NAME_REACTIONS[2] is an empty string in the code — third line has no narrator reaction by design.)

  // Almanac stamp (return to portal)
  {
    id: "winter_almanac_stamp",
    scene: "winter",
    trigger: "WinterMountainScene — return to portal, Almanac stamp fires",
    text: "A snowflake melts on the first seal.",
    tone: "wonder",
  },
];

// ─── SUNKEN BELL ──────────────────────────────────────────────────────────────
//
// §5.5.7 narration. 9 of these are now WIRED into SunkenBellScene via
// narration.say(id) (Connection Pass). Their `text` is reconciled 1:1 to the
// caption the scene already displayed, so wiring is zero-regression — the only
// change is that say(id) is now the playback path, so voice files drop in
// without touching the scene. Prose enrichment happens in a later review pass;
// because the lines are wired, enriching a `text` here auto-updates the
// caption. `sunken_olin_intro` stays UNWIRED: the scene has Olin speak
// directly with no Runa-narrator beat at his appearance.

const SUNKEN_LINES: readonly RunaLine[] = [
  {
    id: "sunken_intro_arrival",
    scene: "sunken",
    trigger: "SunkenBellScene.startArrival() — scene opens (wired)",
    text: "Wren, this place has been listening for a hundred years. Move slowly. The bell sets the pace.",
    tone: "reading",
    isNew: true,
  },
  {
    id: "sunken_olin_intro",
    scene: "sunken",
    trigger:
      "SunkenBellScene.startOlinNPC() — UNWIRED: scene has Olin speak directly, no Runa-narrator beat at his appearance. Candidate for a future inserted beat.",
    text: "An old merfolk priest sits on a pew. Half-deaf — the only one who survived the silencing because he could not hear the command. He gestures you closer.",
    tone: "tender",
    isNew: true,
  },
  {
    id: "sunken_olin_teach_activate",
    scene: "sunken",
    trigger: "SunkenBellScene.onOlinTeachComplete() — bell tolls, beat-lock engages (wired)",
    text: "The bell tolls. Watch the blue rhythm ring below. Start a word as it opens, then finish its letters freely.",
    tone: "instruction",
    isNew: true,
  },
  {
    id: "sunken_choir_wave1",
    scene: "sunken",
    trigger: "SunkenBellScene.startWave1() — the nave (wired)",
    text: "The nave stretches ahead. Shapes drift between the columns.",
    tone: "reading",
    isNew: true,
  },
  {
    id: "sunken_antiphon_intro",
    scene: "sunken",
    trigger: "SunkenBellScene.startAntiphon() — off-beat call-and-response wave (wired)",
    text: "The choir answers between the tolls. Start each word as the orange rhythm ring opens, then finish its letters freely.",
    tone: "instruction",
    isNew: true,
  },
  {
    id: "sunken_choir_wave2",
    scene: "sunken",
    trigger: "SunkenBellScene.startWave2() — escalation (wired)",
    text: "More come. One of them is different — restless, doubled.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "sunken_fork1_intro",
    scene: "sunken",
    trigger: "SunkenBellScene.startFork1() — Cathedral Doors fork (wired)",
    text: "The cathedral doors. Two ways through. Choose.",
    tone: "instruction",
    isNew: true,
  },
  {
    id: "sunken_warden_rise",
    scene: "sunken",
    trigger: "SunkenBellScene.startAct3() — Bell-Warden appears, eyes closed (wired)",
    text: "The Bell-Warden. Still. Waiting.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "sunken_warden_phase2",
    scene: "sunken",
    trigger: "SunkenBellScene.startWardenPhase2() — tempo doubles, mid-word de-sync (wired)",
    text: "The tide rises. The tempo doubles. Start each word on a blue pulse, then type every hyphen on another pulse. The letters between flow freely.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "sunken_warden_defeated",
    scene: "sunken",
    trigger: "SunkenBellScene.onWardenDefeated() — the bell falls silent (wired)",
    text: "A long silence. The bell, for the first time in a hundred years, falls quiet.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "sunken_truename_intro",
    scene: "sunken",
    trigger: "SunkenBellScene.startTrueNamePassage() — true-name passage begins (wired)",
    text: "The realm speaks. Type back its name.",
    tone: "wonder",
    isNew: true,
  },
];

// ─── CLOCKWORK FORGE ──────────────────────────────────────────────────────────
//
// §5.5.8 narration. 8 of these are now WIRED into ClockworkForgeScene via
// narration.say(id) (Connection Pass). Their `text` is reconciled 1:1 to the
// caption the scene already displayed, so wiring is zero-regression — say(id)
// is now the playback path, so voice files drop in without touching the scene.
// Prose enrichment happens in a later review pass; because the lines are wired,
// enriching a `text` here auto-updates the caption.
//
// `forge_gregor_intro` and `forge_gregor_teach` stay UNWIRED: at those beats an
// NPC (Old Gregor) speaks directly, so they are not Runa-narrator lines — the
// same rule that left Sunken's `sunken_olin_intro` unwired. They are kept here
// as a record of the beat and a candidate for a future inserted Runa line.
//
// `forge_intro_arrival` used to preserve the scene's old `Runa: "…"` caption
// styling, but the speaker-aware narration card now provides that label.

const FORGE_LINES: readonly RunaLine[] = [
  {
    id: "forge_intro_arrival",
    scene: "forge",
    trigger: "ClockworkForgeScene.startAct1Arrival() — scene opens in the heat (wired)",
    text: "Wren. The air here bites. Brass and iron. Something older underneath.",
    tone: "reading",
    isNew: true,
  },
  {
    id: "forge_gregor_intro",
    scene: "forge",
    trigger:
      "ClockworkForgeScene.startGregorConversation() — UNWIRED: Gregor speaks directly (NPC), no Runa-narrator beat at his appearance. Candidate for a future inserted beat.",
    text: "An old smith at the workbench — Gregor. He waves you over with a soot-black hand.",
    tone: "tender",
    isNew: true,
  },
  {
    id: "forge_gregor_teach",
    scene: "forge",
    trigger:
      "ClockworkForgeScene.gregorStep2() — UNWIRED: Gregor's lesson is NPC dialogue, left as sayRaw.",
    text: "Lowercase moves them. CAPITALS command them. Forge folk have known the difference for three centuries. Don't unlearn it.",
    tone: "instruction",
    isNew: true,
  },
  {
    id: "forge_wave1_intro",
    scene: "forge",
    trigger: "ClockworkForgeScene.startWave1() — first golems advance (wired)",
    text: "Three golems stir. Their names begin in a whisper and end in a SHOUT.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "forge_wave2_intro",
    scene: "forge",
    trigger:
      "ClockworkForgeScene.startWave2() — second wave; every command is mixed-case (wired)",
    text: "More iron wakes. Begin in lowercase. Finish with a SHOUT.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "forge_fork1_intro",
    scene: "forge",
    trigger: "ClockworkForgeScene.startFork1() — Smith Forn vs Apprentices' Cabal (wired)",
    text: "Forn would mend the bellows. The apprentices want them stopped until they can choose who gives the orders.",
    tone: "instruction",
    isNew: true,
  },
  {
    id: "forge_command_golem_rise",
    scene: "forge",
    trigger: "ClockworkForgeScene.startAct3() — Command-Golem rises from the steam (wired)",
    text: "The far end of the foundry shudders. Something massive rises from the steam.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "forge_command_golem_phase2",
    scene: "forge",
    trigger: "ClockworkForgeScene.startBossPhase2() — Shift-switching escalates (wired)",
    text: "The golem’s eye blazes brass-gold. It will only listen to capitals.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "forge_command_golem_defeated",
    scene: "forge",
    trigger:
      "ClockworkForgeScene.bossDefeated() — the Command-Golem falls; doubles as the realm's true-name line (wired)",
    text: "the forge breathes. the brass remembers. its makers are remembered.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "forge_truename_intro",
    scene: "forge",
    trigger: "ClockworkForgeScene.startTrueNamePassage() — true-name passage begins (wired)",
    text: "One last passage. Type it to leave the forge behind.",
    tone: "wonder",
    isNew: true,
  },
];

// ─── SKY-ISLAND OF LANTERNS ───────────────────────────────────────────────────
//
// §5.5.8 narration. 7 of these are now WIRED into SkyIslandScene via
// narration.say(id) (Connection Pass). Their `text` is reconciled 1:1 to the
// caption the scene already displayed, so wiring is zero-regression — say(id)
// is now the playback path, so voice files drop in without touching the scene.
//
// 3 stay UNWIRED:
//   • sky_temple1_intro — the temple intros are a dynamic array (templeNames[idx]
//     in startTemple), one setNarrator call serving all five gates; wiring would
//     need per-temple lines (sky_temple1..5_intro), a future expansion.
//   • sky_temple5_complete — the scene has no "island lifts" beat; after the
//     fifth temple it goes straight to Fork 1. Drafted-but-no-beat.
//   • sky_scholar_spirit_phase2 — the boss-phase captions interpolate the live
//     riddle text (`The spirit asks again: "<riddle>"`), so there is no static
//     caption to byte-match. The riddle phases stay setNarrator.
// (Same rules that left Sunken's sunken_olin_intro and its dynamic passage text
// as setNarrator.)

const SKY_LINES: readonly RunaLine[] = [
  {
    id: "sky_intro_arrival",
    scene: "sky",
    trigger: "SkyIslandScene.startAct1() — scene opens in golden air (wired)",
    text: "Wren — careful. The island floats. The lanterns never go out here. Something tends them.",
    tone: "reading",
    isNew: true,
  },
  {
    id: "sky_lantern_lighter_intro",
    scene: "sky",
    trigger:
      "SkyIslandScene.startLanternLighter() — Runa narrates the Lantern-Lighter's appearance before she speaks (wired); her LIGHTER_LINE_* dialogue stays sayRaw",
    text: "Beneath the hanging lights, the Lantern-Lighter glows within a paper lantern.",
    tone: "tender",
    isNew: true,
  },
  {
    id: "sky_temple1_intro",
    scene: "sky",
    trigger:
      "SkyIslandScene.startTemple() — UNWIRED: temple intros are a dynamic array (templeNames[idx]); one call serves all five gates. Future: split into sky_temple1..5_intro.",
    text: "A phrase is inscribed on the lantern's rim. Read it whole — the lanterns rise as you do.",
    tone: "instruction",
    isNew: true,
  },
  {
    id: "sky_temple5_complete",
    scene: "sky",
    trigger:
      "SkyIslandScene.onTempleCleared() — UNWIRED: no 'island lifts' beat exists; after the fifth temple the scene goes straight to Fork 1. Drafted-but-no-beat.",
    text: "Five temples lit. The island lifts a little higher. The wind warms.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "sky_fork1_intro",
    scene: "sky",
    trigger: "SkyIslandScene.startFork1() — Scholar Etta vs steal the flame (wired)",
    text: "Etta offers her ledger for your help. Steal a spark instead and the beacon will dim.",
    tone: "instruction",
    isNew: true,
  },
  {
    id: "sky_scholar_spirit_rise",
    scene: "sky",
    trigger: "SkyIslandScene.startAct3() — the Scholar-Spirit waits at the summit (wired)",
    text: "Above the terrace, scrolls orbit a shape that is almost human. The Scholar-Spirit waits.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "sky_scholar_spirit_phase2",
    scene: "sky",
    trigger:
      "SkyIslandScene.startBossPhase2() — UNWIRED: caption interpolates the live riddle (`The spirit asks again: \"<riddle>\"`), no static text to byte-match.",
    text: "She asks again. Each word matters. She is patient — but not infinitely.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "sky_scholar_spirit_defeated",
    scene: "sky",
    trigger:
      "SkyIslandScene.onBossDefeated() — the spirit dissolves; doubles as the realm's true-name line (wired)",
    text: "the sky remembers every page that ever lit. nothing burned is truly gone.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "sky_truename_intro",
    scene: "sky",
    trigger: "SkyIslandScene.startTrueNamePassage() — true-name passage begins (wired)",
    text: "The island speaks. Type back its name.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "sky_almanac_stamp",
    scene: "sky",
    trigger: "SkyIslandScene.startEnding() — almanac stamps the page (wired)",
    text: "The light from the summit follows your hand across the page.",
    tone: "intimate",
    isNew: true,
  },
];

// ─── HAUNTED WOOD ─────────────────────────────────────────────────────────────
//
// §5.5.8 narration. 9 of these are now WIRED into HauntedWoodScene via
// narration.say(id) (Connection Pass). Their `text` is reconciled 1:1 to the
// caption the scene already displayed, so wiring is zero-regression — say(id)
// is now the playback path, so voice files drop in without touching the scene.
//
// wood_inga_intro stays UNWIRED: at her appearance Inga (an NPC) speaks first
// ("i don't know my name."), with no Runa-narrator beat — the same rule that
// left Sunken's sunken_olin_intro unwired. Kept here as a record of the beat.

const WOOD_LINES: readonly RunaLine[] = [
  {
    id: "wood_intro_arrival",
    scene: "wood",
    trigger: "HauntedWoodScene.startArrival() — scene opens in fog (wired)",
    text: "Wren. This place remembers everything. Move carefully. Speak only when spoken to.",
    tone: "reading",
    isNew: true,
  },
  {
    id: "wood_inga_intro",
    scene: "wood",
    trigger:
      "HauntedWoodScene.startIngaNPC() — UNWIRED: Inga (an NPC) speaks first at her appearance, no Runa-narrator beat. Kept as a record / future inserted beat.",
    text: "A small ghost stands between paths. She does not remember her name. She hopes you can find it for her.",
    tone: "tender",
    isNew: true,
  },
  {
    id: "wood_crossroads1_intro",
    scene: "wood",
    trigger: "HauntedWoodScene.startCrossroads1() — first crossroads encounter (wired)",
    text: "The dot (·) hides punctuation. Type the mark for where the ghost comes from: above, a period; below, an exclamation; left, a comma; right, a question mark. Type the other letters as shown.",
    tone: "instruction",
    isNew: true,
  },
  {
    id: "wood_crossroads2_intro",
    scene: "wood",
    trigger: "HauntedWoodScene.startCrossroads2() — second crossroads (wired)",
    text: "The cold deepens. The shrine pulses faintly.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "wood_fork1_intro",
    scene: "wood",
    trigger: "HauntedWoodScene.startFork1() — shrine fork (offering vs bone-flute) (wired)",
    text: "An offering may help the lost ghost remember. Or take the bone-flute from the shrine's hollow; the ghosts will grow restless.",
    tone: "instruction",
    isNew: true,
  },
  {
    id: "wood_ghost_king_rise",
    scene: "wood",
    trigger: "HauntedWoodScene.startAct3() — the throne reveals; the Ghost-King appears (wired)",
    text: "The trees part. A wider clearing. A throne of tangled roots.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "wood_ghost_king_phase2",
    scene: "wood",
    trigger: "HauntedWoodScene.startBossCapstone() — every-punctuation passage begins (wired)",
    text: "The Ghost-King speaks his last words.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "wood_ghost_king_defeated",
    scene: "wood",
    trigger: "HauntedWoodScene.onFinalPassageComplete() — Ghost-King dissolves (wired)",
    text: "The Ghost-King dissolves into the mist.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "wood_truename_intro",
    scene: "wood",
    trigger: "HauntedWoodScene.startFinalPassage() — true-name passage begins (wired)",
    text: "Type the realm's true name — word by word.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "wood_almanac_stamp",
    scene: "wood",
    trigger: "HauntedWoodScene.startEnding() — almanac stamps the page (wired)",
    text: "The letters spell “Again”, Wren. His army is at the wall. Come home.",
    tone: "intimate",
    isNew: true,
  },
];

// ─── AMBIENT (realm-agnostic combat support) ──────────────────────────────────
//
// These fire from any realm when the player needs gentle support — currently
// the Heart meter sustained low. Tender by design; never urgent. Cycled at
// random so the same line doesn't repeat across realms in one session.

const AMBIENT_LINES: readonly RunaLine[] = [
  {
    id: "ambient_low_heart_steady",
    scene: "ambient",
    trigger: "Heart meter sustained below threshold during combat",
    text: "Steady your hands, Wren. The letters will wait for you.",
    tone: "tender",
    isNew: true,
  },
  {
    id: "ambient_low_heart_breathe",
    scene: "ambient",
    trigger: "Heart meter sustained below threshold during combat",
    text: "Breathe. There is time.",
    tone: "tender",
    isNew: true,
  },
  {
    id: "ambient_low_heart_kind",
    scene: "ambient",
    trigger: "Heart meter sustained below threshold during combat",
    text: "Easy now. Even Runa was new to the keys once.",
    tone: "tender",
    isNew: true,
  },
];

// ─── EXPORT ───────────────────────────────────────────────────────────────────

// ─── GREAT BATTLE OF HOLDFAST (finale) ────────────────────────────────────────
//
// §5.5.11 narration. These lines were AUTHORED during the Connection Pass — the
// finale had no runaLines entries before, only inline setNarrator() captions.
// Each line's `text` byte-matches the caption GreatBattleScene already displayed
// (verified against origin/main), so wiring is zero-regression — say(id) is now
// the voice-ready path. The finale's narration is heavily satchel-conditional
// (per-ally, per-relic, per-companion §5.5.11 branches); each branch is its own
// static caption, so each is its own line.
//
// 5 captions stay UNWIRED because they are dynamic (template literals /
// variables): the per-wave `The ${waveDef.label} pour over the wall.`,
// `waveDef.companionLine`, the relic `descLine`, and the two
// `Hold Shift … ${spellWord}` prompts.

const FINALE_LINES: readonly RunaLine[] = [
  {
    id: "finale_phase1_arrival",
    scene: "finale",
    trigger: "GreatBattleScene.startPhase1() — Holdfast at dusk (wired)",
    text: "Holdfast. The last wall, and the light failing. They are coming.",
    tone: "reading",
    isNew: true,
  },
  {
    id: "finale_phase1_walked_alone",
    scene: "finale",
    trigger: "GreatBattleScene.startPhase1() — zero-allies 'Walked Alone' branch (wired)",
    text: "Runa's voice, steady in the dark. No one beside you but the keys. You stand alone — and that is enough.",
    tone: "intimate",
    isNew: true,
  },
  {
    id: "finale_ally_untethered_wind",
    scene: "finale",
    trigger: "GreatBattleScene.startPhase1() — Untethered Wind ally modifier (wired)",
    text: "Enemy banners fall in a wind from nowhere. It is with you.",
    tone: "reading",
    isNew: true,
  },
  {
    id: "finale_ally_firefly_lantern",
    scene: "finale",
    trigger: "GreatBattleScene.startPhase1() — Firefly Lantern ally modifier (wired)",
    text: "Firefly Lantern — dawn reaches the wall early. Their words burn clearer.",
    tone: "reading",
    isNew: true,
  },
  {
    id: "finale_ally_hunters_horn",
    scene: "finale",
    trigger: "GreatBattleScene — Hunter's Horn ally interrupt (wired)",
    text: "Hunter's Horn — Sigrid sounds it. One of them falters.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_phase1_lord_arrives",
    scene: "finale",
    trigger: "GreatBattleScene.runNextWave() — the Quiet Lord arrives (wired)",
    text: "He is here.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_ally_etta_ledger",
    scene: "finale",
    trigger: "GreatBattleScene — Etta's Ledger ally auto-complete (wired)",
    text: "Etta's Ledger — she marks one down.",
    tone: "reading",
    isNew: true,
  },
  {
    id: "finale_ally_ghost_king",
    scene: "finale",
    trigger: "GreatBattleScene — Ghost-King ally column (wired)",
    text: "The Ghost-King keeps his word. One shadow falls back.",
    tone: "reading",
    isNew: true,
  },
  {
    id: "finale_relic_bells_tongue",
    scene: "finale",
    trigger: "GreatBattleScene.startPhase2a() — Bell's Tongue one-shot (wired)",
    text: "Bell's Tongue — one toll rings across the courtyard. He staggers.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_relic_sabotage_wrench",
    scene: "finale",
    trigger: "GreatBattleScene.startPhase2a() — Sabotage-Wrench jam (wired)",
    text: "The Wrench jams his armor. He speaks half a word and stops.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_relic_sabotage_wrench_wave",
    scene: "finale",
    trigger: "GreatBattleScene.runNextWave() — Sabotage-Wrench shortens Phase-1 echo words (wired)",
    text: "Sabotage-Wrench — the echo-words catch and shorten.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_phase2_unmake",
    scene: "finale",
    trigger: "GreatBattleScene.startPhase2a() — default duel open (wired)",
    text: "He speaks to unmake. Answer him.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_relic_tether_cord",
    scene: "finale",
    trigger: "GreatBattleScene.startPhase2b() — Tether-Cord bind (wired)",
    text: "The Tether Cord pulls taut. He is bound — one beat.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_phase2_breaks_free",
    scene: "finale",
    trigger: "GreatBattleScene.startPhase2b() — Lord breaks the bind (wired)",
    text: "He breaks free. Answer him again.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_relic_master_key",
    scene: "finale",
    trigger: "GreatBattleScene.runPhase2bRounds() — Master-Key corridor (wired)",
    text: "The Master Key finds a lock in the gate.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_companion_glass_fish",
    scene: "finale",
    trigger: "GreatBattleScene — Glass-fish lights the passage (wired)",
    text: "The glass-fish lights a path through his shadow.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_companion_lantern_moth",
    scene: "finale",
    trigger: "GreatBattleScene — Lantern-moth lights the throne (wired)",
    text: "The lantern-moth finds a thin spot in his shadow.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_relic_windphrase_chant",
    scene: "finale",
    trigger: "GreatBattleScene.runWhirlwindAttack() — Wind-Phrase + Quiet Chant cancel (wired)",
    text: "Wind-Phrase and Quiet Chant intertwine. The air goes still — his whirlwind dies before it rises.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_phase2_whirlwind",
    scene: "finale",
    trigger: "GreatBattleScene.runWhirlwindAttack() — whirlwind rises (uncanceled) (wired)",
    text: "He raises a whirlwind. Plant your feet.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_companion_wisp_cat",
    scene: "finale",
    trigger: "GreatBattleScene — Wisp-cat flank (wired)",
    text: "The wisp-cat finds a path around him. Take it.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_phase2_wavers",
    scene: "finale",
    trigger: "GreatBattleScene — the Lord wavers (wired)",
    text: "He wavers.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_phase3_word_burns",
    scene: "finale",
    trigger: "GreatBattleScene — the final word lands (wired)",
    text: "The word on him burns.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_companion_songbird",
    scene: "finale",
    trigger: "GreatBattleScene — Brass songbird hint on stall (wired)",
    text: "The songbird sings ahead. Listen —",
    tone: "tender",
    isNew: true,
  },
  {
    id: "finale_loss_we_begin_again",
    scene: "finale",
    trigger: "GreatBattleScene.runLossEnding() — candles out, the canon loss ending (wired)",
    text: "The last candle goes out. In the dark, you hear Runa whisper, “Well, we begin again, then.”",
    tone: "intimate",
    isNew: true,
  },
  // §5.5.11 counter-loadout — the Lord channels a facet of each minion Wren
  // overcame. A relic counters it; otherwise Wren must turn it aside in time.
  {
    id: "finale_facets_intro",
    scene: "finale",
    trigger: "GreatBattleScene.startFacetPhase() — the Lord channels the overcome (wired)",
    text: "He wears the echoes of the places you crossed. Watch his cloak.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_facet_cold_telegraph",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Cold facet telegraph (wired)",
    text: "The mountain's cold pours off him.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_facet_cold_countered",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Cold neutralized by the Pelt (wired)",
    text: "The Pelt of the Old One drinks the cold. It breaks on you and fails.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_facet_toll_telegraph",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Toll facet telegraph (wired)",
    text: "A drowned bell tolls inside his chest.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_facet_toll_countered",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Toll neutralized (wired)",
    text: "Iron answers iron. The ringing dies away.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_facet_armor_telegraph",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Armor facet telegraph (wired)",
    text: "Brass plates close over him, golem-hard.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_facet_armor_countered",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Armor neutralized (wired)",
    text: "The forge's own tool finds the seam. The armor falls open.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_facet_light_telegraph",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Light facet telegraph (wired)",
    text: "He flares — a blinding lantern-glare.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_facet_light_countered",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Light neutralized (wired)",
    text: "Your own light meets his, gentle and unafraid. You see clearly.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_facet_grief_telegraph",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Grief facet telegraph (wired)",
    text: "The wood's old grief rises off him in a whisper.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_facet_grief_countered",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Grief neutralized (wired)",
    text: "The Ghost-King’s promise holds. His ghosts stand with you.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_facet_grief_flute",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetSequence() — Bone Flute answers Grief",
    text: "The flute is silent. The ghosts recognize it and answer.",
    tone: "wonder",
    isNew: true,
  },
  {
    id: "finale_facet_held",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetChallenge() — Wren survives an uncountered facet (wired)",
    text: "You turn it aside. The light holds.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_facet_lands",
    scene: "finale",
    trigger: "GreatBattleScene.runFacetChallenge() — uncountered facet lands, a candle lost (wired)",
    text: "It lands. A candle gutters and goes dark.",
    tone: "urgent",
    isNew: true,
  },
  {
    id: "finale_kindness_slip",
    scene: "finale",
    trigger: "GreatBattleScene.chargeKindnessMiss() — a slip in the kindness duel (wired)",
    text: "Mercy asks for a clean hand. The slip costs you a candle.",
    tone: "instruction",
    isNew: true,
  },
];

export const RUNA_LINES: readonly RunaLine[] = [
  ...TITLE_LINES,
  ...OPENING_LINES,
  ...HUB_LINES,
  ...WINTER_LINES,
  ...SUNKEN_LINES,
  ...FORGE_LINES,
  ...SKY_LINES,
  ...WOOD_LINES,
  ...AMBIENT_LINES,
  ...FINALE_LINES,
];

/** Pick a random low-Heart ambient line, for the scene to render as a caption. */
export function pickLowHeartLine(): RunaLine {
  const pool = AMBIENT_LINES.filter((l) =>
    l.id.startsWith("ambient_low_heart_"),
  );
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Lookup a Runa line by ID. Returns undefined if not found. */
export function getRunaLine(id: string): RunaLine | undefined {
  return RUNA_LINES.find((line) => line.id === id);
}

/** All lines in a given scene, in declaration order. */
export function getRunaLinesForScene(scene: RunaScene): readonly RunaLine[] {
  return RUNA_LINES.filter((line) => line.scene === scene);
}
