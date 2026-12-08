import './style.css'
import {MIN_WORD_LEN, type RejectReason, scoreWord} from '../shared/wordGame.ts'
import {
  fetchGetHistory,
  fetchGetProgress,
  fetchGetPuzzle,
  fetchSubmitWord,
} from './fetch.ts'
import {loadLeaderboardInto} from './leaderboard.ts'
import {initThemeSelect} from './theme.ts'

// Used only if the server can't be reached at all (e.g. local dev without a
// backend). The server is always the authority on which puzzle is live today.
const FALLBACK_LETTERS = ['S', 'T', 'A', 'R', 'E', 'L', 'I', 'N']

document.body.innerHTML = `
  <main id="app">
    <header class="bar">
      <span id="score" class="score">0</span><span class="label">points</span>
      <span id="count" class="count">0 words</span>
      <span id="timer" class="timer"></span>
      <button type="button" id="toggle-history" class="chip-btn bar-btn">History</button>
      <button type="button" id="toggle-leaderboard" class="chip-btn">Leaderboard</button>
      <select id="theme-select" class="theme-select" aria-label="Theme"></select>
    </header>
    <ul id="history" class="history" hidden></ul>
    <ul id="leaderboard" class="leaderboard" hidden></ul>
    <p id="hint" class="hint"></p>
    <p id="longest-hint" class="hint"></p>
    <div class="letters-row">
      <div id="letters" class="letters" aria-label="Today's letters"></div>
      <button type="button" id="shuffle" class="shuffle" aria-label="Shuffle letters">⟳</button>
    </div>
    <form id="entry" class="entry" autocomplete="off">
      <input id="word" type="text" maxlength="30"
        autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
        enterkeyhint="go" aria-label="Type a word" />
      <button type="button" id="backspace" aria-label="Delete letter">⌫</button>
      <button type="submit" id="submit">Enter</button>
    </form>
    <p id="feedback" class="feedback" role="status" aria-live="polite"></p>
    <ul id="found" class="found" aria-label="Words found"></ul>
    <div id="zen-label" hidden>
      <p class="bar">
        <span id="zen-total-score" class="score">0</span><span class="label">points</span>
        <span id="zen-total-count" class="count">0 words</span>
      </p>
      <p class="hint">
        <span class="zen-heading">Zen mode</span>
        <span id="zen-score">0</span> pts,
        <span id="zen-count">0 words</span> (doesn't count toward today's score)
      </p>
    </div>
    <ul id="found-zen" class="found" aria-label="Zen mode words found" hidden></ul>
  </main>`

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T
const hintEl = $('hint')
const longestHintEl = $('longest-hint')
const lettersEl = $('letters')
const shuffleBtn = $<HTMLButtonElement>('shuffle')
const form = $<HTMLFormElement>('entry')
const input = $<HTMLInputElement>('word')
const submitBtn = $<HTMLButtonElement>('submit')
const backBtn = $<HTMLButtonElement>('backspace')
const feedback = $('feedback')
const scoreEl = $('score')
const countEl = $('count')
const foundEl = $('found')
const timerEl = $('timer')
const zenLabelEl = $('zen-label')
const zenFoundEl = $('found-zen')
const zenScoreEl = $('zen-score')
const zenCountEl = $('zen-count')
const zenTotalScoreEl = $('zen-total-score')
const zenTotalCountEl = $('zen-total-count')
const historyBtn = $<HTMLButtonElement>('toggle-history')
const historyEl = $('history')
const leaderboardBtn = $<HTMLButtonElement>('toggle-leaderboard')
const leaderboardEl = $('leaderboard')
const themeSelect = $<HTMLSelectElement>('theme-select')
initThemeSelect(themeSelect)

const MESSAGES: Record<RejectReason, string> = {
  'too-short': 'Words need at least 2 letters',
  'invalid-letters': "Use only today's letters",
  'already-found': 'Already found',
  'not-a-word': 'Not in the word list',
}

const wordOfDayMessage = (points: number) =>
  `★ Today's Word of the Day! +${points}`
