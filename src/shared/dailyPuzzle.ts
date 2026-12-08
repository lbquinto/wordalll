import type {Puzzle, WordOfDay} from './wordGame.ts'

/** Never pick a trivially short word as the word-of-the-day. */
export const MIN_WORD_OF_DAY_LEN = 6

/** Deterministic 32-bit hash (FNV-1a): the same text always seeds the same board. */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** mulberry32: small, fast, and deterministic given a seed. */
export function makeRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A line-per-word text file's contents, trimmed and blank-line-filtered. */
export function parseDictionary(text: string): string[] {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
}

/** word -> its category tags, as-is from categories.json (lowercase keys/values). */
export function parseCategories(
  parsed: Record<string, readonly string[]>,
): ReadonlyMap<string, readonly string[]> {
  return new Map(Object.entries(parsed))
}

/** A line-per-word text file's contents, upper-cased for comparison against
 *  the already-upper-cased words in a Puzzle. */
export function parseWordSet(text: string): ReadonlySet<string> {
  return new Set(parseDictionary(text).map(word => word.toUpperCase()))
}

/** The dictionary words playable from `letters`, reuse allowed, longest-first ties broken alphabetically. */
export function wordsForLetters(
  letters: readonly string[],
  dict: readonly string[],
  minLen: number,
): string[] {
  const letterSet = new Set(letters)
  return dict
    .map(word => word.toUpperCase())
    .filter(
      word =>
        word.length >= minLen &&
        [...word].every(letter => letterSet.has(letter)),
    )
    .sort((a, b) => a.length - b.length || a.localeCompare(b))
}

/** Common irregular English plurals -- not exhaustive (Greek/Latin plurals
 *  like "cacti"/"criteria" are rare enough among concrete nouns to skip),
 *  but these cover the ones most likely to turn up as category-tagged
 *  concrete nouns (body parts, animals, people). */
const IRREGULAR_PLURALS: Readonly<Record<string, string>> = {
  TEETH: 'TOOTH',
  FEET: 'FOOT',
  GEESE: 'GOOSE',
  MICE: 'MOUSE',
  LICE: 'LOUSE',
  MEN: 'MAN',
  WOMEN: 'WOMAN',
  CHILDREN: 'CHILD',
  PEOPLE: 'PERSON',
  OXEN: 'OX',
  DICE: 'DIE',
}

/** Words the blunt "ends in S" rule below (see isPlural) would otherwise
 *  wrongly disqualify -- either grammatically always-plural nouns with no
 *  singular reading (PANTS, SCISSORS), or perfectly ordinary singular nouns
 *  that just happen to end in "s" (OCTOPUS, WALRUS). Not exhaustive, just
 *  the ones likely to come up as category-tagged concrete nouns; extend
 *  this list rather than trying to make the rule itself cleverer. */
const PLURAL_RULE_EXEMPT: ReadonlySet<string> = new Set([
  // Always-plural nouns (no singular with the same meaning).
  'BINOCULARS',
  'BRIEFS',
  'CLOTHES',
  'FORCEPS',
  'GOGGLES',
  'JEANS',
  'KHAKIS',
  'PAJAMAS',
  'PANTS',
  'PLIERS',
  'SCISSORS',
  'SHEARS',
  'SHORTS',
  'SLACKS',
  'SPECTACLES',
  'SUSPENDERS',
  'TIGHTS',
  'TONGS',
  'TROUSERS',
  'TWEEZERS',
  // Ordinary singular nouns that happen to end in "s".
  'ABACUS',
  'ASBESTOS',
  'ATLAS',
  'BONUS',
  'CACTUS',
  'CAMPUS',
  'CANVAS',
  'CHAOS',
  'CIRCUS',
  'CITRUS',
  'EXODUS',
  'FOCUS',
  'HIBISCUS',
  'LENS',
  'LOTUS',
  'OCTOPUS',
  'PLATYPUS',
  'RHINOCEROS',
  'TETANUS',
  'VIRUS',
  'WALRUS',
])

