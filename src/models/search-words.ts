import { foldText } from "./filters";
import type { Audience, Session } from "./session";

/** One thing a search asks for: a session matches if its text has any of `text`, or its group is in `audiences`. */
interface Term {
  text: string[];
  audiences?: Audience[];
}

const KIDS: Term = { text: ["kid", "child"], audiences: ["youth", "preschool", "family"] };
const TOTS: Term = { text: ["toddler", "baby", "parent tot"], audiences: ["preschool"] };
const SENIORS: Term = { text: ["senior", "older adult"], audiences: ["older"] };
const TEENS: Term = { text: ["teen"], audiences: ["teen"] };
const SWIM: Term = { text: ["swim"] };
const SKATE: Term = { text: ["skat"] }; // Fun Skate, Figure Skating
const LANES: Term = { text: ["lap", "lane"] };
const CYCLE: Term = { text: ["spin", "cycle"] };
const AQUAFIT: Term = { text: ["aquafit"] };
const TABLE_TENNIS: Term = { text: ["ping pong", "table tennis"] };
const MAH_JONGG: Term = { text: ["mahjong", "mah jong"] };

/**
 * Everyday words the City's titles don't use, and the words on the cards' ages pills.
 * Keys are folded (foldText), up to three words. Keep each entry matching at least what
 * its own word does, so adding one never hides a result.
 */
const SYNONYMS = new Map<string, Term>([
  ["swimming", SWIM],
  ["public swim", SWIM],
  ["public swimming", SWIM],
  ["skating", SKATE],
  ["ice skate", SKATE],
  ["ice skating", SKATE],
  ["public skate", SKATE],
  ["public skating", SKATE],
  ["lap", LANES],
  ["laps", LANES],
  ["ping pong", TABLE_TENNIS],
  ["pingpong", TABLE_TENNIS],
  ["spin", CYCLE],
  ["spinning", CYCLE],
  ["water aerobics", AQUAFIT],
  ["aqua aerobics", AQUAFIT],
  ["mahjong", MAH_JONGG],
  ["dancing", { text: ["danc"] }],
  ["kid", KIDS],
  ["kids", KIDS],
  ["child", KIDS],
  ["children", KIDS],
  ["toddler", TOTS],
  ["toddlers", TOTS],
  ["preschool", { text: ["preschool"], audiences: ["preschool"] }],
  ["teen", TEENS],
  ["teens", TEENS],
  ["family", { text: ["famil"], audiences: ["family"] }],
  ["families", { text: ["famil"], audiences: ["family"] }],
  ["senior", SENIORS],
  ["seniors", SENIORS],
  ["all ages", { text: ["all ages"], audiences: ["all"] }],
]);

/** Words that say nothing about which session: skipped unless they're the whole search. */
const FILLER = new Set([
  "drop in",
  "dropin",
  "class",
  "classes",
  "for",
  "and",
  "the",
  "at",
  "with",
]);

const LONGEST_PHRASE = 3;

/** "Swims" also finds "swim"; the word itself always counts. */
const plain = (word: string): Term => ({
  text: word.length > 3 && /[^s]s$/.test(word) ? [word, word.slice(0, -1)] : [word],
});

/** A search as terms, every one of which must match (see matchesTerms). */
export function parseQuery(q: string): Term[] {
  const words = foldText(q).split(" ").filter(Boolean);
  const terms: Term[] = [];
  const skipped: Term[] = [];
  for (let i = 0; i < words.length;) {
    let size = Math.min(LONGEST_PHRASE, words.length - i);
    let phrase = words.slice(i, i + size).join(" ");
    while (size > 1 && !SYNONYMS.has(phrase) && !FILLER.has(phrase)) {
      size--;
      phrase = words.slice(i, i + size).join(" ");
    }
    if (FILLER.has(phrase)) skipped.push(plain(phrase));
    else terms.push(SYNONYMS.get(phrase) ?? plain(phrase));
    i += size;
  }
  return terms.length > 0 ? terms : skipped;
}

type Searchable = Pick<Session, "searchText" | "audience">;

const matchesTerm = (s: Searchable, { text, audiences }: Term) =>
  text.some((t) => s.searchText.includes(t)) ||
  (s.audience !== null && !!audiences?.includes(s.audience));

export const matchesTerms = (s: Searchable, terms: readonly Term[]) =>
  terms.every((term) => matchesTerm(s, term));

/** Edits from `a` to `b`: a letter added, dropped or changed, or two neighbours swapped ("pickelball" is 1 off). */
function distance(a: string, b: string): number {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        last[j] + 1,
        row[j - 1] + 1,
        last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? before[j - 2] + 1 : 99,
      );
    }
    before = last;
    last = row;
  }
  return last[b.length];
}

/**
 * A likely spelling for a search that found nothing ("pickelball" -> "pickleball"): each word
 * no session has becomes the closest word one does, or an everyday word above. Null if every
 * word is already known, or one has nothing close. Only for empty results: it reads every session.
 */
export function suggestQuery(sessions: readonly Searchable[], q: string): string | null {
  const counts = new Map<string, number>();
  for (const key of SYNONYMS.keys()) if (!key.includes(" ")) counts.set(key, 0);
  for (const { searchText } of sessions) {
    for (const word of searchText.split(" ")) counts.set(word, (counts.get(word) ?? 0) + 1);
  }

  let changed = false;
  const words = foldText(q).split(" ").filter(Boolean);
  const fixed: string[] = [];
  for (const word of words) {
    const terms = parseQuery(word);
    if (FILLER.has(word) || sessions.some((s) => matchesTerms(s, terms))) {
      fixed.push(word);
      continue;
    }
    // Short words are too close to too many others.
    const allowed = word.length < 4 ? 0 : word.length < 7 ? 1 : 2;
    let best: { word: string; edits: number; count: number } | null = null;
    for (const [candidate, count] of counts) {
      // People rarely get the first letter wrong, and it rules out most of the list.
      if (candidate[0] !== word[0] || candidate.length < 4) continue;
      if (Math.abs(candidate.length - word.length) > allowed) continue;
      const edits = distance(word, candidate);
      if (edits > allowed) continue;
      if (!best || edits < best.edits || (edits === best.edits && count > best.count)) {
        best = { word: candidate, edits, count };
      }
    }
    if (!best) return null;
    fixed.push(best.word);
    changed = true;
  }
  return changed ? fixed.join(" ") : null;
}
