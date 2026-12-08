import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import type {AddressInfo, Server} from 'node:net'
import {after, before, beforeEach, test} from 'node:test'
import {type Context, redis, runWithContext} from '@devvit/web/server'
import {
  Endpoint,
  type ErrorRsp,
  type GetCounterRsp,
  type GetHistoryRsp,
  type GetLeaderboardRsp,
  type GetProgressRsp,
  type IncCounterReq,
  type IncCounterRsp,
  type SubmitWordReq,
  type SubmitWordRsp,
} from '../shared/api.ts'
import {puzzleForDate, todayKey} from '../shared/puzzles/index.ts'
import {boardId, dbAddFound, dbGetFound, startKey, TIME_LIMIT_MS} from './db.ts'
import {liveDailyPuzzle} from './liveDailyPuzzle.ts'
import {onReq} from './server.ts'

// Whichever puzzle is actually live for "today" -- tests must not assume a
// fixed letter set, since this rotates daily (see todayPuzzle() in server.ts,
// which this mirrors exactly).
const PUZZLE = puzzleForDate(todayKey(), liveDailyPuzzle(todayKey()))
const PUZZLE_LETTERS = new Set(
  PUZZLE.letters.map(letter => letter.toUpperCase()),
)
const OUTSIDE_LETTER = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(
  letter => !PUZZLE_LETTERS.has(letter),
) as string

let server: Server
let serverURL: string
const redisValues = new Map<string, number>()
const redisZSets = new Map<string, Map<string, number>>()
const redisHashes = new Map<string, Map<string, string>>()
const redisGet = redis.get.bind(redis)
const redisSet = redis.set.bind(redis)
const redisIncrBy = redis.incrBy.bind(redis)
const redisZAdd = redis.zAdd.bind(redis)
const redisZRange = redis.zRange.bind(redis)
const redisHSet = redis.hSet.bind(redis)
const redisHGetAll = redis.hGetAll.bind(redis)

before(async () => {
  redis.get = async key =>
    redisValues.has(key) ? `${redisValues.get(key)}` : undefined
  redis.set = async (key, value) => {
    redisValues.set(key, Number(value))
    return 'OK'
  }
  redis.incrBy = async (key, amount) => {
    const value = (redisValues.get(key) ?? 0) + amount
    redisValues.set(key, value)
    return value
  }
  redis.zAdd = async (key, ...members) => {
    const zSet = redisZSets.get(key) ?? new Map()
    for (const member of members) zSet.set(member.member, member.score)
    redisZSets.set(key, zSet)
    return members.length
  }
  redis.zRange = async key =>
    [...(redisZSets.get(key) ?? new Map())].map(([member, score]) => ({
      member,
      score,
    }))
  redis.hSet = async (key, fieldValues) => {
    const hash = redisHashes.get(key) ?? new Map()
    for (const [field, value] of Object.entries(fieldValues))
      hash.set(field, value)
    redisHashes.set(key, hash)
    return Object.keys(fieldValues).length
  }
  redis.hGetAll = async key =>
    Object.fromEntries(redisHashes.get(key) ?? new Map())

  server = createServer(async (req, rsp) => {
    await runWithContext(
      {
        appName: 'wordalll',
        postId: 't3_123',
        userId: 't2_123',
        username: 'username',
      } as unknown as Context,
      () => onReq(req, rsp),
    )
  })
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const info = server.address() as AddressInfo
  serverURL = `http://127.0.0.1:${info.port}`
})

after(async () => {
  redis.get = redisGet
  redis.set = redisSet
  redis.incrBy = redisIncrBy
  redis.zAdd = redisZAdd
  redis.zRange = redisZRange
  redis.hSet = redisHSet
  redis.hGetAll = redisHGetAll
  if (!server.listening) return
  await new Promise<void>((resolve, reject) => {
    server.close(err => (err ? reject(err) : resolve()))
  })
})

beforeEach(() => {
  redisValues.clear()
  redisZSets.clear()
  redisHashes.clear()
})

test('get counter', async () => {
  const rsp = await fetch(`${serverURL}/${Endpoint.GetCounter}`)
  assert.equal(rsp.status, 200)
  assert.equal(rsp.headers.get('Content-Type'), 'application/json')
  assert.deepEqual<GetCounterRsp>(await rsp.json(), {count: 0})
})

