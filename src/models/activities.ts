import { foldText } from "./filters";

export interface Activity {
  /** Its page: /swim. */
  slug: string;
  /** The search it runs, matched against titles the way the search box is ("swim": Lane Swim, Leisure Swim). */
  q: string;
  /** The chip. */
  label: string;
  /** Its page's H1 and title. */
  h1: string;
  /** Its page's meta description. */
  description: string;
  /** One line under the H1. */
  intro: string;
  /** A few words on the activity itself, under the list: the page's own text, not the template's. */
  about: string;
  /** An emoji shown before the chip and card title (decoration: the name is always beside it). */
  icon: string;
}

// No pickleball emoji exists; 🎾 is the nearest racquet-and-ball one (🏓 is table tennis).
const ICON: Record<string, string> = {
  pickleball: "🎾",
  swim: "🏊",
  yoga: "🧘",
  skate: "⛸️",
  hockey: "🏒",
  basketball: "🏀",
  badminton: "🏸",
  volleyball: "🏐",
  "table-tennis": "🏓",
  soccer: "⚽",
};

function activity(
  slug: string,
  q: string,
  label: string,
  h1: string,
  what: string,
  about: string,
): Activity {
  return {
    slug,
    q,
    label,
    h1,
    about,
    icon: ICON[slug],
    description: `Upcoming ${what} at Mississauga community centres, with times, centres and, where you enroll online, spots left. Unofficial; not affiliated with the City of Mississauga.`,
    intro: `All upcoming ${what} at City of Mississauga community centres.`,
  };
}

/**
 * One-tap searches for the most common activities, each with its own page:
 * Pickleball first (the most popular), then busiest first.
 */
export const ACTIVITIES: Activity[] = [
  activity(
    "pickleball",
    "pickleball",
    "Pickleball",
    "Drop-in pickleball in Mississauga",
    "pickleball drop-ins",
    "Drop-in pickleball is open play: bring a paddle, wait your turn for a court and rotate in for doubles with whoever is there. Each session's title says who it's for, such as adults or older adults.",
  ),
  activity(
    "swim",
    "swim",
    "Swim",
    "Drop-in swimming in Mississauga",
    "public, lane and leisure swims",
    "Lane swims are for swimming lengths; leisure and family swims are for play. Each session's title says which kind it is and who it's for.",
  ),
  activity(
    "yoga",
    "yoga",
    "Yoga",
    "Drop-in yoga in Mississauga",
    "yoga classes",
    "Drop-in yoga classes need no sign-up for a whole season: come to the ones that suit you. Bring a mat if you have one, and check the title for the style and who it's for.",
  ),
  activity(
    "skate",
    "skate",
    "Skate",
    "Public skating in Mississauga",
    "public skating sessions",
    "Public skates are open ice for skating laps at your own pace. Some are set aside for adults, older adults or parents with young children; the title says who each one is for.",
  ),
  activity(
    "hockey",
    "hockey",
    "Hockey",
    "Drop-in hockey in Mississauga",
    "shinny and drop-in hockey sessions",
    "Drop-in hockey, or shinny, is a pickup game: no team to join, just show up and play. Sessions are split by age group, so check the title, and the City's page for the equipment it asks for.",
  ),
  activity(
    "basketball",
    "basketball",
    "Basketball",
    "Drop-in basketball in Mississauga",
    "basketball drop-ins",
    "Drop-in basketball is pickup play in a community centre gym: show up, call next and play. Many sessions are for one age group, such as youth, teens or adults, so check the title.",
  ),
  activity(
    "badminton",
    "badminton",
    "Badminton",
    "Drop-in badminton in Mississauga",
    "badminton drop-ins",
    "Drop-in badminton shares a gym's courts among everyone who comes. Bring a racquet and indoor shoes, and check the title for who the session is for.",
  ),
  activity(
    "volleyball",
    "volleyball",
    "Volleyball",
    "Drop-in volleyball in Mississauga",
    "volleyball drop-ins",
    "Drop-in volleyball is pickup games in a community centre gym, with teams made from whoever comes. Each session's title says who it's for.",
  ),
  activity(
    "table-tennis",
    "table tennis",
    "Table tennis",
    "Drop-in table tennis in Mississauga",
    "table tennis drop-ins",
    "Drop-in table tennis sets up tables for anyone who comes; bring a paddle if you have one. Each session's title says who it's for.",
  ),
  activity(
    "soccer",
    "soccer",
    "Soccer",
    "Drop-in soccer in Mississauga",
    "soccer drop-ins",
    "Drop-in soccer is pickup play with teams made from whoever comes. Each session's title says who it's for.",
  ),
];