const longestMessage = (points: number) => `★ Longest word! +${points}`
const longestCommonMessage = (points: number) =>
  `★ Longest common word! +${points}`

// Word validity, scoring, and the found-words list are decided by the
// server (src/server/server.ts); the letter set and foundWords here are
// only for input filtering and so obviously-invalid submissions (too
// short, off-board letters, already found) can be rejected instantly,
// without waiting on a round trip for something the server would've
// rejected anyway.
const puzzle = await fetchGetPuzzle()
const letters = puzzle?.letters ?? FALLBACK_LETTERS
const letterSet = new Set(letters.map(letter => letter.toUpperCase()))
const foundWords = new Set<string>()
let score = 0
let foundCount = 0
let zenScore = 0
let zenFoundCount = 0

function revealWordOfDayHint(word: string) {
  hintEl.textContent = `You found today's Word of the Day: ${word}!`
  hintEl.classList.add('revealed')
}

if (puzzle?.wordOfDayHint) {
  const {category, length} = puzzle.wordOfDayHint
  // "a 6-letter ANIMAL" vs "an 8-letter TOOL" -- the only lengths a board
  // can actually produce that start with a vowel sound.
  const article = [8, 11, 18].includes(length) ? 'an' : 'a'
  hintEl.textContent = `Today's Word of the Day is ${article} ${length}-letter ${category.toUpperCase()}`
} else {
  hintEl.remove()
}

function revealLongestHint(word: string, isCommon: boolean) {
  longestHintEl.textContent = isCommon
    ? `You found the longest common word: ${word}!`
    : `You found the longest word: ${word}!`
  longestHintEl.classList.add('revealed')
}

if (puzzle) {
  const {longestLength, longestCommonLength} = puzzle
  longestHintEl.textContent =
    longestCommonLength && longestCommonLength !== longestLength
      ? `Longest word today: ${longestLength} letters (${longestCommonLength}, if you stick to common words)`
      : `Longest word today: ${longestLength} letters`
} else {
  longestHintEl.remove()
}

// Alphabetical by default (easiest to scan for a particular letter); players
// can shuffle to an order that might suggest different words.
function renderTiles(order: readonly string[]) {
  lettersEl.innerHTML = ''
  for (const letter of order) {
    const tile = document.createElement('button')
    tile.type = 'button'
    tile.className = 'tile'
    tile.textContent = letter.toUpperCase()
    tile.addEventListener('pointerdown', e => {
      e.preventDefault()
      input.value += letter.toLowerCase()
      input.focus()
    })
    lettersEl.append(tile)
  }
}

function shuffled(order: readonly string[]): string[] {
  const result = [...order]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j] as string, result[i] as string]
  }
  return result
}

let displayOrder = [...letters].sort((a, b) => a.localeCompare(b))
renderTiles(displayOrder)

shuffleBtn.addEventListener('click', () => {
  displayOrder = shuffled(displayOrder)
  renderTiles(displayOrder)
  input.focus()
})

for (const btn of [
  submitBtn,
  backBtn,
  shuffleBtn,
  historyBtn,
  leaderboardBtn,
]) {
  btn.addEventListener('pointerdown', e => e.preventDefault())
}
backBtn.addEventListener('click', () => {
  input.value = input.value.slice(0, -1)
  input.focus()
})

// The button's label never changes (just "History") so toggling it can't
// change its width and reflow the header row at narrow viewports -- the
// panel appearing/disappearing below is indicator enough, and
// aria-expanded covers the state for assistive tech.
let historyLoaded = false
historyBtn.setAttribute('aria-expanded', 'false')
historyBtn.addEventListener('click', async () => {
  const wasHidden = historyEl.hasAttribute('hidden')
  if (!wasHidden) {
    historyEl.setAttribute('hidden', '')
    historyBtn.setAttribute('aria-expanded', 'false')
    return
  }
  historyEl.removeAttribute('hidden')
  historyBtn.setAttribute('aria-expanded', 'true')
  if (historyLoaded) return
  historyLoaded = true
  const result = await fetchGetHistory()
  if (!result) {
    const li = document.createElement('li')
    li.textContent = "Couldn't load history."
    historyEl.append(li)
  } else if (result.history.length === 0) {
    const li = document.createElement('li')
    li.textContent = 'No past days yet.'
    historyEl.append(li)
  } else {
    for (const day of result.history) {
      const li = document.createElement('li')
      li.textContent = `${day.date}: ${day.score} pts (${day.count} word${day.count === 1 ? '' : 's'})`
      historyEl.append(li)
    }
  }
})

