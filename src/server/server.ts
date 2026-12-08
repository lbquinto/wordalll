import {once} from 'node:events'
import type {IncomingMessage, ServerResponse} from 'node:http'
import {context, reddit} from '@devvit/web/server'
import type {
  PartialJsonValue,
  TriggerResponse,
  UiResponse,
} from '@devvit/web/shared'
import {
  Endpoint,
  EndpointMethod,
  type ErrorRsp,
  type GetCounterRsp,
  type GetHistoryRsp,
  type GetLeaderboardRsp,
  type GetProgressRsp,
  type GetPuzzleRsp,
  type IncCounterReq,
  type IncCounterRsp,
  type SubmitWordReq,
  type SubmitWordRsp,
} from '../shared/api.ts'
import {puzzleForDate, todayKey} from '../shared/puzzles/index.ts'
import {
  localChecker,
  type Puzzle,
  puzzleLetterSet,
  scoreWord,
  submitWord,
} from '../shared/wordGame.ts'
import {
  boardId,
  dbAddFound,
  dbGetCounter,
  dbGetFound,
  dbGetFoundEntries,
  dbGetHistory,
  dbGetLeaderboard,
  dbGetOrStartTimer,
  dbIncCounter,
  isWithinTimeLimit,
  TIME_LIMIT_MS,
} from './db.ts'
import {liveDailyPuzzle} from './liveDailyPuzzle.ts'

/**
 * The puzzle for "today" (see PUZZLE_TIME_ZONE in ../shared/puzzles/index.ts),
 * including its baked-in word-of-day and longest-word fields. Prefers a
 * curated override from `scripts/generate-daily-puzzle.ts` if one was
 * committed for this date (e.g. the hand-reviewed launch-week puzzles),
 * otherwise generates today's puzzle live, in-process -- so every date,
 * past or future, always has a real puzzle with no manual/CI step required.
 * `liveDailyPuzzle` memoizes per day, so this is cheap on every request but
 * the first of a given day.
 */
function todayPuzzle(): Puzzle {
  const dateKey = todayKey()
  return puzzleForDate(dateKey, liveDailyPuzzle(dateKey))
}

type AnyRsp =
  | GetCounterRsp
  | IncCounterRsp
  | GetPuzzleRsp
  | GetProgressRsp
  | GetHistoryRsp
  | GetLeaderboardRsp
  | SubmitWordRsp
  | UiResponse
  | TriggerResponse
  | ErrorRsp

export async function onReq(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  try {
    await route(reqMsg, rspMsg)
  } catch (err) {
    const msg = `server error; ${err instanceof Error ? err.stack : err}`
    console.error(msg)
    writeJson<ErrorRsp>(500, {error: msg, status: 500}, rspMsg)
  }
}

async function route(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  const endpoint = reqMsg.url?.slice(1) as Endpoint
  const method = EndpointMethod[endpoint]

  let rsp: AnyRsp
  if (method !== reqMsg.method) {
    rsp = {error: 'not found', status: 404}
  } else {
    switch (endpoint) {
      case Endpoint.GetCounter:
        rsp = await routeGetCounter()
        break
      case Endpoint.IncCounter:
        rsp = await routeInc(reqMsg)
        break
      case Endpoint.GetPuzzle:
        rsp = await routeGetPuzzle()
        break
      case Endpoint.GetProgress:
        rsp = await routeGetProgress()
        break
      case Endpoint.GetHistory:
        rsp = await routeGetHistory()
        break
      case Endpoint.GetLeaderboard:
        rsp = await routeGetLeaderboard()
        break
      case Endpoint.SubmitWord:
        rsp = await routeSubmitWord(reqMsg)
        break
      case Endpoint.OnMenuNewPost:
        rsp = await routeMenuNewPost()
        break
      case Endpoint.OnAppInstall:
        rsp = await routeAppInstall()
        break
      default:
        endpoint satisfies never
        rsp = {error: 'not found', status: 404}
        break
    }
  }

  writeJson<PartialJsonValue>('status' in rsp ? rsp.status : 200, rsp, rspMsg)
}

async function routeGetCounter(): Promise<GetCounterRsp> {
  const t3 = context.postId
  if (!t3) throw Error('no t3')
  return {count: await dbGetCounter(t3)}
}

async function routeInc(reqMsg: IncomingMessage): Promise<IncCounterRsp> {
  const t3 = context.postId
  if (!t3) throw Error('no t3')
  const req = await readJson<IncCounterReq>(reqMsg)
  return {count: await dbIncCounter(t3, req.amount)}
}

async function routeGetPuzzle(): Promise<GetPuzzleRsp> {
  const puzzle = todayPuzzle()
  return {
    letters: [...puzzle.letters],
    wordOfDayHint: puzzle.wordOfDay
      ? {
          category: puzzle.wordOfDay.category,
          length: puzzle.wordOfDay.word.length,
        }
      : undefined,
    longestLength: (puzzle.longestWords[0] as string).length,
    longestCommonLength: puzzle.longestCommonWords[0]?.length,
  }
}

