/**
 * Host half of dsh-batch-delete.
 *
 * Deletion goes through the registry's native permanent deletion
 * (`workspaceRegistry.deleteSession`): it stops the deletion set's running
 * work, takes each member's write lock, removes the stored history of the
 * session together with its subagent and side-conversation descendants,
 * clears every registry reference, and announces `workspace/session-deleted`
 * so other owners drop their data about the gone members. The Host's session
 * controller turns released live sessions into `api-session/removed`, so the
 * sidebar drops the rows without a restart. While the reservation is held,
 * late writes cannot resurrect the deleted files.
 *
 * This route keeps the plugin's own policy on top of the native contract:
 *
 *   - only sessions already listed as archived may be deleted;
 *   - a session whose projection cache still shows an open turn is skipped;
 *   - a session still live in the store is reported as open, not deleted;
 *   - a failure on one session is reported per item and never aborts the
 *     remaining deletions.
 */
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export const name = 'dsh-batch-delete'
export const inject = ['webServer', 'workspaceRegistry', 'sessions']

const ROUTE_PATH = '/dsh-batch-delete/batch'
const SESSION_ID = /^(?:session-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_BODY_BYTES = 64 * 1024
const MAX_SESSIONS = 500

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

/**
 * Policy gate, not a safety lock: the native deletion below stops running
 * work itself. Skipping open turns here preserves the plugin's promise that
 * a running conversation is never deleted out from under the user.
 */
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
 * Map a native deletion refusal to the per-item codes the dialog understands.
 * The registry routes these failures by error class name; matching the name
 * keeps this plugin free of a dependency on the registry package.
 */
function deletionFailure(error) {
  const name = error && error.name
  if (name === 'WorkspaceSessionDeleteOriginError') {
    return { code: 'origin', message: '子代理会话只能随创建它的会话一起删除' }
  }
  if (name === 'WorkspaceSessionDeleteUnsupportedError') {
    return { code: 'unsupported', message: '当前会话存储后端不支持删除' }
  }
  if (name === 'WorkspaceSessionReleaseTimeoutError') {
    return { code: 'running', message: '这个会话的工作没能及时停止，请稍后重试' }
  }
  if (name === 'SessionAlreadyOwnedError') {
    return { code: 'owned', message: '另一个进程正在使用这个会话，请稍后重试' }
  }
  if (name === 'WorkspaceSessionDeleteFailedError') {
    return { code: 'io', message: `删除失败：${messageOf(error)}` }
  }
  return { code: 'unknown', message: messageOf(error) }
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
  // session, and so an unarchived id is never handed to the registry.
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

  if (await hasOpenTurn(home, sessionId)) {
    return {
      ok: false,
      sessionId,
      code: 'running',
      message: '这个对话还有未结束的回合，等它结束后再删',
    }
  }

  // A session still live in the store is retained by an open page (or another
  // holder); the native reservation would refuse it as owned. Name the
  // actionable reason instead of the misleading cross-process one.
  if (ctx.sessions.get(sessionId) !== undefined) {
    return {
      ok: false,
      sessionId,
      code: 'open',
      message: '这个会话还在页面里开着，请先切换到别的对话（或关闭那个窗口）再删除',
    }
  }

  const registry = ctx.workspaceRegistry
  try {
    const deleted = await registry.deleteSession(sessionId)
    return {
      ok: true,
      sessionId,
      removed: deleted.length,
      deletedSessionIds: deleted,
      alreadyGone: false,
    }
  } catch (error) {
    if (error && error.name === 'WorkspaceUnknownSessionError') {
      // Already gone (for example a retry): clear the stale archive entry so
      // the row drops, and report success so the batch can finish instead of
      // failing forever.
      try {
        await registry.unarchiveSession(sessionId)
      } catch (cleanupError) {
        // A stale archived id is harmless once the row is gone.
      }
      return {
        ok: true,
        sessionId,
        removed: 0,
        alreadyGone: true,
      }
    }
    return { ok: false, sessionId, ...deletionFailure(error) }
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
}