// Unlike history (past days, written once and done), today's leaderboard
// keeps changing while people play -- so this refetches every time it's
// opened, rather than caching after the first load.
leaderboardBtn.setAttribute('aria-expanded', 'false')
leaderboardBtn.addEventListener('click', async () => {
  const wasHidden = leaderboardEl.hasAttribute('hidden')
  if (!wasHidden) {
    leaderboardEl.setAttribute('hidden', '')
    leaderboardBtn.setAttribute('aria-expanded', 'false')
    return
  }
  leaderboardEl.removeAttribute('hidden')
  leaderboardBtn.setAttribute('aria-expanded', 'true')
  await loadLeaderboardInto(leaderboardEl)
})

// Letters display lowercase (the field is styled uppercase via CSS); matching
// against the puzzle always happens uppercased, so typed case never matters.
let composing = false
const filterInput = () => {
  const clean = [...input.value.toLowerCase()]
    .filter(c => letterSet.has(c.toUpperCase()))
    .join('')
  if (clean !== input.value) input.value = clean
}
input.addEventListener('compositionstart', () => (composing = true))
input.addEventListener('compositionend', () => {
  composing = false
  filterInput()
})
input.addEventListener('input', () => {
  if (!composing) filterInput()
})

document.addEventListener('keydown', e => {
  if (
    document.activeElement !== input &&
    e.key.length === 1 &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey
  ) {
    input.focus()
  }
})

let feedbackTimer: number | undefined
function show(message: string, kind: 'good' | 'bad' | 'word-of-day') {
  feedback.textContent = message
  feedback.className = `feedback ${kind}`
  if (kind === 'bad') {
    input.classList.remove('shake')
    void input.offsetWidth
    input.classList.add('shake')
  }
  clearTimeout(feedbackTimer)
  feedbackTimer = window.setTimeout(() => (feedback.textContent = ''), 1400)
}

type Highlight = {
  wordOfDay?: boolean
  longest?: boolean
  longestCommon?: boolean
}

function addFound(word: string, points: number, highlight: Highlight = {}) {
  const li = document.createElement('li')
  if (highlight.wordOfDay) li.classList.add('word-of-day')
  if (highlight.longest || highlight.longestCommon) li.classList.add('longest')
  li.textContent = word
  const pts = document.createElement('span')
  pts.textContent = `${points}`
  li.append(pts)
  foundEl.prepend(li) // newest first; hydration walks oldest-to-newest below
  foundWords.add(word)
  score += points
  foundCount += 1
  scoreEl.textContent = `${score}`
  countEl.textContent = `${foundCount} word${foundCount === 1 ? '' : 's'}`
}

// Zen-mode finds get their own list -- they're still fun to find, but never
// move the score/count that's locked in once the timed window closes.
function addZenFound(word: string, points: number, highlight: Highlight = {}) {
  const li = document.createElement('li')
  if (highlight.wordOfDay) li.classList.add('word-of-day')
  if (highlight.longest || highlight.longestCommon) li.classList.add('longest')
  li.textContent = word
  const pts = document.createElement('span')
  pts.textContent = `${points}`
  li.append(pts)
  zenFoundEl.prepend(li)
  foundWords.add(word)
  zenScore += points
  zenFoundCount += 1
  zenScoreEl.textContent = `${zenScore}`
  zenCountEl.textContent = `${zenFoundCount} word${zenFoundCount === 1 ? '' : 's'}`
  updateZenTotal()
}

// Locked (timed) + zen, combined -- shown top-left of the zen block since
// that's the number players actually want at a glance, not two separate ones.
function updateZenTotal() {
  const totalScore = score + zenScore
  const totalCount = foundCount + zenFoundCount
  zenTotalScoreEl.textContent = `${totalScore}`
  zenTotalCountEl.textContent = `${totalCount} word${totalCount === 1 ? '' : 's'}`
}