test('inc', async () => {
  const req: IncCounterReq = {amount: 1}
  const rsp = await fetch(`${serverURL}/${Endpoint.IncCounter}`, {
    body: JSON.stringify(req),
    headers: {'Content-Type': 'application/json'},
    method: 'POST',
  })
  assert.equal(rsp.status, 200)
  assert.equal(rsp.headers.get('Content-Type'), 'application/json')
  assert.deepEqual<IncCounterRsp>(await rsp.json(), {count: 1})
})

test('wrong method', async () => {
  const rsp = await fetch(`${serverURL}/${Endpoint.IncCounter}`)
  assert.equal(rsp.status, 404)
  assert.deepEqual<ErrorRsp>(await rsp.json(), {
    error: 'not found',
    status: 404,
  })
})

test('404', async () => {
  const rsp = await fetch(serverURL)
  assert.equal(rsp.status, 404)
  assert.deepEqual<ErrorRsp>(await rsp.json(), {
    error: 'not found',
    status: 404,
  })
})

async function submitWord(word: string): Promise<SubmitWordRsp> {
  const req: SubmitWordReq = {word}
  const rsp = await fetch(`${serverURL}/${Endpoint.SubmitWord}`, {
    body: JSON.stringify(req),
    headers: {'Content-Type': 'application/json'},
    method: 'POST',
  })
  assert.equal(rsp.status, 200)
  return rsp.json()
}

async function getProgress(): Promise<GetProgressRsp> {
  const rsp = await fetch(`${serverURL}/${Endpoint.GetProgress}`)
  assert.equal(rsp.status, 200)
  return rsp.json()
}

async function getHistory(): Promise<GetHistoryRsp> {
  const rsp = await fetch(`${serverURL}/${Endpoint.GetHistory}`)
  assert.equal(rsp.status, 200)
  return rsp.json()
}

async function getLeaderboard(): Promise<GetLeaderboardRsp> {
  const rsp = await fetch(`${serverURL}/${Endpoint.GetLeaderboard}`)
  assert.equal(rsp.status, 200)
  return rsp.json()
}

test('get puzzle returns letters, word-of-day hint, and longest lengths', async () => {
  const rsp = await fetch(`${serverURL}/${Endpoint.GetPuzzle}`)
  assert.equal(rsp.status, 200)
  const body = await rsp.text()
  // JSON.stringify drops undefined-valued properties entirely, so an absent
  // word-of-day must be asserted as a MISSING key, not an explicit `undefined`
  // one -- assert/strict's deepEqual treats those as different.
  assert.deepEqual(JSON.parse(body), {
    letters: [...PUZZLE.letters],
    ...(PUZZLE.wordOfDay
      ? {
          wordOfDayHint: {
            category: PUZZLE.wordOfDay.category,
            length: PUZZLE.wordOfDay.word.length,
          },
        }
      : {}),
    longestLength: (PUZZLE.longestWords[0] as string).length,
    ...(PUZZLE.longestCommonWords[0]
      ? {longestCommonLength: PUZZLE.longestCommonWords[0].length}
      : {}),
  })
  const leaked = [
    ...(PUZZLE.wordOfDay ? [PUZZLE.wordOfDay.word] : []),
    ...PUZZLE.longestWords,
    ...PUZZLE.longestCommonWords,
  ].filter(word => body.includes(word))
  assert.deepEqual(
    leaked,
    [],
    'none of the word-of-day/longest words themselves may leak -- only hints/lengths',
  )
})

// The daily generator targets 80-2000 words, so there are always at least two
// that also aren't today's word-of-day or a longest word (so fixtures can't
// accidentally collide with those features' own tests below).
const isFeatured = (word: string) =>
  word === PUZZLE.wordOfDay?.word ||
  PUZZLE.longestWords.includes(word) ||
  PUZZLE.longestCommonWords.includes(word)
const wordA = PUZZLE.words.find(word => !isFeatured(word)) as string
const wordB = PUZZLE.words.find(
  word => word !== wordA && !isFeatured(word),
) as string

test('submit a valid word', async () => {
  assert.deepEqual<SubmitWordRsp>(await submitWord(wordA.toLowerCase()), {
    ok: true,
    word: wordA,
    points: wordA.length,
  })
})

test('submit is case-insensitive', async () => {
  assert.deepEqual<SubmitWordRsp>(await submitWord(wordA.toUpperCase()), {
    ok: true,
    word: wordA,
    points: wordA.length,
  })
})

