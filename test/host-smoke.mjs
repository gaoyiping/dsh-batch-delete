import assert from 'node:assert'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

const A = 'session-11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = 'session-33333333-3333-4333-8333-333333333333'
const D = 'session-44444444-4444-4444-8444-444444444444'
const E = 'session-55555555-5555-4555-8555-555555555555'
const F = 'session-66666666-6666-4666-8666-666666666666'
const G = 'session-77777777-7777-4777-8777-777777777777'
const H = 'session-88888888-8888-4888-8888-888888888888'
const I = 'session-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const A_CHILD = 'session-99999999-9999-4999-8999-999999999999'

const previousHome = process.env.DSH_HOME
const home = await mkdtemp(path.join(os.tmpdir(), 'dsh-batch-delete-'))
const disposers = []

const cacheFile = (id) => path.join(home, 'storages', 'session_projcache', 'sessions', `${id}.json`)

async function writeCache(id, projection) {
  await mkdir(path.dirname(cacheFile(id)), { recursive: true })
  await writeFile(cacheFile(id), JSON.stringify(projection))
}

/** The registry routes deletion failures by error class name. */
function namedError(name, message) {
  const error = new Error(message)
  error.name = name
  return error
}

function request(port, method, pathname, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : (typeof body === 'string' ? body : JSON.stringify(body))
    const requestHeaders = { ...headers }
    if (payload !== '') {
      requestHeaders['content-type'] = 'application/json'
      requestHeaders['content-length'] = Buffer.byteLength(payload)
    }
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: pathname,
      method,
      headers: requestHeaders,
    }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        let json = null
        try {
          json = JSON.parse(text)
        } catch (error) {
          json = null
        }
        resolve({ status: res.statusCode, json, text })
      })
    })
    req.on('error', reject)
    if (payload !== '') req.write(payload)
    req.end()
  })
}

