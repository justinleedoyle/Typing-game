// What the Almanac says about each realm. Authored separately from the
// scene code so the prose can be revised without touching gameplay.
//
// Wren pronouns use {subj}/{obj}/{poss}/{refl}/{kid} tokens resolved via
// formatWrenText() so the Almanac honors saveState.wrenGender.

export interface RealmLore {
  title: string;
  intro: string;
  endings: Record<string, string>;
}

export const REALM_LORE: Record<string, RealmLore> = {
  "winter-mountain": {
    title: "The Winter Mountain",
    intro:
      "Wren stepped through the first portal into a cold dawn. The pines were dark, the snow waist-deep, and the old one was already stirring.",
    endings: {
      huntress:
        "At the fork {subj} turned aside to free Sigrid, a huntress buried in the drifts. She spoke a few words in the wolf-tongue and the howls behind {obj} fell quiet. She gave {obj} her spiral horn before {subj} climbed on.",
      firefly:
        "At the fork {subj} followed three patient fireflies up between the pines. They came to rest inside a paper lantern hidden in a hollow tree, and {subj} carried it down the mountain with {obj}.",
      bury:
        "{Subj} buried the old wolf under a cairn of flat stones. It took a long time. The mountain was very quiet when {subj} finished.",
      pelt:
        "{Subj} carried the old wolf's pelt down the mountain. It was heavy with winter. {Subj} told {refl} it was only weight.",
      fox:
        "A snow-fox had been watching from the treeline since {subj} arrived. When {subj} finally paused and spoke to her, she followed {obj} back through the portal without hesitation.",
    },
  },

  "sunken-bell": {
    title: "The Sunken Bell",
    intro:
      "The second portal opened underwater — or nearly so. The kingdom of Tide-Glass sat on the seafloor, its glass spires green with old light, and its bell had not rung in a hundred years.",
    endings: {
      chant:
        "{Subj} learned the quiet chant of the bell-keepers and rang the bell gently, on the beat, until the drowned things retreated into the dark.",
      force:
        "When the drowned choir barred the doorway, {subj} answered the silence with a sharp, heavy word. The bronze doors groaned apart, and the tide shifted out of {poss} way.",
      "free-king":
        "King Aurland had been imprisoned inside the bell's voice since the silence began. Wren unspoke the binding word by word. The king surfaced, gasping, and pressed his trident token into Wren's palm.",
      "claim-tongue":
        "{Subj} climbed inside the bell and took its iron tongue for {refl}. The bell went silent for good. The tide receded. {Subj} {was} not sure whether that was a kindness.",
      glass:
        "A glass-fish had been following {obj} since the harbor. When {subj} freed King Aurland, the fish darted forward and pressed itself against {poss} satchel.",
    },
  },

  "clockwork-forge": {
    title: "The Clockwork Forge",
    intro:
      "The third portal opened in a wall of heat. The Forge had been running for three hundred years with no one at the bellows, and the golems had started giving themselves orders.",
    endings: {
      forn:
        "The smith Forn had been locked in a gear-room for a week. Wren typed the lock open and Forn walked out, still covered in soot, and handed {obj} his spare hammer.",
      cabal:
        "A cabal of older golems had been sabotaging the furnace to slow production. Wren gave them the sabotage wrench they asked for.",
      peaceful:
        "{Subj} gave the peaceful order. The golems stood down in unison. The Forge went quiet for the first time in three centuries.",
      fought:
        "{Subj} fought {poss} way to the core furnace and pulled the golem-heart from the socket. The golems froze mid-step.",
      songbird:
        "A brass songbird had been sitting in a high corner of the Forge since anyone could remember. When the golems fell silent, it flew down and landed on {poss} shoulder and sang one note.",
    },
  },

  "sky-island": {
    title: "The Sky-Island of Lanterns",
    intro:
      "The fourth portal opened in golden air. The island had been tethered too low for years, and the lanterns the scholars hung from every surface were running out of moths.",
    endings: {
      "help-etta":
        "Scholar Etta had been trying to finish her sky-chart for forty years and was very nearly done. Wren typed the last measurements for her. She pressed her ledger into {poss} hands.",
      beacon:
        "{Subj} struck the beacon with a beacon-spark that had been sitting uncharged in a cabinet for decades. The light reached the mountain scholars on the next island.",
      "answer-kindly":
        "The wind asked {obj} a question in old sky-speech. {Subj} answered it kindly. It gave {obj} the wind-phrase scroll and left.",
      "cut-tether":
        "{Subj} cut the mooring cord that had kept the island too low. It rose slowly at first, then faster, until the scholars were cheering from the railings.",
      moth:
        "A lantern-moth had been watching {obj} from the beacon since {subj} arrived. When the island rose, she flew down and folded her wings against {poss} satchel.",
    },
  },

  "haunted-wood": {
    title: "The Haunted Wood",
    intro:
      "The fifth portal opened into fog. The wood had been haunted for two hundred years — not because anything bad lived there, but because no one had told the ghosts they could go.",
    endings: {
      offering:
        "At the crossroads shrine {subj} left an offering {subj} could not spare. Something warm answered from inside the stone. Inga the ghost-keeper told {obj} her true name.",
      "bone-flute":
        "{Subj} took the bone flute from the shrine instead of leaving anything. The ghosts recognized it immediately and gave {obj} room.",
      bargain:
        "The Ghost-King offered {obj} a bargain: speak your true name, and I will speak mine. Wren did. The ghosts had somewhere to go at last.",
      "light-grove":
        "{Subj} lit the grove. The light was enough — the ghosts dispersed into it like breath in cold air.",
      "wisp-cat":
        "The wisp-cat had been circling {obj} since the crossroads. When the bargain was sealed, she pressed her glowing side against {poss} ankle and followed {obj} home.",
    },
  },
};

export const REALM_ORDER = [
  "winter-mountain",
  "sunken-bell",
  "clockwork-forge",
  "sky-island",
  "haunted-wood",
];
