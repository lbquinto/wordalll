import './style.css'
import {requestExpandedMode} from '@devvit/web/client'
import {fetchGetPuzzle} from './fetch.ts'
import {loadLeaderboardInto} from './leaderboard.ts'
import {initThemeSelect} from './theme.ts'

const startBtn = document.getElementById('start-btn') as HTMLButtonElement
startBtn.addEventListener('click', ev => requestExpandedMode(ev, 'game'))

initThemeSelect(document.getElementById('theme-select') as HTMLSelectElement)

const boardChip = document.getElementById('board-chip') as HTMLDivElement
void fetchGetPuzzle().then(puzzle => {
  if (puzzle)
    boardChip.textContent = `Today's board · ${puzzle.letters.length} letters`
})

// Reloads every time the details is opened (not just once), same rationale
// as the in-game panel: today's standings keep changing while people play.
const leaderboardDetails = document.getElementById(
  'leaderboard-details',
) as HTMLDetailsElement
const leaderboardEl = document.getElementById('leaderboard') as HTMLUListElement
leaderboardDetails.addEventListener('toggle', () => {
  if (leaderboardDetails.open) void loadLeaderboardInto(leaderboardEl)
})
