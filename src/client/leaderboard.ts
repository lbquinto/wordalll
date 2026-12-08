import {fetchGetLeaderboard} from './fetch.ts'

/**
 * Renders today's leaderboard into `container` (a `<ul>`), replacing its
 * current contents. Shared between the in-game panel and the splash-page
 * panel (src/client/game.ts, src/client/splash.ts) so both stay in sync and
 * both always show live, current data rather than a cached snapshot.
 */
export async function loadLeaderboardInto(
  container: HTMLElement,
): Promise<void> {
  container.innerHTML = ''
  const loading = document.createElement('li')
  loading.textContent = 'Loading…'
  container.append(loading)

  const result = await fetchGetLeaderboard()
  container.innerHTML = ''

  if (!result) {
    const li = document.createElement('li')
    li.textContent = "Couldn't load leaderboard."
    container.append(li)
    return
  }
  if (result.entries.length === 0) {
    const li = document.createElement('li')
    li.textContent = 'No scores yet today.'
    container.append(li)
    return
  }

  for (const [i, entry] of result.entries.entries()) {
    const li = document.createElement('li')
    if (entry.isYou) li.classList.add('you')

    const rank = document.createElement('span')
    rank.className = 'lb-rank'
    rank.textContent = `${i + 1}.`

    const name = document.createElement('span')
    name.className = 'lb-name'
    name.textContent = entry.username

    li.append(rank, name)

    if (entry.wordOfDay) {
      const badge = document.createElement('span')
      badge.className = 'lb-badge wotd'
      badge.title = 'Found the Word of the Day'
      badge.textContent = '★'
      li.append(badge)
    }
    if (entry.longest) {
      const badge = document.createElement('span')
      badge.className = 'lb-badge longest'
      badge.title = 'Found the longest word'
      badge.textContent = '▲'
      li.append(badge)
    }

    const score = document.createElement('span')
    score.className = 'lb-score'
    score.textContent = `${entry.score}`
    li.append(score)

    container.append(li)
  }
}