function formatTime(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

let zenMode = false
let timerInterval: number | undefined
function enterZenMode() {
  if (zenMode) return
  zenMode = true
  clearInterval(timerInterval)
  timerEl.textContent = 'Zen mode'
  timerEl.classList.add('zen')
  zenLabelEl.removeAttribute('hidden')
  zenFoundEl.removeAttribute('hidden')
  updateZenTotal()
}

function startCountdown(initialRemainingMs: number) {
  let remainingMs = initialRemainingMs
  if (remainingMs <= 0) {
    enterZenMode()
    return
  }
  timerEl.textContent = formatTime(remainingMs)
  timerInterval = window.setInterval(() => {
    remainingMs -= 1000
    if (remainingMs <= 0) {
      enterZenMode()
    } else {
      timerEl.textContent = formatTime(remainingMs)
    }
  }, 1000)
}

form.addEventListener('submit', async e => {
  e.preventDefault()
  const raw = input.value
  input.value = ''
  input.focus()
  if (!raw) return
  // Reject obviously-invalid entries locally -- same rules submitWord()
  // applies server-side, just resolved instantly instead of waiting on a
  // round trip for something that was never going to be checked against
  // the dictionary anyway. A word that passes all three still always goes
  // to the server: only it knows the real dictionary and timing window.
  const word = raw.trim().toUpperCase()
  if (word.length < MIN_WORD_LEN) {
    show(MESSAGES['too-short'], 'bad')
    return
  }
  if ([...word].some(letter => !letterSet.has(letter))) {
    show(MESSAGES['invalid-letters'], 'bad')
    return
  }
  if (foundWords.has(word)) {
    show(MESSAGES['already-found'], 'bad')
    return
  }
  const result = await fetchSubmitWord(raw)
  if (!result) {
    show("Couldn't check that word. Try again.", 'bad')
  } else if (result.ok) {
    const highlight = {
      wordOfDay: result.wordOfDay,
      longest: result.longest,
      longestCommon: result.longestCommon,
    }
    if (result.zen) addZenFound(result.word, result.points, highlight)
    else addFound(result.word, result.points, highlight)
    if (result.wordOfDay) revealWordOfDayHint(result.word)
    if (result.longest || result.longestCommon)
      revealLongestHint(result.word, !result.longest)
    const message = result.wordOfDay
      ? wordOfDayMessage(result.points)
      : result.longest
        ? longestMessage(result.points)
        : result.longestCommon
          ? longestCommonMessage(result.points)
          : result.zen
            ? `+${result.points} (zen)`
            : `+${result.points}`
    show(message, result.wordOfDay ? 'word-of-day' : 'good')
  } else {
    show(MESSAGES[result.reason], 'bad')
  }
})

input.focus()

const progress = await fetchGetProgress()
if (progress) {
  const foundLongest = new Set(progress.foundLongest)
  const foundLongestCommon = new Set(progress.foundLongestCommon)
  // Oldest to newest: each prepend pushes it above the previous ones, so
  // the most recently found word ends up on top, matching live play.
  for (const word of progress.found)
    addFound(word, scoreWord(word), {
      wordOfDay: word === progress.wordOfDay,
      longest: foundLongest.has(word),
      longestCommon: foundLongestCommon.has(word),
    })
  for (const word of progress.foundZen)
    addZenFound(word, scoreWord(word), {
      wordOfDay: word === progress.wordOfDay,
      longest: foundLongest.has(word),
      longestCommon: foundLongestCommon.has(word),
    })
  if (progress.wordOfDay) revealWordOfDayHint(progress.wordOfDay)
  const longestFound =
    progress.foundLongest[0] ?? progress.foundLongestCommon[0]
  if (longestFound)
    revealLongestHint(longestFound, !progress.foundLongest.length)
  startCountdown(progress.remainingMs)
} else {
  // No server reachable (local fallback) -- there's no enforcement behind a
  // countdown here, so don't show a fake one.
  timerEl.remove()
}