async function routeGetProgress(): Promise<GetProgressRsp> {
  const t3 = context.postId
  const t2 = context.userId
  if (!t3) throw Error('no t3')
  if (!t2) throw Error('no t2')
  const puzzle = todayPuzzle()
  const board = boardId(todayKey(), puzzle.letters)
  const startedAt = await dbGetOrStartTimer(t3, t2, board)
  const entries = await dbGetFoundEntries(t3, t2, board)
  const found = entries
    .filter(entry => isWithinTimeLimit(entry.foundAt, startedAt))
    .map(entry => entry.word)
  const foundZen = entries
    .filter(entry => !isWithinTimeLimit(entry.foundAt, startedAt))
    .map(entry => entry.word)
  const allFound = entries.map(entry => entry.word)
  const score = found.reduce((sum, word) => sum + scoreWord(word), 0)
  const wordOfDay =
    puzzle.wordOfDay && allFound.includes(puzzle.wordOfDay.word)
      ? puzzle.wordOfDay.word
      : undefined
  const foundLongest = allFound.filter(word =>
    puzzle.longestWords.includes(word),
  )
  const foundLongestCommon = allFound.filter(word =>
    puzzle.longestCommonWords.includes(word),
  )
  const remainingMs = Math.max(0, startedAt + TIME_LIMIT_MS - Date.now())
  return {
    found,
    foundZen,
    score,
    wordOfDay,
    foundLongest,
    foundLongestCommon,
    remainingMs,
  }
}

async function routeGetHistory(): Promise<GetHistoryRsp> {
  const t3 = context.postId
  const t2 = context.userId
  if (!t3) throw Error('no t3')
  if (!t2) throw Error('no t2')
  return {history: await dbGetHistory(t3, t2)}
}

async function routeGetLeaderboard(): Promise<GetLeaderboardRsp> {
  const t3 = context.postId
  const t2 = context.userId
  if (!t3) throw Error('no t3')
  if (!t2) throw Error('no t2')
  const puzzle = todayPuzzle()
  const board = boardId(todayKey(), puzzle.letters)
  const leaders = await dbGetLeaderboard(t3, board)
  return {
    entries: leaders.map(entry => ({
      username: entry.username,
      score: entry.score,
      wordOfDay: entry.wordOfDay,
      longest: entry.longest,
      isYou: entry.userId === t2,
    })),
  }
}

async function routeSubmitWord(
  reqMsg: IncomingMessage,
): Promise<SubmitWordRsp> {
  const t3 = context.postId
  const t2 = context.userId
  if (!t3) throw Error('no t3')
  if (!t2) throw Error('no t2')
  const req = await readJson<SubmitWordReq>(reqMsg)
  const puzzle = todayPuzzle()
  const board = boardId(todayKey(), puzzle.letters)
  const found = new Set(await dbGetFound(t3, t2, board))
  const result = await submitWord(
    puzzleLetterSet(puzzle),
    found,
    localChecker(puzzle.words),
    req.word,
  )
  if (!result.ok) return result
  const foundAt = Date.now()
  const startedAt = await dbAddFound(
    t3,
    t2,
    board,
    result.word,
    foundAt,
    context.username ?? 'Anonymous',
    puzzle.wordOfDay?.word,
    [...puzzle.longestWords, ...puzzle.longestCommonWords],
  )
  return {
    ...result,
    ...(isWithinTimeLimit(foundAt, startedAt) ? {} : {zen: true}),
    ...(puzzle.wordOfDay?.word === result.word ? {wordOfDay: true} : {}),
    ...(puzzle.longestWords.includes(result.word) ? {longest: true} : {}),
    ...(puzzle.longestCommonWords.includes(result.word)
      ? {longestCommon: true}
      : {}),
  }
}

async function routeMenuNewPost(): Promise<UiResponse> {
  const post = await reddit.submitCustomPost({title: context.appSlug})
  return {
    showToast: {text: `Post ${post.id} created.`, appearance: 'success'},
    navigateTo: post.url,
  }
}

async function routeAppInstall(): Promise<TriggerResponse> {
  await reddit.submitCustomPost({title: context.appSlug})
  return {}
}

async function readJson<T>(reqMsg: IncomingMessage): Promise<T> {
  const chunks: Uint8Array[] = []
  reqMsg.on('data', chunk => chunks.push(chunk))
  await once(reqMsg, 'end')
  return JSON.parse(`${Buffer.concat(chunks)}`)
}

function writeJson<T extends PartialJsonValue>(
  status: number,
  json: Readonly<T>,
  rsp: ServerResponse,
): void {
  const body = JSON.stringify(json)
  const len = Buffer.byteLength(body)
  rsp.writeHead(status, {
    'Content-Length': len,
    'Content-Type': 'application/json',
  })
  rsp.end(body)
}
