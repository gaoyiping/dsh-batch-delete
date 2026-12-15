import assert from 'node:assert'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

const A = 'session-11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = 'session-33333333-3333-4333-8333-333333333333'
const D = 'session-44444444-4444-4444-8444-444444444444'
const E = 'session-55555555-5555-4555-8555-555555555555'

const previousHome = process.env.DSH_HOME
const previousSweep = process.env.DSH_BATCH_DELETE_SWEEP_DELAYS
const home = await mkdtemp(path.join(os.tmpdir(), 'dsh-batch-delete-'))
const disposers = []

const sessionDir = (id, group = 'group-a') => path.join(home, 'sessions', group, id)
const cacheFile = (id) => path.join(home, 'storages', 'session_projcache', 'sessions', `${id}.json`)

async function exists(target) {
  try {
    await stat(target)
    return true
  } catch (error) {
    return false
  }
}

async function makeSession(id, group = 'group-a') {
  const directory = sessionDir(id, group)
  await mkdir(directory, { recursive: true })
  await writeFile(path.join(directory, 'session.v4.jsonl.zstd'), 'fixture')
}

async function writeCache(id, projection) {
  await mkdir(path.dirname(cacheFile(id)), { recursive: true })
  await writeFile(cacheFile(id), JSON.stringify(projection))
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
  process.env.DSH_BATCH_DELETE_SWEEP_DELAYS = '100,300'

  await makeSession(A)
  await makeSession(B, 'group-b')
  await makeSession(C)
  await makeSession(D)
  await writeCache(A, {})
  await writeCache(B, {})
  await writeCache(C, { turnBoundary: { val: { openTurnStartSeq: 1 } } })
  await writeCache(D, {})
  await mkdir(path.join(home, 'storages'), { recursive: true })
  await writeFile(path.join(home, 'storages', 'workspace.json'), JSON.stringify({
    global: { archivedSessionIds: [A, B, C, E] },
    workspaces: [],
  }))

  const detached = []
  const unarchived = []
  const emitted = []
  const workspace = {
    id: 'workspace-a',
    sessionIds: [A, B, C, D, E],
    async detachSession(sessionId) {
      detached.push(sessionId)
      this.sessionIds = this.sessionIds.filter((id) => id !== sessionId)
    },
  }
  const registry = {
    list: () => [workspace],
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
    const first = await request(port, 'POST', '/dsh-batch-delete/batch', { sessionIds: [A, B, C, D, E] })
    assert.strictEqual(first.status, 200)
    assert.strictEqual(first.json.ok, true)
    assert.strictEqual(first.json.requested, 5)
    assert.strictEqual(first.json.deleted, 3)
    assert.strictEqual(first.json.failed, 2)

    const byId = new Map(first.json.results.map((item) => [item.sessionId, item]))
    assert.strictEqual(byId.get(A).ok, true)
    assert.strictEqual(byId.get(B).ok, true)
    assert.strictEqual(byId.get(C).ok, false)
    assert.strictEqual(byId.get(C).code, 'running')
    assert.strictEqual(byId.get(D).ok, false)
    assert.strictEqual(byId.get(D).code, 'not-archived')
    assert.strictEqual(byId.get(E).ok, true)
    assert.strictEqual(byId.get(E).alreadyGone, true)
    assert.strictEqual(byId.get(E).removed, 0)

    assert.strictEqual(await exists(sessionDir(A)), false, 'new-format session removed')
    assert.strictEqual(await exists(sessionDir(B, 'group-b')), false, 'old-format session removed')
    assert.strictEqual(await exists(sessionDir(C)), true, 'running session kept')
    assert.strictEqual(await exists(sessionDir(D)), true, 'unarchived session kept')
    assert.strictEqual(await exists(cacheFile(A)), false, 'cache removed')
    assert.strictEqual(await exists(cacheFile(B)), false, 'cache removed for old id')
    assert.strictEqual(await exists(cacheFile(C)), true, 'running cache kept')
    assert.strictEqual(await exists(cacheFile(D)), true, 'unarchived cache kept')

    assert.deepStrictEqual(new Set(detached), new Set([A, B, E]))
    assert.deepStrictEqual(new Set(unarchived), new Set([A, B, E]))
    assert.deepStrictEqual(new Set(emitted.map((item) => item[1])), new Set([A, B, E]))
    assert.ok(emitted.every((item) => item[0] === 'api-session/removed'))

    // Simulate a late projection-cache checkpoint after deletion. The scheduled
    // sweep must remove it.
    await writeCache(A, { identity: { id: A }, rows: [] })
    await new Promise((resolve) => setTimeout(resolve, 160))
    assert.strictEqual(await exists(cacheFile(A)), false, 'late cache checkpoint swept')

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
  if (previousSweep === undefined) delete process.env.DSH_BATCH_DELETE_SWEEP_DELAYS
  else process.env.DSH_BATCH_DELETE_SWEEP_DELAYS = previousSweep
  await rm(home, { recursive: true, force: true })
}
