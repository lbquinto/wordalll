/** Why a submitted word was rejected. */
export type RejectReason =
  | 'too-short'
  | 'invalid-letters'
  | 'already-found'
  | 'not-a-word'

export type SubmitResult =
  | {ok: true; word: string; points: number}
  | {ok: false; reason: RejectReason}

/** Checks whether a word (already uppercased) is valid. May hit the network. */
export type WordChecker = (word: string) => Promise<boolean>

/** Today's featured word -- baked into the puzzle file at generation time. */
export type WordOfDay = {
  /** The target word, upper-cased. Never serialize this into GetPuzzleRsp. */
  word: string
  /** One category tag from categories.json (lowercase, e.g. "musical instrument"). */
  category: string
}

export type Puzzle = {
  /** Today's letters, shown as tappable tiles. */
  letters: readonly string[]
  /** The valid words for this puzzle. */
  words: readonly string[]
  /** undefined on the rare board with no board-reachable, category-tagged, non-blocklisted word. */
  wordOfDay: WordOfDay | undefined
  /** Every longest word on this board (ties allowed), blocklist-filtered. Non-empty whenever `words` is. */
  longestWords: readonly string[]
  /** Longest word(s) also in common-words.txt (SCOWL-60), blocklist-filtered. May be empty. */
  longestCommonWords: readonly string[]
}

/** Also used client-side to skip a round trip for an obviously-too-short entry. */
export const MIN_WORD_LEN = 2

/** A checker backed by a fixed word list, for local play and tests. */
export function localChecker(words: Iterable<string>): WordChecker {
  const valid = new Set([...words].map(word => word.toUpperCase()))
  return async word => valid.has(word)
}

export function puzzleLetterSet(puzzle: Puzzle): ReadonlySet<string> {
  return new Set(puzzle.letters.map(letter => letter.toUpperCase()))
}

/** One point per letter -- no flat bonus just for playing a word. */
export function scoreWord(word: string): number {
  return word.length
}

/**
 * The rules shared by every submission path (in-memory client play, an
 * authoritative server re-check, tests): is `raw` acceptable given this
 * puzzle's letters and the words already found so far? Doesn't call
 * `checker` or mutate `found` -- callers own those side effects so this stays
 * usable both statefully (`Game`) and per-request (a stateless HTTP route).
 */
export async function submitWord(
  letterSet: ReadonlySet<string>,
  found: ReadonlySet<string>,
  checker: WordChecker,
  raw: string,
): Promise<SubmitResult> {
  const word = raw.trim().toUpperCase()

  if (word.length < MIN_WORD_LEN) return {ok: false, reason: 'too-short'}
  if ([...word].some(letter => !letterSet.has(letter)))
    return {ok: false, reason: 'invalid-letters'}
  if (found.has(word)) return {ok: false, reason: 'already-found'}
  if (!(await checker(word))) return {ok: false, reason: 'not-a-word'}

  return {ok: true, word, points: scoreWord(word)}
}

export class Game {
  readonly letterSet: ReadonlySet<string>
  readonly found: string[] = []
  score = 0

  readonly #checker: WordChecker
  readonly #foundSet = new Set<string>()

  constructor(puzzle: Puzzle, checker: WordChecker) {
    this.letterSet = puzzleLetterSet(puzzle)
    this.#checker = checker
  }

  async submit(raw: string): Promise<SubmitResult> {
    const result = await submitWord(
      this.letterSet,
      this.#foundSet,
      this.#checker,
      raw,
    )
    if (result.ok) {
      this.#foundSet.add(result.word)
      this.found.push(result.word)
      this.score += result.points
    }
    return result
  }
}
