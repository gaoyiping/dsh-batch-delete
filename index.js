/**
 * Host half of dsh-batch-delete.
 *
 * DSH has no public session-delete API: the workspace registry only archives,
 * unarchives, pins, and detaches sessions. This route therefore deletes at the
 * storage layer, with the same narrow rules as the single-session plugin:
 *
 *   - only sessions already listed as archived may be deleted;
 *   - a session with an open turn is skipped;
 *   - only the session's own directory and projection cache are removed;
 *   - the registry is updated and `api-session/removed` is broadcast so the
 *     sidebar drops the row without a restart.
 *
 * The route is intentionally batch-oriented: a failure on one session is
 * reported per item and never aborts the remaining deletions.
 */
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export const name = 'dsh-batch-delete'
export const inject = ['webServer', 'workspaceRegistry']

const ROUTE_PATH = '/dsh-batch-delete/batch'
const SESSION_ID = /^(?:session-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_BODY_BYTES = 64 * 1024
const MAX_SESSIONS = 500

/**
 * The projection cache can be written once more when a session leaves memory.
 * Sweep the cache a few times after deletion so a late checkpoint cannot leave
 * an inert shell behind. Tests shorten these delays with the environment.
 */
const DEFAULT_SWEEP_DELAYS = [2000, 5000, 10000, 20000, 40000, 60000]
const sweeps = new Set()

function dshHome() {
  const fromEnvironment = process.env.DSH_HOME
  if (typeof fromEnvironment === 'string' && fromEnvironment.trim() !== '') {
    return fromEnvironment
  }
  return path.join(os.homedir(), '.dsh')
}

function workspaceFile(home) {
  return path.join(home, 'storages', 'workspace.json')
}

function sessionCacheFile(home, sessionId) {
  return path.join(home, 'storages', 'session_projcache', 'sessions', `${sessionId}.json`)
}

function sweepDelays() {
  const raw = process.env.DSH_BATCH_DELETE_SWEEP_DELAYS
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = raw
      .split(',')
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isFinite(value) && value >= 0)
    if (parsed.length > 0) return parsed
  }
  return DEFAULT_SWEEP_DELAYS
}

function scheduleCacheSweeps(home, sessionIds) {
  if (sessionIds.length === 0) return
  for (const delay of sweepDelays()) {
    const timer = setTimeout(() => {
      sweeps.delete(timer)
      for (const sessionId of sessionIds) {
        void fsp.rm(sessionCacheFile(home, sessionId), { force: true }).catch(() => {})
      }
    }, delay)
    if (typeof timer.unref === 'function') timer.unref()
    sweeps.add(timer)
  }
}

function reply(res, status, payload) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(payload))
}