/** Plausible singular forms of `word`, for the Latin/Greek plural endings
 *  (-AE, -I, -A) that are shared by plenty of ordinary singular English
 *  nouns too (SUNDAE, BIKINI, BANANA, ...) -- so unlike the blunt "ends in
 *  S" rule in isPlural, these are only treated as confirming a plural once
 *  checked against the real dictionary (see isPlural). */
function candidateSingulars(word: string): string[] {
  const candidates: string[] = []
  if (word.endsWith('AE') && word.length > 3) candidates.push(word.slice(0, -1)) // ANTENNAE -> ANTENNA
  if (word.endsWith('I') && word.length > 2)
    candidates.push(`${word.slice(0, -1)}US`) // CACTI -> CACTUS
  if (word.endsWith('A') && word.length > 2) {
    candidates.push(`${word.slice(0, -1)}UM`) // BACTERIA -> BACTERIUM
    candidates.push(`${word.slice(0, -1)}ON`) // CRITERIA -> CRITERION
  }
  return candidates
}

/** Whether `word` should be excluded from word-of-day eligibility as a
 *  plural. Deliberately blunt: a repeated-heuristic-plus-dictionary-lookup
 *  approach kept producing false negatives in production (ENTREES, TESTES
 *  both slipped through), so any word ending in "s" -- English's standard
 *  plural marker -- is now excluded outright, no dictionary check involved.
 *  PLURAL_RULE_EXEMPT hand-lists the words that rule would otherwise wrongly
 *  catch. Known irregular plurals (TEETH, MICE, ...) are excluded
 *  unconditionally too, regardless of ending. Latin/Greek plural endings
 *  (-AE, -I, -A) don't get the same blunt treatment, since those endings are
 *  shared by plenty of ordinary singular nouns -- those are still only
 *  excluded once a guessed singular checks out against the real dictionary. */
function isPlural(word: string, fullDict: ReadonlySet<string>): boolean {
  if (PLURAL_RULE_EXEMPT.has(word)) return false
  if (IRREGULAR_PLURALS[word]) return true
  if (word.endsWith('S') && !word.endsWith('SS')) return true
  return candidateSingulars(word).some(singular => fullDict.has(singular))
}

/**
 * Picks one deterministic candidate from `words`: long enough to be a
 * satisfying reveal, category-tagged, not blocklisted, and not a plural
 * (per isPlural) unless it's listed in PLURAL_RULE_EXEMPT. Candidates are sorted
 * alphabetically first (a stable index space independent of iteration
 * order) then indexed by `random()`, so regenerating the same board with
 * the same seed always picks the same word. A word's own multiple
 * category tags are broken by picking the alphabetically-first one.
 * Returns undefined if no candidate exists for this board.
 */
export function computeWordOfDay(
  words: readonly string[],
  categories: ReadonlyMap<string, readonly string[]>,
  blocklist: ReadonlySet<string>,
  fullDict: ReadonlySet<string>,
  random: () => number,
): WordOfDay | undefined {
  const candidates = words
    .filter(word => word.length >= MIN_WORD_OF_DAY_LEN && !blocklist.has(word))
    .map(word => ({word, tags: categories.get(word.toLowerCase())}))
    .filter(
      (candidate): candidate is {word: string; tags: readonly string[]} =>
        !!candidate.tags && candidate.tags.length > 0,
    )
    .filter(candidate => !isPlural(candidate.word, fullDict))
    .sort((a, b) => a.word.localeCompare(b.word))
  if (candidates.length === 0) return undefined

  const chosen = candidates[Math.floor(random() * candidates.length)] as {
    word: string
    tags: readonly string[]
  }
  const category = [...chosen.tags].sort()[0] as string
  return {word: chosen.word, category}
}

/**
 * All words tied for longest, blocklist-filtered, optionally further
 * restricted to `allow` (used for the common-word variant). `words` is
 * already sorted length-ascending (see wordsForLetters), so after
 * filtering, the last entry's length is the max -- no separate scan needed.
 */
