/**
 * Host half of dsh-batch-delete.
 *
 * A background cleaner with no manual UI. On a timer (default every 15
 * minutes, configurable on the plugin page) it permanently deletes archived
 * sessions through the registry's native `deleteSession`, then sweeps
 * orphaned projection-cache files. The first pass runs one interval after
 * startup, never immediately, so DSH's own startup work is undisturbed.
 *
 * The native deletion stops running work, holds each member's write lock,
 * removes the session together with its subagent and side-conversation
 * descendants, clears every registry reference, and announces
 * `workspace/session-deleted`. A session still held live by the running app
 * cannot be reserved; that pass skips it and the next pass retries. The
 * search and query indexes clean themselves through the deletion's
 * `session-persistence/flush`; the only residue DSH leaves is the projection
 * cache, which this plugin sweeps for sessions that no longer exist.
 *
 * A cold deletion produces no `session/disposed`, so the Host emits no
 * `api-session/removed` of its own; after each pass this plugin announces the
 * gone members so connected pages drop the rows instead of keeping a ghost
 * under "ungrouped".
 */
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import Schema from '@deepseek-ai/schemastery'

export const name = 'dsh-batch-delete'
export const inject = ['workspaceRegistry', 'sessions']

export const Config = Schema.object({
  autoClean: Schema.boolean()
    .default(true)
    .description('定时清理已归档会话。关闭后不再自动删除。')
    .volatile(),
  intervalMinutes: Schema.number()
    .min(1)
    .max(1440)
    .step(1)
    .default(15)
    .description('清理间隔（分钟）。修改后于下一周期生效。')
    .volatile(),
})

/** Infix of a session directory renamed by a native deletion awaiting removal. */
const DELETION_RESIDUE_INFIX = '~deleting-'
const DEFAULT_INTERVAL_MINUTES = 15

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

function sessionCacheDir(home) {
  return path.join(home, 'storages', 'session_projcache', 'sessions')
}

function messageOf(error) {
  return String((error && error.message) || error)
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

/** Ids of sessions that still exist: stored directories plus live store entries. */
async function existingSessionIds(ctx, home) {
  const ids = new Set()
  const root = path.join(home, 'sessions')
  try {
    for (const group of await fsp.readdir(root, { withFileTypes: true })) {
      if (!group.isDirectory()) continue
      const groupDir = path.join(root, group.name)
      for (const entry of await fsp.readdir(groupDir, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.name.includes(DELETION_RESIDUE_INFIX)) {
          ids.add(entry.name.toLowerCase())
        }
      }
    }
  } catch (error) {
    // No sessions root yet.
  }
  try {
    for (const session of ctx.sessions.list()) ids.add(String(session.id).toLowerCase())
  } catch (error) {
    // Store unavailable; stored directories still anchor the sweep.
  }
  return ids
}

/** Remove projection-cache files whose session no longer exists. */
async function sweepOrphanCaches(ctx, home) {
  const existing = await existingSessionIds(ctx, home)
  const dir = sessionCacheDir(home)
  let entries
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true })
  } catch (error) {
    return 0
  }
  let removed = 0
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue
    const id = entry.name.slice(0, -'.json'.length).toLowerCase()
    if (existing.has(id)) continue
    try {
      await fsp.rm(path.join(dir, entry.name), { force: true })
      removed++
    } catch (error) {
      // Leave it for the next pass.
    }
  }
  return removed
}

/**
 * One cleanup pass: delete cold archived sessions natively, skip ones still
 * held live, then sweep orphaned projection caches. Exported for tests.
 */
export async function cleanArchived(ctx, home) {
  const archived = await archivedSessionIds(home)
  const registry = ctx.workspaceRegistry
  let deleted = 0
  let skipped = 0
  let failed = 0
  const removed = []
  for (const sessionId of archived) {
    try {
      const ids = await registry.deleteSession(sessionId)
      deleted++
      removed.push(...ids)
    } catch (error) {
      const name = error && error.name
      if (name === 'WorkspaceUnknownSessionError') {
        // Already gone: clear the stale archive entry so the row drops.
        try {
          await registry.unarchiveSession(sessionId)
        } catch (cleanupError) {
          // A stale archived id is harmless once the row is gone.
        }
        deleted++
        removed.push(sessionId)
      } else if (name === 'SessionAlreadyOwnedError' || name === 'WorkspaceSessionReleaseTimeoutError') {
        // Still held live; retry on the next pass.
        skipped++
      } else {
        failed++
        ctx.logger?.warn?.(`dsh-batch-delete: cleanup failed for ${sessionId}: ${messageOf(error)}`)
      }
    }
  }
  for (const id of removed) {
    try {
      ctx.emit('api-session/removed', id)
    } catch (error) {
      // Best effort; the next list refresh reconciles.
    }
  }
  const orphans = await sweepOrphanCaches(ctx, home)
  return { archived: archived.length, deleted, skipped, failed, orphans }
}

export function apply(ctx, config = {}) {
  // Volatile config fields arrive as live refs ({ get }); plain values (tests)
  // are read directly. Reading per cycle lets edits apply without a restart.
  const live = (field, fallback) => {
    const value = config[field]
    const resolved = value && typeof value.get === 'function' ? value.get() : value
    return resolved === undefined ? fallback : resolved
  }
  const intervalMs = () => {
    const n = Number(live('intervalMinutes', DEFAULT_INTERVAL_MINUTES))
    return (Number.isFinite(n) && n > 0 ? n : DEFAULT_INTERVAL_MINUTES) * 60 * 1000
  }

  let running = false
  let stopped = false
  let timer
  const tick = async () => {
    if (stopped || live('autoClean', true) === false) return
    if (running) return
    running = true
    try {
      const result = await cleanArchived(ctx, dshHome())
      if (result.deleted || result.skipped || result.failed || result.orphans) {
        ctx.logger?.info?.(`dsh-batch-delete: cleanup ${JSON.stringify(result)}`)
      }
    } catch (error) {
      ctx.logger?.warn?.(`dsh-batch-delete: cleanup pass failed: ${messageOf(error)}`)
    } finally {
      running = false
    }
  }
  const schedule = () => {
    if (stopped) return
    timer = setTimeout(() => { void tick().finally(schedule) }, intervalMs())
    if (typeof timer.unref === 'function') timer.unref()
  }

  ctx.effect(() => {
    schedule()
    return () => { stopped = true; clearTimeout(timer) }
  }, 'dsh-batch-delete: periodic archive cleanup')
}
