import {redis} from '@devvit/web/server'
import type {T2, T3} from '@devvit/web/shared'
import type {HistoryEntry} from '../shared/api.ts'
import {scoreWord} from '../shared/wordGame.ts'

/** Length of the scored/timed window from a player's first touch of today's board. */
export const TIME_LIMIT_MS = 1 * 60 * 1000

/** Whether a word found at `foundAt` falls inside the timed window starting at `startedAt`. */
export function isWithinTimeLimit(foundAt: number, startedAt: number): boolean {
  return foundAt - startedAt < TIME_LIMIT_MS
}

export async function dbGetCounter(t3: T3): Promise<number> {
  return Number((await redis.get(counterKey(t3))) ?? 0)
}

export async function dbIncCounter(t3: T3, amount: number): Promise<number> {
  return redis.incrBy(counterKey(t3), amount)
}

function counterKey(t3: T3): string {
  return `count:${t3}`
}

/**
 * Identifies a specific board: `${dateKey}:${sorted, upper-cased letters}`,
 * not just the date. Scoping on this (rather than the date alone) means a
 * player's found-words/history can never bleed from one board into another
 * -- including the same calendar date getting a different board, which
 * happens if a day's puzzle is ever regenerated (e.g. during testing).
 */
export function boardId(dateKey: string, letters: readonly string[]): string {
  const sorted = [...letters]
    .map(letter => letter.toUpperCase())
    .sort()
    .join('')
  return `${dateKey}:${sorted}`
}

/** The words this player has already found on this board, with when (epoch
 *  ms) each was found, in find order. */
export async function dbGetFoundEntries(
  t3: T3,
  t2: T2,
  board: string,
): Promise<{word: string; foundAt: number}[]> {
  const found = await redis.zRange(foundKey(t3, t2, board), 0, -1)
  return found
    .sort((a, b) => a.score - b.score)
    .map(entry => ({word: entry.member, foundAt: entry.score}))
}

/** The words this player has already found on this board, in find order. */
export async function dbGetFound(
  t3: T3,
  t2: T2,
  board: string,
): Promise<string[]> {
  return (await dbGetFoundEntries(t3, t2, board)).map(entry => entry.word)
}

export function startKey(t3: T3, t2: T2, board: string): string {
  return `start:${t3}:${t2}:${board}`
}

/**
 * This player's first-touch timestamp for this board (epoch ms), the start
 * of their 1-minute timed window -- set on first call (get-or-init), not
 * strictly atomic. A race between two near-simultaneous first requests just
 * means the stored value is whichever `Date.now()` write landed last, both
 * within the same instant, so the window it feeds into is never meaningfully
 * affected.
 */
export async function dbGetOrStartTimer(
  t3: T3,
  t2: T2,
  board: string,
): Promise<number> {
  const existing = await redis.get(startKey(t3, t2, board))
  if (existing !== undefined) return Number(existing)
  const now = Date.now()
  await redis.set(startKey(t3, t2, board), String(now))
  return now
}

/**
 * Records a newly found word on this board, and refreshes that board's
 * entry in the player's history summary (keyed by board, not just date, so
 * an earlier board's final tally for a date is never overwritten by a
 * later, different board that happens to share the same date) -- using only
 * words found inside the timed window, since that's this player's locked
 * daily score/count; words found afterward ("zen mode") never change it.
 * Also refreshes this player's entry on the board's leaderboard (same
 * official score, plus whether `wordOfDayWord`/one of `longestWords` is
 * among the official words) -- reusing the same `official` list rather than
 * re-deriving it, since it's already in hand here.
 * Assumes the caller already validated the word. Returns the board's
 * timed-window start (epoch ms), since the caller needs it right after this
 * to classify `word` itself as timed-vs-zen for its own response -- fetching
 * it here instead of separately avoids a second round trip for the same key.
 * The add and the start-time fetch are independent keys, so they run
 * concurrently; the found-entries re-read has to wait for the add to land,
 * since it needs to see `word` already in the set.
 */
export async function dbAddFound(
  t3: T3,
  t2: T2,
  board: string,
  word: string,
  foundAt: number,
  username: string,
  wordOfDayWord: string | undefined,
  longestWords: readonly string[],
): Promise<number> {
  const [, startedAt] = await Promise.all([
    redis.zAdd(foundKey(t3, t2, board), {member: word, score: foundAt}),
    dbGetOrStartTimer(t3, t2, board),
  ])
  const official = (await dbGetFoundEntries(t3, t2, board)).filter(entry =>
    isWithinTimeLimit(entry.foundAt, startedAt),
  )
  const officialWords = official.map(entry => entry.word)
  const score = official.reduce((sum, entry) => sum + scoreWord(entry.word), 0)
  const entry: Omit<HistoryEntry, 'date'> = {score, count: official.length}
  const gotWordOfDay =
    wordOfDayWord !== undefined && officialWords.includes(wordOfDayWord)
  const gotLongest = officialWords.some(w => longestWords.includes(w))
  await Promise.all([
    redis.hSet(historyKey(t3, t2), {[board]: JSON.stringify(entry)}),
    redis.zAdd(leaderboardKey(t3, board), {member: t2, score}),
    redis.hSet(leaderboardMetaKey(t3, board), {
      [t2]: JSON.stringify({
        username,
        wordOfDay: gotWordOfDay,
        longest: gotLongest,
      }),
    }),
  ])
  return startedAt
}

/** The most entries `dbGetLeaderboard` returns, to keep the response bounded
 *  on a board with many players. */
const LEADERBOARD_LIMIT = 100

type StoredLeaderboardEntry = {
  userId: T2
  username: string
  score: number
  wordOfDay: boolean
  longest: boolean
}

/** Today's board leaderboard, highest score first, capped at
 *  `LEADERBOARD_LIMIT` entries. */
export async function dbGetLeaderboard(
  t3: T3,
  board: string,
): Promise<StoredLeaderboardEntry[]> {
  const [scores, meta] = await Promise.all([
    redis.zRange(leaderboardKey(t3, board), 0, -1),
    redis.hGetAll(leaderboardMetaKey(t3, board)),
  ])
  return scores
    .map(({member, score}) => {
      const raw = meta[member]
      const parsed = raw
        ? (JSON.parse(raw) as {
            username: string
            wordOfDay: boolean
            longest: boolean
          })
        : {username: 'Anonymous', wordOfDay: false, longest: false}
      return {userId: member as T2, score, ...parsed}
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, LEADERBOARD_LIMIT)
}

function leaderboardKey(t3: T3, board: string): string {
  return `leaderboard:${t3}:${board}`
}

function leaderboardMetaKey(t3: T3, board: string): string {
  return `leaderboard-meta:${t3}:${board}`
}

/** This player's board-by-board summary for this post, most recent first. */
export async function dbGetHistory(t3: T3, t2: T2): Promise<HistoryEntry[]> {
  const raw = await redis.hGetAll(historyKey(t3, t2))
  return Object.entries(raw)
    .map(([board, json]) => ({
      // The date prefix of "<dateKey>:<letters>" -- what the player
      // actually cares about; the letters only disambiguate storage.
      date: board.split(':')[0] as string,
      ...(JSON.parse(json) as Omit<HistoryEntry, 'date'>),
    }))
    .sort((a, b) => b.date.localeCompare(a.date))
}

function foundKey(t3: T3, t2: T2, board: string): string {
  return `found:${t3}:${t2}:${board}`
}

function historyKey(t3: T3, t2: T2): string {
  return `history:${t3}:${t2}`
}