export function computeLongest(
  words: readonly string[],
  blocklist: ReadonlySet<string>,
  allow: ReadonlySet<string> | undefined,
): string[] {
  const allowed = words.filter(
    word => !blocklist.has(word) && (!allow || allow.has(word)),
  )
  if (allowed.length === 0) return []
  const maxLen = (allowed[allowed.length - 1] as string).length
  return allowed.filter(word => word.length === maxLen)
}

const MIN_VOWELS = 1
const MIN_WORD_LEN = 2
// Gates a candidate board by its SCOWL-60 ("common word") count, not the
// full dictionary's -- a proxy for "balanced difficulty" independent of how
// many plurals/inflections the full dict happens to add on top. Players
// still play against the full dictionary regardless of this gate.
const MIN_COMMON_WORDS = 100
const MAX_COMMON_WORDS = 600
const MAX_ATTEMPTS = 50
const VOWELS = ['A', 'E', 'I', 'O', 'U']

// Letter count varies by day (revives readme_desired.md's original draft
// design): mostly 6, sometimes 7, occasionally a sparser 5.
const LETTER_COUNT_WEIGHTS: Readonly<Record<number, number>> = {
  5: 25,
  6: 45,
  7: 30,
}

// A deliberately sparse (SCOWL-60-word-count-minimizing, rather than
// maximizing) board is chosen at most this often, as a difficulty change of
// pace -- every 10th day by a fixed, deterministic day count, so it's never
// more frequent than that (it can't drift more frequent the way a per-day
// random roll could by chance).
const SPARSE_DAY_PERIOD = 10

// Rough English letter frequencies (%), used only to weight random picks so
// a day's board leans toward common, playable letters rather than true
// uniform randomness (which would too often hand out boards like JQXZ...).
const LETTER_WEIGHTS: Readonly<Record<string, number>> = {
  A: 8.2,
  B: 1.5,
  C: 2.8,
  D: 4.3,
  E: 12.7,
  F: 2.2,
  G: 2.0,
  H: 6.1,
  I: 7.0,
  J: 0.15,
  K: 0.8,
  L: 4.0,
  M: 2.4,
  N: 6.7,
  O: 7.5,
  P: 1.9,
  Q: 0.1,
  R: 6.0,
  S: 6.3,
  T: 9.1,
  U: 2.8,
  V: 1.0,
  W: 2.4,
  X: 0.15,
  Y: 2.0,
  Z: 0.07,
}
const ALL_LETTERS = Object.keys(LETTER_WEIGHTS)

function weightedPick(
  pool: readonly string[],
  random: () => number,
  exclude: ReadonlySet<string>,
): string {
  const candidates = pool.filter(letter => !exclude.has(letter))
  const total = candidates.reduce(
    (sum, letter) => sum + (LETTER_WEIGHTS[letter] ?? 0),
    0,
  )
  let roll = random() * total
  for (const letter of candidates) {
    roll -= LETTER_WEIGHTS[letter] ?? 0
    if (roll <= 0) return letter
  }
  return candidates[candidates.length - 1] as string
}

/** A frequency-weighted, vowel-guaranteed set of `numLetters` letters. */
function pickLetters(random: () => number, numLetters: number): string[] {
  const letters = new Set<string>()
  while (letters.size < MIN_VOWELS)
    letters.add(weightedPick(VOWELS, random, letters))
  while (letters.size < numLetters)
    letters.add(weightedPick(ALL_LETTERS, random, letters))

  // Fisher-Yates, so tiles aren't always shown in pick order.
  const shuffled = [...letters]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j] as string, shuffled[i] as string]
  }
  return shuffled
}

/** Picks today's board size (5/6/7) per LETTER_COUNT_WEIGHTS. */
function pickLetterCount(random: () => number): number {
  const total = Object.values(LETTER_COUNT_WEIGHTS).reduce((a, b) => a + b, 0)
  let roll = random() * total
  for (const [size, weight] of Object.entries(LETTER_COUNT_WEIGHTS)) {
    roll -= weight
    if (roll <= 0) return Number(size)
  }
  return 7
}

