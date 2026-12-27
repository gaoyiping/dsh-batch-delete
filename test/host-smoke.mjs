import assert from 'node:assert'
import { mkdtemp, mkdir, rm, writeFile, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { apply, cleanArchived } from '../index.js'

const A = 'session-11111111-1111-4111-8111-111111111111' // cold archived, exists
const B = 'session-22222222-2222-4222-8222-222222222222' // live archived, exists
const E = 'session-55555555-5555-4555-8555-555555555555' // archived, already gone
const O = 'session-99999999-9999-4999-8999-999999999999' // orphan cache, not archived

const previousHome = process.env.DSH_HOME
const home = await mkdtemp(path.join(os.tmpdir(), 'dsh-batch-delete-'))
const disposers = []

const sessionDir = (id) => path.join(home, 'sessions', 'group-a', id)
const cacheFile = (id) => path.join(home, 'storages', 'session_projcache', 'sessions', `${id}.json`)

async function exists(target) {
  try { await stat(target); return true } catch (error) { return false }
}
async function makeSession(id) {
  await mkdir(sessionDir(id), { recursive: true })
  await writeFile(path.join(sessionDir(id), 'session.v4.jsonl.zstd'), 'fixture')
}
async function writeCache(id) {
  await mkdir(path.dirname(cacheFile(id)), { recursive: true })
  await writeFile(cacheFile(id), '{}')
}
async function setArchived(ids) {
  await mkdir(path.join(home, 'storages'), { recursive: true })
  await writeFile(path.join(home, 'storages', 'workspace.json'), JSON.stringify({
    global: { archivedSessionIds: ids },
  }))
}
function namedError(name, message) {
  const error = new Error(message)
  error.name = name
  return error
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Mock registry: `live` ids are owned, `gone` ids are unknown, the rest delete. */
function makeRegistry({ live = [], gone = [] } = {}) {
  const calls = []
  const unarchived = []
  return {
    calls,
    unarchived,
    registry: {
      async deleteSession(id) {
        calls.push(id)
        if (gone.includes(id)) throw namedError('WorkspaceUnknownSessionError', 'unknown')
        if (live.includes(id)) throw namedError('SessionAlreadyOwnedError', 'owned')
        await rm(sessionDir(id), { recursive: true, force: true })
        return [id]
      },
      async unarchiveSession(id) { unarchived.push(id) },
    },
  }
}

function makeCtx(registry, sessions = [], emissions = []) {
  return {
    workspaceRegistry: registry,
    sessions: { list: () => sessions },
    logger: { info() {}, warn() {} },
    emit(event, id) { emissions.push([event, id]) },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
  }
}

try {
  process.env.DSH_HOME = home

  // --- one direct cleanup pass ---
  await makeSession(A)
  await makeSession(B)
  await writeCache(A)
  await writeCache(B)
  await writeCache(E)
  await writeCache(O)
  await setArchived([A, B, E])
  const pass = makeRegistry({ live: [B], gone: [E] })
  const emissions = []
  const result = await cleanArchived(makeCtx(pass.registry, [{ id: B }], emissions), home)
  assert.deepStrictEqual(result, { archived: 3, deleted: 2, skipped: 1, failed: 0, orphans: 3 })
  assert.deepStrictEqual(pass.calls, [A, B, E])
  assert.deepStrictEqual(pass.unarchived, [E])
  assert.deepStrictEqual(emissions, [['api-session/removed', A], ['api-session/removed', E]])
  assert.strictEqual(await exists(sessionDir(A)), false, 'cold archived session deleted')
  assert.strictEqual(await exists(sessionDir(B)), true, 'live archived session kept')
  assert.strictEqual(await exists(cacheFile(A)), false, 'orphan cache A swept')
  assert.strictEqual(await exists(cacheFile(B)), true, 'live session cache B kept')
  assert.strictEqual(await exists(cacheFile(E)), false, 'orphan cache E swept')
  assert.strictEqual(await exists(cacheFile(O)), false, 'unrelated orphan cache O swept')

  // --- timer wiring: a short interval fires a pass ---
  await makeSession(A)
  await writeCache(A)
  await setArchived([A])
  const timer = makeRegistry()
  apply(makeCtx(timer.registry), { autoClean: true, intervalMinutes: 0.002 })
  await sleep(220)
  assert.ok(timer.calls.includes(A), 'timer fired a cleanup pass')

  // --- autoClean:false starts no timer ---
  await makeSession(A)
  await writeCache(A)
  await setArchived([A])
  const off = makeRegistry()
  apply(makeCtx(off.registry), { autoClean: false, intervalMinutes: 0.002 })
  await sleep(180)
  assert.deepStrictEqual(off.calls, [], 'disabled cleaner never runs')

  console.log('host-smoke: all assertions passed')
} finally {
  for (const dispose of disposers) dispose()
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  await rm(home, { recursive: true, force: true })
}