test('submit rejects letters outside the puzzle', async () => {
  assert.deepEqual<SubmitWordRsp>(await submitWord(OUTSIDE_LETTER.repeat(2)), {
    ok: false,
    reason: 'invalid-letters',
  })
})

test('submit rejects words not in the dictionary', async () => {
  // A single puzzle letter repeated is never a real word.
  const notAWord = (PUZZLE.letters[0] as string).repeat(10)
  assert.deepEqual<SubmitWordRsp>(await submitWord(notAWord), {
    ok: false,
    reason: 'not-a-word',
  })
})

test('submit rejects a word already found', async () => {
  await submitWord(wordA)
  assert.deepEqual<SubmitWordRsp>(await submitWord(wordA), {
    ok: false,
    reason: 'already-found',
  })
})

test('progress starts empty and accumulates across submissions', async () => {
  const {remainingMs: r1, ...rest1} = await getProgress()
  assert.ok(r1 > TIME_LIMIT_MS - 5000)
  assert.deepEqual(rest1, {
    found: [],
    foundZen: [],
    score: 0,
    foundLongest: [],
    foundLongestCommon: [],
  })

  await submitWord(wordA)
  await submitWord(wordB)
  const {remainingMs: r2, ...rest2} = await getProgress()
  assert.ok(r2 > TIME_LIMIT_MS - 5000)
  assert.deepEqual(rest2, {
    found: [wordA, wordB],
    foundZen: [],
    score: wordA.length + wordB.length,
    foundLongest: [],
    foundLongestCommon: [],
  })
})

test('submitting the word-of-day sets the special flag', async t => {
  if (!PUZZLE.wordOfDay)
    return t.skip("no word-of-day candidate for today's board")
  const word = PUZZLE.wordOfDay.word
  // The word-of-day pick isn't guaranteed to be distinct from a longest word
  // (both are drawn from the same board) -- derive these rather than assume.
  assert.deepEqual<SubmitWordRsp>(await submitWord(word), {
    ok: true,
    word,
    points: word.length,
    wordOfDay: true,
    ...(PUZZLE.longestWords.includes(word) ? {longest: true} : {}),
    ...(PUZZLE.longestCommonWords.includes(word) ? {longestCommon: true} : {}),
  })
})

test('submitting a non-word-of-day word does not set the flag', async () => {
  assert.deepEqual<SubmitWordRsp>(await submitWord(wordA), {
    ok: true,
    word: wordA,
    points: wordA.length,
  })
})

test('progress reveals the word-of-day only after it is found', async t => {
  if (!PUZZLE.wordOfDay)
    return t.skip("no word-of-day candidate for today's board")
  const word = PUZZLE.wordOfDay.word
  const {remainingMs: r1, ...rest1} = await getProgress()
  assert.ok(r1 > TIME_LIMIT_MS - 5000)
  assert.deepEqual(rest1, {
    found: [],
    foundZen: [],
    score: 0,
    foundLongest: [],
    foundLongestCommon: [],
  })
  await submitWord(word)
  // The word-of-day pick isn't guaranteed to be distinct from a longest word
  // (both are drawn from the same board) -- derive these rather than assume.
  const {remainingMs: r2, ...rest2} = await getProgress()
  assert.ok(r2 > TIME_LIMIT_MS - 5000)
  assert.deepEqual(rest2, {
    found: [word],
    foundZen: [],
    score: word.length,
    wordOfDay: word,
    foundLongest: PUZZLE.longestWords.includes(word) ? [word] : [],
    foundLongestCommon: PUZZLE.longestCommonWords.includes(word) ? [word] : [],
  })
})

test('longest words are always non-empty', async () => {
  assert.ok(PUZZLE.longestWords.length > 0)
})

test('submitting a longest word sets the flag and shows up in progress', async t => {
  // Excludes a coincidental match with the word-of-day, so this test's own
  // expectations don't have to account for that unrelated feature's flag too.
  const word = PUZZLE.longestWords.find(w => w !== PUZZLE.wordOfDay?.word)
  if (!word) return t.skip('every longest word today is also the word-of-day')
  assert.deepEqual<SubmitWordRsp>(await submitWord(word), {
    ok: true,
    word,
    points: word.length,
    ...(PUZZLE.longestCommonWords.includes(word) ? {longestCommon: true} : {}),
    longest: true,
  })
  const progress = await getProgress()
  assert.deepEqual(progress.foundLongest, [word])
})