/** A fixed, deterministic cadence (not a per-day random roll, so it can
 *  never come up more often than this by chance). */
function isSparseDay(dateKey: string): boolean {
  const daysSinceEpoch = Math.floor(
    Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000,
  )
  return daysSinceEpoch % SPARSE_DAY_PERIOD === 0
}

type Candidate = {letters: string[]; words: string[]; commonCount: number}

/**
 * Tries every attempt at today's board size and keeps the board whose
 * SCOWL-60 ("common word") count falls in [MIN_COMMON_WORDS,
 * MAX_COMMON_WORDS] and is richest (most full-dictionary words) among those
 * -- or, on a sparse day, SPARSEST (fewest common words, still within the
 * same range), for a deliberately harder board every so often. If nothing
 * in MAX_ATTEMPTS tries satisfies the range, falls back to whichever
 * attempt came closest, and warns loudly.
 */
export function generatePuzzleForDate(
  dateKey: string,
  dict: readonly string[],
  commonDict: readonly string[],
  categories: ReadonlyMap<string, readonly string[]>,
  blocklist: ReadonlySet<string>,
  commonWords: ReadonlySet<string>,
): {puzzle: Puzzle; attempts: number} {
  const numLetters = pickLetterCount(
    makeRandom(hashSeed(`${dateKey}#letterCount`)),
  )
  const sparse = isSparseDay(dateKey)

  let best: Candidate | undefined
  let bestEligible = false
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const random = makeRandom(hashSeed(`${dateKey}#${attempt}`))
    const letters = pickLetters(random, numLetters)
    const words = wordsForLetters(letters, dict, MIN_WORD_LEN)
    const commonCount = wordsForLetters(
      letters,
      commonDict,
      MIN_WORD_LEN,
    ).length
    const candidate: Candidate = {letters, words, commonCount}
    const eligible =
      commonCount >= MIN_COMMON_WORDS && commonCount <= MAX_COMMON_WORDS

    if (!best) {
      best = candidate
      bestEligible = eligible
      continue
    }
    if (eligible && !bestEligible) {
      // An in-range board always beats an out-of-range one, regardless of size.
      best = candidate
      bestEligible = true
    } else if (eligible === bestEligible) {
      // Among boards on the same side of the range: normally prefer more
      // full-dictionary words (richer play); on a sparse day, prefer fewer
      // common words (closer to the floor -- a harder, sparser board).
      const better = sparse
        ? candidate.commonCount < best.commonCount
        : candidate.words.length > best.words.length
      if (better) best = candidate
    }
  }
  const {letters, words, commonCount} = best as Candidate
  if (!bestEligible)
    console.error(
      `${dateKey}: warning, best of ${MAX_ATTEMPTS} attempts has ${commonCount} ` +
        `common words (target ${MIN_COMMON_WORDS}-${MAX_COMMON_WORDS})`,
    )

  // Seeded independently of the per-attempt loop above: which attempt number
  // happened to win is an artifact of the search (depends on MAX_ATTEMPTS and
  // tie-breaking), not a stable identifier word-of-day selection should move
  // with if either of those ever change.
  const wordOfDayRandom = makeRandom(hashSeed(`${dateKey}#wordOfDay`))
  const fullDict = new Set(dict.map(word => word.toUpperCase()))
  const wordOfDay = computeWordOfDay(
    words,
    categories,
    blocklist,
    fullDict,
    wordOfDayRandom,
  )
  const longestWords = computeLongest(words, blocklist, undefined)
  const longestCommonWords = computeLongest(words, blocklist, commonWords)
  if (!wordOfDay)
    console.error(`${dateKey}: no word-of-day candidate for this board`)
  if (longestCommonWords.length === 0)
    console.error(`${dateKey}: no common longest word for this board`)

  return {
    puzzle: {letters, words, wordOfDay, longestWords, longestCommonWords},
    attempts: MAX_ATTEMPTS,
  }
}
