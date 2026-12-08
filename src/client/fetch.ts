import {
  Endpoint,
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

export async function fetchGetCounter(): Promise<GetCounterRsp | undefined> {
  let rsp
  try {
    rsp = await fetch(Endpoint.GetCounter, {
      headers: {Accept: 'application/json'},
    })
  } catch (err) {
    const msg = `HTTP error: ${err instanceof Error ? err.message : err}`
    console.error(msg)
    return
  }

  if (!rsp.ok) {
    const text = await rsp.text().catch(() => '')
    const err = `HTTP status ${rsp.status}: ${rsp.statusText}; ${text}`
    console.error(err)
    return
  }

  return (await rsp.json()) as GetCounterRsp
}

export async function fetchIncCounter(
  amount: number,
): Promise<IncCounterRsp | undefined> {
  const req: IncCounterReq = {amount}
  let rsp
  try {
    rsp = await fetch(Endpoint.IncCounter, {
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      method: 'POST',
      body: JSON.stringify(req),
    })
  } catch (err) {
    const msg = `HTTP error: ${err instanceof Error ? err.message : err}`
    console.error(msg)
    return
  }

  if (!rsp.ok) {
    const text = await rsp.text().catch(() => '')
    const err = `HTTP status ${rsp.status}: ${rsp.statusText}; ${text}`
    console.error(err)
    return
  }

  return (await rsp.json()) as IncCounterRsp
}

export async function fetchGetPuzzle(): Promise<GetPuzzleRsp | undefined> {
  let rsp
  try {
    rsp = await fetch(Endpoint.GetPuzzle, {
      headers: {Accept: 'application/json'},
    })
  } catch (err) {
    const msg = `HTTP error: ${err instanceof Error ? err.message : err}`
    console.error(msg)
    return
  }

  if (!rsp.ok) {
    const text = await rsp.text().catch(() => '')
    const err = `HTTP status ${rsp.status}: ${rsp.statusText}; ${text}`
    console.error(err)
    return
  }

  return (await rsp.json()) as GetPuzzleRsp
}

export async function fetchGetProgress(): Promise<GetProgressRsp | undefined> {
  let rsp
  try {
    rsp = await fetch(Endpoint.GetProgress, {
      headers: {Accept: 'application/json'},
    })
  } catch (err) {
    const msg = `HTTP error: ${err instanceof Error ? err.message : err}`
    console.error(msg)
    return
  }

  if (!rsp.ok) {
    const text = await rsp.text().catch(() => '')
    const err = `HTTP status ${rsp.status}: ${rsp.statusText}; ${text}`
    console.error(err)
    return
  }

  return (await rsp.json()) as GetProgressRsp
}

export async function fetchGetHistory(): Promise<GetHistoryRsp | undefined> {
  let rsp
  try {
    rsp = await fetch(Endpoint.GetHistory, {
      headers: {Accept: 'application/json'},
    })
  } catch (err) {
    const msg = `HTTP error: ${err instanceof Error ? err.message : err}`
    console.error(msg)
    return
  }

  if (!rsp.ok) {
    const text = await rsp.text().catch(() => '')
    const err = `HTTP status ${rsp.status}: ${rsp.statusText}; ${text}`
    console.error(err)
    return
  }

  return (await rsp.json()) as GetHistoryRsp
}

export async function fetchGetLeaderboard(): Promise<
  GetLeaderboardRsp | undefined
> {
  let rsp
  try {
    rsp = await fetch(Endpoint.GetLeaderboard, {
      headers: {Accept: 'application/json'},
    })
  } catch (err) {
    const msg = `HTTP error: ${err instanceof Error ? err.message : err}`
    console.error(msg)
    return
  }

  if (!rsp.ok) {
    const text = await rsp.text().catch(() => '')
    const err = `HTTP status ${rsp.status}: ${rsp.statusText}; ${text}`
    console.error(err)
    return
  }

  return (await rsp.json()) as GetLeaderboardRsp
}

export async function fetchSubmitWord(
  word: string,
): Promise<SubmitWordRsp | undefined> {
  const req: SubmitWordReq = {word}
  let rsp
  try {
    rsp = await fetch(Endpoint.SubmitWord, {
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      method: 'POST',
      body: JSON.stringify(req),
    })
  } catch (err) {
    const msg = `HTTP error: ${err instanceof Error ? err.message : err}`
    console.error(msg)
    return
  }

  if (!rsp.ok) {
    const text = await rsp.text().catch(() => '')
    const err = `HTTP status ${rsp.status}: ${rsp.statusText}; ${text}`
    console.error(err)
    return
  }

  return (await rsp.json()) as SubmitWordRsp
}