/**
 * The chips on /library: one-tap searches, no pages of their own. Each matches
 * dozens of the City's library titles (counted 2026-11-28; "craft" finds Handicraft Social too).
 */
export const LIBRARY_CHIPS: Array<Pick<Activity, "q" | "label" | "icon">> = [
  { q: "storytime", label: "Storytime", icon: "📖" },
  { q: "lego", label: "LEGO", icon: "🧱" },
  { q: "english", label: "English circles", icon: "💬" },
  { q: "craft", label: "Crafts", icon: "🎨" },
  { q: "book club", label: "Book clubs", icon: "📚" },
  { q: "computer", label: "Computers", icon: "💻" },
  { q: "steam", label: "STEAM", icon: "🔬" },
  { q: "movie", label: "Movies", icon: "🎬" },
  { q: "chess", label: "Chess", icon: "♟️" },
];

/** The activity a page slug names ("swim"), or undefined. */
export function activityBySlug(slug: string): Activity | undefined {
  return ACTIVITIES.find((a) => a.slug === slug);
}

/** The chip a session title belongs to ("Adult Leisure Swim" -> swim), matched the way search is. */
export function activityFor(title: string): Activity | null {
  const folded = foldText(title);
  const i = FOLDED.findIndex((q) => folded.includes(q));
  return i < 0 ? null : ACTIVITIES[i];
}

const FOLDED = ACTIVITIES.map(({ q }) => foldText(q));

