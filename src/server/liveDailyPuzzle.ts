import {generatePuzzleForDate} from '../shared/dailyPuzzle.ts'
import type {Puzzle} from '../shared/wordGame.ts'
import {BLOCKLIST} from './dict/BLOCKLIST.ts'
import {CATEGORIES} from './dict/CATEGORIES.ts'
import {COMMON_WORDS} from './dict/COMMON_WORDS.ts'
import {WORDLIST} from './dict/WORDLIST.ts'

const categories = new Map(Object.entries(CATEGORIES))
const blocklist = new Set(BLOCKLIST.map(word => word.toUpperCase()))
const commonWords = new Set(COMMON_WORDS.map(word => word.toUpperCase()))

let cache: {dateKey: string; puzzle: Puzzle} | undefined

/**
 * Generates `dateKey`'s puzzle in-process -- the same deterministic
 * algorithm scripts/generate-daily-puzzle.ts uses offline, but run live so
 * the server never depends on a prebuilt file existing for "today". Reuses
 * the dictionary data already embedded in this server bundle (see
 * scripts/generate-dict-modules.ts), so there's no file I/O or network
 * call. Memoized per calendar day: the underlying search tries up to 50
 * candidate boards, so it's worth caching across requests on a process
 * that can stay warm across midnight (see todayPuzzle() in server.ts).
 */
export function liveDailyPuzzle(dateKey: string): Puzzle {
  if (cache?.dateKey !== dateKey) {
    const {puzzle} = generatePuzzleForDate(
      dateKey,
      WORDLIST,
      COMMON_WORDS,
      categories,
      blocklist,
      commonWords,
    )
    cache = {dateKey, puzzle}
  }
  return cache.puzzle
}
