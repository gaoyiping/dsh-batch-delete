import assert from 'node:assert'
import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const read = (name) => readFile(new URL(name, root), 'utf8')

const pkg = JSON.parse(await read('package.json'))
const zh = JSON.parse(await read('locale/zh.json'))
const en = JSON.parse(await read('locale/en.json'))
const icon = await read('icon.svg')
const index = await read('index.js')
const client = await read('client.js')
const patch = await read('cordis.patch.yml')

assert.strictEqual(pkg.name, 'dsh-batch-delete')
assert.strictEqual(pkg.engines.dsh, '^0.4.0-rc.1')
assert.strictEqual(pkg.dsh.bundle.patch, './cordis.patch.yml')
assert.ok(pkg.dependencies['@deepseek-ai/schemastery'], 'declares schemastery for the Config schema')

// Host: a background cleaner with a Config schema, no manual route or sidebar entry.
assert.strictEqual(index.includes('export const Config'), true, 'exports a Config schema')
assert.strictEqual(index.includes('.volatile()'), true, 'config fields are volatile so the settings form serves them')
assert.strictEqual(index.includes('apply(ctx, config'), true, 'reads config from the apply argument')
assert.strictEqual(index.includes('intervalMinutes'), true, 'configurable interval')
assert.strictEqual(index.includes('setTimeout'), true, 'runs on a self-rescheduling timer')
assert.strictEqual(index.includes('cleanArchived'), true, 'has a cleanup pass')
assert.strictEqual(index.includes('sweepOrphanCaches'), true, 'sweeps orphan caches')
assert.strictEqual(index.includes('api-session/removed'), true, 'announces removals so the sidebar drops rows')
assert.strictEqual(index.includes('sidebar.footer.action'), false, 'no sidebar entry')
assert.strictEqual(index.includes('webServer'), false, 'no manual host route')

// Client: only the plugin-page settings form.
assert.strictEqual(pkg.dsh.client.platform, 'web', 'client half targets web')
assert.strictEqual(pkg.exports['./client'], './client.js', 'exports the client half')
assert.strictEqual(client.includes('plugins.bundle.config'), true, 'registers the plugin-page settings form')
assert.strictEqual(client.includes('configForms'), true, 'derives the form from the Host schema')
assert.strictEqual(client.includes('sidebar.footer.action'), false, 'no manual sidebar button')

assert.strictEqual(patch.includes('intervalMinutes: 15'), true, 'default interval 15 minutes')
assert.strictEqual(patch.includes('autoClean: true'), true, 'auto-clean on by default')

for (const [locale, dict] of [['zh', zh], ['en', en]]) {
  assert.strictEqual(typeof dict.meta.title, 'string', `${locale} meta.title`)
  assert.strictEqual(typeof dict.meta.description, 'string', `${locale} meta.description`)
  for (const key of ['autoClean', 'intervalMinutes', 'save', 'loading']) {
    assert.strictEqual(typeof dict[key], 'string', `${locale} ${key}`)
  }
}

assert.strictEqual(icon.includes('<svg'), true, 'icon is an SVG')
assert.strictEqual(icon.includes('viewBox="0 0 36 36"'), true, 'icon uses the plugin icon canvas')

console.log('manifest-smoke: all assertions passed')