test('submitting a longest-common word that is not the true longest sets only that flag', async t => {
  const word = PUZZLE.longestCommonWords.find(
    w => !PUZZLE.longestWords.includes(w) && w !== PUZZLE.wordOfDay?.word,
  )
  if (!word)
    return t.skip(
      'every longest-common word on this board is also a true-longest word or the word-of-day',
    )
  assert.deepEqual<SubmitWordRsp>(await submitWord(word), {
    ok: true,
    word,
    points: word.length,
    longestCommon: true,
  })
  const progress = await getProgress()
  assert.deepEqual(progress.foundLongestCommon, [word])
})

test('found words are scoped per day, not just per post/user', async () => {
  await dbAddFound(
    't3_123',
    't2_123',
    '2020-01-01',
    'FOO',
    Date.now(),
    'username',
    undefined,
    [],
  )
  await dbAddFound(
    't3_123',
    't2_123',
    '2020-01-02',
    'BAR',
    Date.now(),
    'username',
    undefined,
    [],
  )
  assert.deepEqual(await dbGetFound('t3_123', 't2_123', '2020-01-01'), ['FOO'])
  assert.deepEqual(await dbGetFound('t3_123', 't2_123', '2020-01-02'), ['BAR'])
})

test('progress does not carry over once the board changes for a new day', async () => {
  // Simulates yesterday's leftover state directly (bypassing the live
  // GetProgress/SubmitWord routes, which always resolve to *today*): if
  // found-words were scoped only by post+user (the original bug), today's
  // progress would incorrectly include yesterday's words/score.
  await dbAddFound(
    't3_123',
    't2_123',
    '2000-01-01',
    'ZZZZZZZZZZZZZZZZZZZZ',
    Date.now(),
    'username',
    undefined,
    [],
  )
  const {remainingMs, ...rest} = await getProgress()
  assert.ok(remainingMs > TIME_LIMIT_MS - 5000)
  assert.deepEqual(rest, {
    found: [],
    foundZen: [],
    score: 0,
    foundLongest: [],
    foundLongestCommon: [],
  })
})

test('history starts empty and gains an entry once a word is found today', async () => {
  assert.deepEqual(await getHistory(), {history: []})
  await submitWord(wordA)
  await submitWord(wordB)
  assert.deepEqual(await getHistory(), {
    history: [{date: todayKey(), score: wordA.length + wordB.length, count: 2}],
  })
})

test('history includes past days, most recent first', async () => {
  await dbAddFound(
    't3_123',
    't2_123',
    '2000-01-01',
    'OLD',
    Date.now(),
    'username',
    undefined,
    [],
  )
  await dbAddFound(
    't3_123',
    't2_123',
    '2000-01-02',
    'NEWER',
    Date.now(),
    'username',
    undefined,
    [],
  )
  await submitWord(wordA)
  assert.deepEqual(await getHistory(), {
    history: [
      {date: todayKey(), score: wordA.length, count: 1},
      {date: '2000-01-02', score: 5, count: 1},
      {date: '2000-01-01', score: 3, count: 1},
    ],
  })
})

test('a same-day board swap resets live progress and keeps both boards in history', async () => {
  // Simulates a day's puzzle being regenerated with different letters
  // while the player already has progress on it -- e.g. during testing,
  // or if a day's puzzle is ever redeployed. "ZEBRA" is found on some
  // other board sharing today's date but different letters; it must not
  // leak into today's *actual* live board (a different boardId entirely),
  // and its own tally must not be overwritten once the real board's own
  // history entry is written for the same date.
  const today = todayKey()
  const otherBoard = boardId(today, ['Z', 'E', 'B', 'R', 'A'])
  await dbAddFound(
    't3_123',
    't2_123',
    otherBoard,
    'ZEBRA',
    Date.now(),
    'username',
    undefined,
    [],
  )

  const {remainingMs, ...rest} = await getProgress()
  assert.ok(remainingMs > TIME_LIMIT_MS - 5000)
  assert.deepEqual(rest, {
    found: [],
    foundZen: [],
    score: 0,
    foundLongest: [],
    foundLongestCommon: [],
  })

  await submitWord(wordA)

  const {history} = await getHistory()
  const byScore = (a: {score: number}, b: {score: number}) => a.score - b.score
  assert.deepEqual(
    [...history].sort(byScore),
    [
      {date: today, score: 'ZEBRA'.length, count: 1},
      {date: today, score: wordA.length, count: 1},
    ].sort(byScore),
  )
})

