// Gender-aware pronoun helper so Almanac prose, realm lore, and narrative
// beats honor `saveState.wrenGender` ("girl" | "boy" | null -> neutral "they").
//
// Tokens:
//   {subj} / {Subj}   -> he / she / they  (He / She / They)
//   {obj}  / {Obj}    -> him / her / them (Him / Her / Them)
//   {poss} / {Poss}   -> his / her / their (His / Her / Their)
//   {possp} / {Possp} -> his / hers / theirs
//   {refl} / {Refl}   -> himself / herself / themselves
//   {kid}  / {Kid}    -> lad / lass / kid
//   {s}               -> "s" for singular (he/she), "" for plural (they)
//   {was}             -> "was" for he/she, "were" for they
//   {is}              -> "is" for he/she, "are" for they
//   {has}             -> "has" for he/she, "have" for they

export type WrenGender = "girl" | "boy" | null | undefined;

interface PronounSet {
  subj: string;
  obj: string;
  poss: string;
  possp: string;
  refl: string;
  kid: string;
  s: string;
  was: string;
  is: string;
  has: string;
}

const BOY: PronounSet = {
  subj: "he",
  obj: "him",
  poss: "his",
  possp: "his",
  refl: "himself",
  kid: "lad",
  s: "s",
  was: "was",
  is: "is",
  has: "has",
};

const GIRL: PronounSet = {
  subj: "she",
  obj: "her",
  poss: "her",
  possp: "hers",
  refl: "herself",
  kid: "lass",
  s: "s",
  was: "was",
  is: "is",
  has: "has",
};

const NEUTRAL: PronounSet = {
  subj: "they",
  obj: "them",
  poss: "their",
  possp: "theirs",
  refl: "themselves",
  kid: "kid",
  s: "",
  was: "were",
  is: "are",
  has: "have",
};

function cap(s: string): string {
  return s.length > 0 ? s[0]!.toUpperCase() + s.slice(1) : s;
}

export function getPronouns(gender: WrenGender): PronounSet {
  if (gender === "boy") return BOY;
  if (gender === "girl") return GIRL;
  return NEUTRAL;
}

export function formatWrenText(text: string, gender: WrenGender): string {
  const p = getPronouns(gender);
  return text.replace(
    /\{(Subj|subj|Obj|obj|Poss|poss|Possp|possp|Refl|refl|Kid|kid|s|was|is|has)\}/g,
    (_, token: string) => {
      switch (token) {
        case "subj": return p.subj;
        case "Subj": return cap(p.subj);
        case "obj": return p.obj;
        case "Obj": return cap(p.obj);
        case "poss": return p.poss;
        case "Poss": return cap(p.poss);
        case "possp": return p.possp;
        case "Possp": return cap(p.possp);
        case "refl": return p.refl;
        case "Refl": return cap(p.refl);
        case "kid": return p.kid;
        case "Kid": return cap(p.kid);
        case "s": return p.s;
        case "was": return p.was;
        case "is": return p.is;
        case "has": return p.has;
        default: return token;
      }
    },
  );
}