// Titles no chip covers, matched at the start of a word ("art" finds "Art Club", not "Party").
// First match wins: water before cycle and fitness ("Aqua Cycle"), dance before fitness ("hip hop").
// Computers before art ("Stop Motion Animation" is not "anime").
const MORE_ICONS: Array<[string[], string]> = [
  [["skating"], "⛸️"],
  [
    [
      "aqua",
      "h2o",
      "h20",
      "water",
      "therapeutic",
      "ai chi",
      "splash",
      "bronze",
      "lifeguard",
      "lifesaving",
      "snoezelen",
    ],
    "🏊",
  ],
  [["cycle", "spin"], "🚴"],
  [["meditation", "mind body", "tai chi", "chi fusion"], "🧘"],
  [["danc", "ballet", "hip hop", "swing", "jazz"], "💃"],
  [
    [
      "boot camp",
      "bootcamp",
      "fit",
      "workout",
      "tone",
      "toning",
      "low impact",
      "aching",
      "hip",
      "mobility",
      "core",
      "abs",
      "stretch",
      "stronger",
      "foam roller",
      "20 20 20",
      "trx",
      "kettlebell",
      "hiit",
      "high intensity",
      "step",
      "buttocks",
      "zumba",
      "aerobic",
      "strength",
      "cardio",
      "pilates",
      "circuit",
      "weight",
      "chair ercise",
      "osteo",
    ],
    "💪",
  ],
  [["camp"], "🏕️"],
  [["euchre", "bridge", "cribbage", "bingo", "mah jongg", "cards"], "🃏"],
  [["shuffleboard", "bowling"], "🎳"],
  [["stay and play", "playtime", "kinder", "family drop", "pa day", "discover"], "🧸"],
  [["chill zone", "games room"], "🎮"],
  [["open gym", "walking", "sport", "smorgasport", "track", "in motion"], "🏃"],
  [["scrabble", "board game", "dungeons", "game", "escape room", "fandom"], "🎲"],
  [["scien", "steam", "stem"], "🔬"],
  [["storytime", "stories", "story"], "📖"],
  [["lego"], "🧱"],
  // Before "social": "Handicraft Social" and "Teen Social: Origami" are crafts.
  [["handicraft", "origami"], "🎨"],
  [["conversation", "english", "french", "social", "newcomer"], "💬"],
  [["movie", "film"], "🎬"],
  [["book"], "📚"],
  [["trivia"], "🧠"],
  [["commissioner", "citizenship", "service canada", "job", "resume", "genealog"], "📋"],
  [["babysit"], "👶"],
  [["home alone"], "🏠"],
  [["first aid", "cpr"], "🩹"],
  [["leader in training", "high five"], "🎓"],
  [["writing", "spelling", "reader", "reading", "math", "speak"], "📚"],
  [["museum", "benares", "teatime"], "🏛️"],
  [["archery"], "🏹"],
  [["music", "piano", "guitar", "singing", "vocal", "choir", "drum", "ukulele"], "🎵"],
  [["drama", "theatre", "acting"], "🎭"],
  [
    [
      "computer",
      "digital",
      "app design",
      "apps",
      "coding",
      "scratch",
      "3d",
      "laser",
      "vinyl",
      "makerspace",
    ],
    "💻",
  ],
  [["sew", "embroider"], "🧵"],
  [["photo"], "📷"],
  [["wood"], "🪚"],
  [
    [
      "art",
      "paint",
      "draw",
      "craft",
      "zine",
      "cricut",
      "pottery",
      "sketch",
      "cartoon",
      "anime",
      "clay",
      "glass",
      "jewel",
      "portfolio",
      "architecture",
      "creative",
    ],
    "🎨",
  ],
  [["tennis", "squash"], "🎾"],
  [["billiard", "snooker", "pool table"], "🎱"],
  [["chess"], "♟️"],
  [["karate", "taekwondo", "martial", "judo"], "🥋"],
  [["cook", "baking"], "🍳"],
];

export type IconTint = "water" | "ice" | "racquet" | "ball" | "fitness" | "camp";

// The family behind each emoji above, for the coloured circle on cards; others get a plain one.
const TINT: Record<string, IconTint> = {
  "🏊": "water",
  "⛸️": "ice",
  "🏒": "ice",
  "🎾": "racquet",
  "🏸": "racquet",
  "🏓": "racquet",
  "🏀": "ball",
  "🏐": "ball",
  "⚽": "ball",
  "🎳": "ball",
  "🎱": "ball",
  "🧘": "fitness",
  "💃": "fitness",
  "💪": "fitness",
  "🚴": "fitness",
  "🏃": "fitness",
  "🥋": "fitness",
  "🏕️": "camp",
  // Library programs borrow the nearest colour, so their cards aren't all plain grey.
  "📖": "camp",
  "📚": "camp",
  "🧱": "ball",
  "💬": "water",
  "🔬": "ice",
  "💻": "ice",
  "🎬": "ice",
  "🎨": "fitness",
  "🧵": "fitness",
  "🧸": "camp",
  "🎲": "ball",
  "🧠": "ice",
  "📋": "water",
};

/** The colour family for an icon from iconFor ("🏊" -> "water"), or undefined for a plain circle. */
export function iconTint(icon: string | undefined): IconTint | undefined {
  return icon ? TINT[icon] : undefined;
}

/**
 * An emoji for a session or program title: its chip's, else a keyword's, else none;
 * a library program with neither gets 📚, so no library card is left without one.
 */
export function iconFor(title: string, type?: string): string | undefined {
  const chip = activityFor(title);
  if (chip) return chip.icon;
  const words = ` ${foldText(title)}`;
  const icon = MORE_ICONS.find(([keys]) => keys.some((k) => words.includes(` ${k}`)))?.[1];
  return icon ?? (type === "library" ? "📚" : undefined);
}