test('submitting a word within the timed window is not zen', async () => {
  const rsp = await submitWord(wordA)
  assert.equal('zen' in rsp, false)
})

test('a word found after the timed window closes is zen: no score, separate list', async () => {
  // Force this player's window to have already closed, as if they'd started
  // playing well before now -- GetProgress/SubmitWord both get-or-init this
  // key, so seeding it directly simulates an already-expired start.
  const board = boardId(todayKey(), PUZZLE.letters)
  redisValues.set(
    startKey('t3_123', 't2_123', board),
    Date.now() - TIME_LIMIT_MS - 5000,
  )
  assert.deepEqual<SubmitWordRsp>(await submitWord(wordA), {
    ok: true,
    word: wordA,
    points: wordA.length,
    zen: true,
  })
  const {remainingMs, ...rest} = await getProgress()
  assert.equal(remainingMs, 0)
  assert.deepEqual(rest, {
    found: [],
    foundZen: [wordA],
    score: 0,
    foundLongest: [],
    foundLongestCommon: [],
  })
})

test("history's score/count reflects only words found in the timed window, not zen finds", async () => {
  const board = boardId(todayKey(), PUZZLE.letters)
  redisValues.set(
    startKey('t3_123', 't2_123', board),
    Date.now() - TIME_LIMIT_MS - 5000,
  )
  await submitWord(wordA) // zen -- window already closed
  assert.deepEqual(await getHistory(), {
    history: [{date: todayKey(), score: 0, count: 0}],
  })
})

test('leaderboard starts empty', async () => {
  assert.deepEqual(await getLeaderboard(), {entries: []})
})

test('submitting a word adds this player to today’s leaderboard', async () => {
  await submitWord(wordA)
  assert.deepEqual<GetLeaderboardRsp>(await getLeaderboard(), {
    entries: [
      {
        username: 'username',
        score: wordA.length,
        wordOfDay: false,
        longest: false,
        isYou: true,
      },
    ],
  })
})

test('leaderboard ranks multiple players by score, highest first, and marks the requester as isYou', async () => {
  const board = boardId(todayKey(), PUZZLE.letters)
  // Bypasses submitWord/the live puzzle entirely -- these scores only need to
  // be comparable to each other, not valid board words.
  await dbAddFound(
    't3_123',
    't2_123',
    board,
    'AB',
    Date.now(),
    'username',
    undefined,
    [],
  )
  await dbAddFound(
    't3_123',
    't2_456',
    board,
    'ABCDEFGHIJ',
    Date.now(),
    'otherPlayer',
    undefined,
    [],
  )
  assert.deepEqual<GetLeaderboardRsp>(await getLeaderboard(), {
    entries: [
      {
        username: 'otherPlayer',
        score: 10,
        wordOfDay: false,
        longest: false,
        isYou: false,
      },
      {
        username: 'username',
        score: 2,
        wordOfDay: false,
        longest: false,
        isYou: true,
      },
    ],
  })
})

test('leaderboard marks the wordOfDay flag for a word found in the timed window', async t => {
  if (!PUZZLE.wordOfDay)
    return t.skip("no word-of-day candidate for today's board")
  await submitWord(PUZZLE.wordOfDay.word)
  const {entries} = await getLeaderboard()
  assert.equal(entries.length, 1)
  assert.equal(entries[0]?.wordOfDay, true)
})

test('leaderboard marks the longest flag for a longest word found in the timed window', async t => {
  const word = PUZZLE.longestWords.find(w => w !== PUZZLE.wordOfDay?.word)
  if (!word) return t.skip('every longest word today is also the word-of-day')
  await submitWord(word)
  const {entries} = await getLeaderboard()
  assert.equal(entries.length, 1)
  assert.equal(entries[0]?.longest, true)
})

test('leaderboard does not set wordOfDay/longest flags for a zen-mode find', async t => {
  if (!PUZZLE.wordOfDay)
    return t.skip("no word-of-day candidate for today's board")
  const board = boardId(todayKey(), PUZZLE.letters)
  redisValues.set(
    startKey('t3_123', 't2_123', board),
    Date.now() - TIME_LIMIT_MS - 5000,
  )
  await submitWord(PUZZLE.wordOfDay.word) // zen -- window already closed
  const {entries} = await getLeaderboard()
  assert.equal(entries.length, 1)
  assert.equal(entries[0]?.score, 0)
  assert.equal(entries[0]?.wordOfDay, false)
})