try {
  process.env.DSH_HOME = home

  await writeCache(A, {})
  await writeCache(B, {})
  await writeCache(C, { turnBoundary: { val: { openTurnStartSeq: 1 } } })
  await writeCache(D, {})
  await writeCache(I, {})
  await mkdir(path.join(home, 'storages'), { recursive: true })
  await writeFile(path.join(home, 'storages', 'workspace.json'), JSON.stringify({
    global: { archivedSessionIds: [A, B, C, E, F, G, H, I] },
    workspaces: [],
  }))

  const deletedCalls = []
  const unarchived = []
  const emitted = []
  // Native deletion outcomes per id: an array is the deleted set (root first),
  // an Error is a refusal, and a missing entry is an unknown session. A
  // successful outcome is consumed so a retry reports "already gone".
  const outcomes = new Map([
    [A, [A, A_CHILD]],
    [B, [B]],
    [F, namedError('WorkspaceSessionDeleteOriginError', 'a subagent session is deleted only with its creator')],
    [G, namedError('WorkspaceSessionReleaseTimeoutError', 'releasing live holders did not finish in time')],
    [H, namedError('SessionAlreadyOwnedError', 'already owned by an active write handle')],
  ])
  const registry = {
    list: () => [],
    async deleteSession(sessionId) {
      deletedCalls.push(sessionId)
      const outcome = outcomes.get(sessionId)
      if (outcome === undefined) {
        throw namedError('WorkspaceUnknownSessionError', `live sessions and session persistence hold no such session: ${sessionId}`)
      }
      if (outcome instanceof Error) throw outcome
      outcomes.delete(sessionId)
      return outcome
    },
    async unarchiveSession(sessionId) {
      unarchived.push(sessionId)
    },
  }

  const handlers = new Map()
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    webServer: {
      register(route) {
        handlers.set(route.path, route.handler)
        return () => {}
      },
    },
    workspaceRegistry: registry,
    // I is still live in the store (retained by an open page).
    sessions: {
      get: (id) => (id === I ? { id } : undefined),
    },
    emit(event, sessionId) {
      emitted.push([event, sessionId])
    },
  }
  apply(ctx)
  const handler = handlers.get('/dsh-batch-delete/batch')
  assert.strictEqual(typeof handler, 'function', 'batch route is registered')

  const server = http.createServer((req, res) => handler(req, res))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port

  try {
    const first = await request(port, 'POST', '/dsh-batch-delete/batch', { sessionIds: [A, B, C, D, E, F, G, H, I] })
    assert.strictEqual(first.status, 200)
    assert.strictEqual(first.json.ok, true)
    assert.strictEqual(first.json.requested, 9)
    assert.strictEqual(first.json.deleted, 3)
    assert.strictEqual(first.json.failed, 6)

    const byId = new Map(first.json.results.map((item) => [item.sessionId, item]))
    assert.strictEqual(byId.get(A).ok, true)
    assert.strictEqual(byId.get(A).removed, 2, 'descendants count toward the deleted set')
    assert.deepStrictEqual(byId.get(A).deletedSessionIds, [A, A_CHILD])
    assert.strictEqual(byId.get(B).ok, true, 'old-format id accepted')
    assert.strictEqual(byId.get(B).removed, 1)
    assert.strictEqual(byId.get(C).ok, false)
    assert.strictEqual(byId.get(C).code, 'running', 'open turn skipped by policy')
    assert.strictEqual(byId.get(D).ok, false)
    assert.strictEqual(byId.get(D).code, 'not-archived')
    assert.strictEqual(byId.get(E).ok, true)
    assert.strictEqual(byId.get(E).alreadyGone, true)
    assert.strictEqual(byId.get(E).removed, 0)
    assert.strictEqual(byId.get(F).ok, false)
    assert.strictEqual(byId.get(F).code, 'origin')
    assert.strictEqual(byId.get(G).ok, false)
    assert.strictEqual(byId.get(G).code, 'running', 'release timeout maps to running')
    assert.strictEqual(byId.get(H).ok, false)
    assert.strictEqual(byId.get(H).code, 'owned')
    assert.strictEqual(byId.get(I).ok, false)
    assert.strictEqual(byId.get(I).code, 'open', 'live session reported as open, not owned')

    // The archive gate and the open-turn gate run before the native call.
    assert.deepStrictEqual(deletedCalls, [A, B, E, F, G, H])
    // Only the stale archive entry of an already-gone session is cleared.
    assert.deepStrictEqual(unarchived, [E])
    // The native contract owns removal announcements; the plugin emits nothing.
    assert.deepStrictEqual(emitted, [])

    const method = await request(port, 'GET', '/dsh-batch-delete/batch')
    assert.strictEqual(method.status, 405)
    const crossSite = await request(port, 'POST', '/dsh-batch-delete/batch', { sessionIds: [A] }, {
      'sec-fetch-site': 'cross-site',
    })
    assert.strictEqual(crossSite.status, 403)
    const badJson = await request(port, 'POST', '/dsh-batch-delete/batch', '{"sessionIds": [}', {
      'content-type': 'application/json',
    })
    assert.strictEqual(badJson.status, 400)
    const empty = await request(port, 'POST', '/dsh-batch-delete/batch', { sessionIds: [] })
    assert.strictEqual(empty.status, 400)
    const badId = await request(port, 'POST', '/dsh-batch-delete/batch', { sessionIds: ['../escape'] })
    assert.strictEqual(badId.status, 400)
    const tooMany = await request(port, 'POST', '/dsh-batch-delete/batch', {
      sessionIds: Array.from({ length: 501 }, () => A),
    })
    assert.strictEqual(tooMany.status, 400)
    const notArray = await request(port, 'POST', '/dsh-batch-delete/batch', { sessionIds: 'nope' })
    assert.strictEqual(notArray.status, 400)

    // A retry of an already deleted archived id is an idempotent success.
    const retry = await request(port, 'POST', '/dsh-batch-delete/batch', { sessionIds: [A] })
    assert.strictEqual(retry.status, 200)
    assert.strictEqual(retry.json.results[0].ok, true)
    assert.strictEqual(retry.json.results[0].alreadyGone, true)

    console.log('host-smoke: all assertions passed')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
} finally {
  for (const dispose of disposers) dispose()
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  await rm(home, { recursive: true, force: true })
}