/** The page talks to us same-origin; anything else must not reach a destructive route. */
function trustedRequest(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = req.headers.origin
  const host = req.headers.host
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return false
    } catch (error) {
      return false
    }
  }
  return true
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('request body is too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/** Archived session ids, read from the workspace storage DSH itself keeps. */
async function archivedSessionIds(home) {
  try {
    const parsed = JSON.parse(await fsp.readFile(workspaceFile(home), 'utf8'))
    const listed = parsed && parsed.global && parsed.global.archivedSessionIds
    return Array.isArray(listed)
      ? listed
        .filter((id) => typeof id === 'string')
        .map((id) => id.trim().toLowerCase())
      : []
  } catch (error) {
    return []
  }
}

async function sessionDirectories(home, sessionId) {
  const root = path.join(home, 'sessions')
  const found = []
  let groups = []
  try {
    groups = await fsp.readdir(root, { withFileTypes: true })
  } catch (error) {
    return found
  }
  for (const group of groups) {
    if (!group.isDirectory()) continue
    const candidate = path.join(root, group.name, sessionId)
    try {
      const stats = await fsp.stat(candidate)
      if (stats.isDirectory()) found.push(candidate)
    } catch (error) {
      // Not under this group.
    }
  }
  return found
}

async function hasOpenTurn(home, sessionId) {
  let projection
  try {
    projection = JSON.parse(await fsp.readFile(sessionCacheFile(home, sessionId), 'utf8'))
  } catch (error) {
    return false
  }
  const boundary = projection && projection.turnBoundary && projection.turnBoundary.val
  if (boundary && typeof boundary === 'object') {
    const open = boundary.openTurnStartSeq
    if (open !== null && open !== undefined) return true
  }
  const approval = projection && projection.approvalState && projection.approvalState.val
  return Boolean(approval && approval.turnOpen === true)
}

function messageOf(error) {
  return String((error && error.message) || error)
}

/**
 * Take a deleted session out of the live registry so the sidebar drops its row.
 * Best effort: the files are already gone, and a failure here only costs a
 * restart.
 */
async function forgetSession(ctx, sessionId) {
  const registry = ctx && ctx.workspaceRegistry
  const result = { detached: false, unarchived: false }
  if (!registry) return result
  try {
    const owners = registry.list().filter((workspace) => workspace.sessionIds.includes(sessionId))
    for (const owner of owners) {
      await owner.detachSession(sessionId)
      result.detached = true
    }
  } catch (error) {
    // The next start derives membership from what is on disk anyway.
  }
  try {
    await registry.unarchiveSession(sessionId)
    result.unarchived = true
  } catch (error) {
    // A stale archived id is harmless once the row is gone.
  }
  return result
}

/**
 * Tell connected pages the session no longer exists. `api-session/removed` is on
 * the Host's forwarded-event allowlist, so this reaches the browser's session
 * list, which drops the row (detaching alone would only move it to "ungrouped").
 */
function announceRemoval(ctx, sessionId) {
  try {
    if (ctx && typeof ctx.emit === 'function') ctx.emit('api-session/removed', sessionId)
    return true
  } catch (error) {
    return false
  }
}

function normalizeRequest(payload) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.sessionIds)) {
    return { error: '请求体需要包含 sessionIds 数组' }
  }
  if (payload.sessionIds.length === 0) return { error: '至少选择一个会话' }
  if (payload.sessionIds.length > MAX_SESSIONS) {
    return { error: `一次最多删除 ${MAX_SESSIONS} 个会话` }
  }
  const ids = []
  const seen = new Set()
  for (const raw of payload.sessionIds) {
    if (typeof raw !== 'string') return { error: '会话 ID 必须是字符串' }
    const id = raw.trim().toLowerCase()
    if (!SESSION_ID.test(id)) return { error: `会话 ID 不合法：${raw}` }
    if (seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  if (ids.length === 0) return { error: '至少选择一个会话' }
  return { ids }
}

async function deleteOne(ctx, home, sessionId) {
  // The archive gate is checked first so a stale client cannot delete a live
  // session, and so an unarchived id with no files is never announced removed.
  // Read it per session: a concurrent unarchive in another window must win.
  const archivedIds = await archivedSessionIds(home)
  if (!archivedIds.includes(sessionId)) {
    return {
      ok: false,
      sessionId,
      code: 'not-archived',
      message: '只有已归档的对话才能删除，请先归档',
    }
  }

  const directories = await sessionDirectories(home, sessionId)
  if (directories.length === 0) {
    // Already gone (for example a retry): clear the stale row and report
    // success so the batch can finish instead of failing forever.
    const forgotten = await forgetSession(ctx, sessionId)
    const announced = announceRemoval(ctx, sessionId)
    scheduleCacheSweeps(home, [sessionId])
    return {
      ok: true,
      sessionId,
      removed: 0,
      alreadyGone: true,
      ...forgotten,
      announced,
    }
  }

  if (await hasOpenTurn(home, sessionId)) {
    return {
      ok: false,
      sessionId,
      code: 'running',
      message: '这个对话还有未结束的回合，等它结束后再删',
    }
  }

  try {
    for (const directory of directories) {
      await fsp.rm(directory, { recursive: true, force: true })
    }
    await fsp.rm(sessionCacheFile(home, sessionId), { force: true })
  } catch (error) {
    return {
      ok: false,
      sessionId,
      code: 'io',
      message: `删除文件失败：${messageOf(error)}`,
    }
  }

  const forgotten = await forgetSession(ctx, sessionId)
  const announced = announceRemoval(ctx, sessionId)
  scheduleCacheSweeps(home, [sessionId])
  return {
    ok: true,
    sessionId,
    removed: directories.length,
    alreadyGone: false,
    ...forgotten,
    announced,
  }
}

async function batchDelete(ctx, req, res) {
  if (req.method !== 'POST') {
    reply(res, 405, { ok: false, code: 'method', message: '只接受 POST 请求' })
    return
  }
  if (!trustedRequest(req)) {
    reply(res, 403, { ok: false, code: 'origin', message: '请求来源不受信任' })
    return
  }

  let payload
  try {
    const text = await readBody(req)
    payload = JSON.parse(text === '' ? '{}' : text)
  } catch (error) {
    reply(res, 400, { ok: false, code: 'body', message: `请求体不是合法 JSON：${messageOf(error)}` })
    return
  }

  const normalized = normalizeRequest(payload)
  if (normalized.error) {
    reply(res, 400, { ok: false, code: 'request', message: normalized.error })
    return
  }

  const home = dshHome()
  const results = []
  for (const sessionId of normalized.ids) {
    results.push(await deleteOne(ctx, home, sessionId))
  }

  const deleted = results.filter((result) => result.ok).length
  const failed = results.length - deleted
  reply(res, 200, {
    ok: true,
    requested: results.length,
    deleted,
    failed,
    results,
  })
}

export function apply(ctx) {
  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: ROUTE_PATH,
      handler: (req, res) => batchDelete(ctx, req, res),
    }),
    'dsh-batch-delete: batch route',
  )
  ctx.effect(
    () => () => {
      for (const timer of sweeps) clearTimeout(timer)
      sweeps.clear()
    },
    'dsh-batch-delete: pending cache sweeps',
  )
}
