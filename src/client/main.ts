import './style.css'
import {Game, localChecker, type RejectReason} from '../shared/game.ts'
import {TEST_PUZZLE} from '../shared/testPuzzle.ts'

const game = new Game(TEST_PUZZLE, localChecker(TEST_PUZZLE.words))

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T
const lettersEl = $('letters')
const form = $<HTMLFormElement>('entry')
const input = $<HTMLInputElement>('word')
const submitBtn = $<HTMLButtonElement>('submit')
const backBtn = $<HTMLButtonElement>('backspace')
const feedback = $('feedback')
const scoreEl = $('score')
const countEl = $('count')
const foundEl = $('found')

const MESSAGES: Record<RejectReason, string> = {
  'too-short': 'Words need at least 2 letters',
  'invalid-letters': "Use only today's letters",
  'already-found': 'Already found',
  'not-a-word': 'Not in the word list',
}

// Letter tiles (tap to type; the native keyboard works too)
for (const letter of TEST_PUZZLE.letters) {
  const tile = document.createElement('button')
  tile.type = 'button'
  tile.className = 'tile'
  tile.textContent = letter
  tile.addEventListener('pointerdown', e => {
    e.preventDefault() // don't steal focus from the input
    input.value += letter.toLowerCase()
    input.focus()
  })
  lettersEl.append(tile)
}

// Keep the keyboard open: buttons never take focus
for (const btn of [submitBtn, backBtn]) {
  btn.addEventListener('pointerdown', e => e.preventDefault())
}
backBtn.addEventListener('click', () => {
  input.value = input.value.slice(0, -1)
  input.focus()
})

// Strip letters not in today's set. Uses `input` (not keydown) for Android
// keyboards, and waits out IME composition so Gboard doesn't glitch.
let composing = false
const filterInput = () => {
  const clean = [...input.value.toLowerCase()]
    .filter(c => game.letterSet.has(c.toUpperCase()))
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

// Desktop: typing anywhere goes into the input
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
function show(message: string, kind: 'good' | 'bad') {
  feedback.textContent = message
  feedback.className = `feedback ${kind}`
  if (kind === 'bad') {
    input.classList.remove('shake')
    void input.offsetWidth // restart animation
    input.classList.add('shake')
  }
  clearTimeout(feedbackTimer)
  feedbackTimer = window.setTimeout(() => (feedback.textContent = ''), 1400)
}

function addFound(word: string, points: number) {
  const li = document.createElement('li')
  li.textContent = word
  const pts = document.createElement('span')
  pts.textContent = `${points}`
  li.append(pts)
  foundEl.prepend(li) // newest first
  scoreEl.textContent = `${game.score}`
  countEl.textContent = `${game.found.length} word${game.found.length === 1 ? '' : 's'}`
}

// Words count ONLY on Enter / Submit
form.addEventListener('submit', async e => {
  e.preventDefault()
  const raw = input.value
  input.value = ''
  input.focus()
  if (!raw) return
  try {
    const result = await game.submit(raw)
    if (result.ok) {
      addFound(result.word, result.points)
      show(`+${result.points}`, 'good')
    } else {
      show(MESSAGES[result.reason], 'bad')
    }
  } catch {
    show("Couldn't check that word. Try again.", 'bad')
  }
})

input.focus()
