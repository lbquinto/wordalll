import type {SubmitResult} from './wordGame.ts'

/** Generic error detail for all responses. */
export type ErrorRsp = {error: string; status: number}

/** The current counter state for this post. */
export type GetCounterRsp = {count: number}

/** Increment the post counter by a signed amount. */
export type IncCounterReq = {amount: number}
export type IncCounterRsp = {count: number}

/** Non-spoiling teaser: category + length only, never the word itself. */
export type WordOfDayHint = {category: string; length: number}

/** Today's letters, a non-spoiling word-of-day teaser, and the *lengths* of
 *  the longest word(s) -- never the words themselves, same spoiler policy
 *  as the word-of-day. `longestCommonLength` is undefined on the rare board
 *  with no common word reaching the max length. */
export type GetPuzzleRsp = {
  letters: string[]
  wordOfDayHint: WordOfDayHint | undefined
  longestLength: number
  longestCommonLength: number | undefined
}

/** This player's words found so far, their locked daily score, today's word
 *  of the day (only once they've found it themselves), and which of their
 *  found words (if any) happen to be tied for longest. */
export type GetProgressRsp = {
  /** Words found within today's 1-minute timed window -- this player's locked daily score/count. */
  found: string[]
  /** Words found after the timed window closed ("zen mode") -- don't affect the daily score. */
  foundZen: string[]
  score: number
  wordOfDay: string | undefined
  foundLongest: string[]
  foundLongestCommon: string[]
  /** Milliseconds left in the timed window, floored at 0. 0 means zen mode is already active. */
  remainingMs: number
}

/** This player's summary for one past day: how many words they found and
 *  their score that day, counting only words found in the timed window (not
 *  the words themselves -- keeps the response small and doesn't require
 *  re-exposing an old day's answers). */
export type HistoryEntry = {date: string; score: number; count: number}

/** This player's history for this post, most recent day first (today
 *  included, once they've found at least one word today). */
export type GetHistoryRsp = {history: HistoryEntry[]}

/** One player's spot on today's board leaderboard: their locked score
 *  (total letters used in the 1-minute timed window, i.e. the same number
 *  as `GetProgressRsp.score`/`HistoryEntry.score`), and whether they found
 *  the word of day / a longest word within that same window -- zen-mode
 *  finds affect neither the score nor these flags. */
export type LeaderboardEntry = {
  username: string
  score: number
  wordOfDay: boolean
  longest: boolean
  /** True only for the requesting player's own entry, so the client can
   *  highlight it without doing its own username comparison. */
  isYou: boolean
}

/** Today's board leaderboard, highest score first. */
export type GetLeaderboardRsp = {entries: LeaderboardEntry[]}

/** A word the player is attempting to play. */
export type SubmitWordReq = {word: string}

/** Like SubmitResult, but a successful submission gets `wordOfDay`/`longest`/
 *  `longestCommon` set to `true` if it matches that respective feature --
 *  none of which are revealed to the client beforehand -- and `zen` set to
 *  `true` if it was found after the timed window closed. */
export type SubmitWordRsp =
  | (Extract<SubmitResult, {ok: true}> & {
      wordOfDay?: true
      longest?: true
      longestCommon?: true
      zen?: true
    })
  | Extract<SubmitResult, {ok: false}>

export type Endpoint = (typeof Endpoint)[keyof typeof Endpoint]
export const Endpoint = {
  GetCounter: 'api/counter',
  IncCounter: 'api/counter/inc',
  GetPuzzle: 'api/word/puzzle',
  GetProgress: 'api/word/progress',
  GetHistory: 'api/word/history',
  GetLeaderboard: 'api/word/leaderboard',
  SubmitWord: 'api/word/submit',
  OnAppInstall: 'internal/on/app/install',
  OnMenuNewPost: 'internal/on/menu/new-post',
} as const

export const EndpointMethod = {
  [Endpoint.GetCounter]: 'GET',
  [Endpoint.IncCounter]: 'POST',
  [Endpoint.GetPuzzle]: 'GET',
  [Endpoint.GetProgress]: 'GET',
  [Endpoint.GetHistory]: 'GET',
  [Endpoint.GetLeaderboard]: 'GET',
  [Endpoint.SubmitWord]: 'POST',
  [Endpoint.OnAppInstall]: 'POST',
  [Endpoint.OnMenuNewPost]: 'POST',
} as const satisfies {[endpoint: string]: 'GET' | 'POST'}
