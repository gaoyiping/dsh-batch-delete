import assert from 'node:assert'
import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const read = (name) => readFile(new URL(name, root), 'utf8')

const client = await read('client.js')
const pkg = JSON.parse(await read('package.json'))
const zh = JSON.parse(await read('locale/zh.json'))
const en = JSON.parse(await read('locale/en.json'))
const icon = await read('icon.svg')

assert.strictEqual(client.includes("id: 'dsh-batch-delete'"), true, 'client factory id')
assert.strictEqual(client.includes("require('react')"), true, 'uses the browser React module')
assert.strictEqual(client.includes('useDocumentPortal'), true, 'uses the slot system document portal')
assert.strictEqual(client.includes("require('react-dom')"), false, 'does not import React DOM directly')
assert.strictEqual(client.includes("@deepseek-ai/dsh-client-ui-primitives"), false, 'does not import a Harness Client package')
assert.strictEqual(client.includes('sidebar.footer.action'), true, 'registers the sidebar footer entry')
assert.strictEqual(client.includes('shell.overlay'), true, 'registers the modal overlay')
assert.strictEqual(client.includes("inject: ['slots', 'locale', 'workspaces', 'sessions']"), true, 'declares Client services')
assert.strictEqual(client.includes("const ROUTE_PATH = '/dsh-batch-delete/batch'"), true, 'uses the batch route')
assert.strictEqual(client.includes('ctx.locale.register(NS, { zh, en })'), true, 'registers both dictionaries')
assert.strictEqual(client.includes('dshbd-progress'), true, 'renders progress feedback')
assert.strictEqual(client.includes('AbortController'), true, 'bounds and cancels the delete request')
assert.strictEqual(client.includes('stopWaiting'), true, 'offers a way out while deleting')
assert.strictEqual(client.includes('retryFailed'), true, 'offers retry for failed sessions')
assert.strictEqual(client.includes("case 'origin': return t('reasonOrigin')"), true, 'maps the subagent-origin refusal')
assert.strictEqual(client.includes("case 'unsupported': return t('reasonUnsupported')"), true, 'maps the unsupported-backend refusal')
assert.strictEqual(client.includes("case 'owned': return t('reasonOwned')"), true, 'maps the owned-by-another-process refusal')
assert.strictEqual(client.includes("case 'open': return t('reasonOpen')"), true, 'maps the still-open-session refusal')
assert.strictEqual(client.includes('ctx.sessions.refresh()'), true, 'refreshes the catalog after a successful batch')
assert.strictEqual(client.includes('loadError'), true, 'distinguishes list-load failure from empty')
assert.strictEqual(client.includes('running'), true, 'marks running sessions')
assert.strictEqual(client.includes('aria-modal'), true, 'dialog semantics')
assert.strictEqual(client.includes('aria-describedby'), true, 'dialog description semantics')
assert.strictEqual(client.includes('aria-busy'), true, 'busy state during deletion')
assert.strictEqual(client.includes('data-shortcut-modal'), true, 'joins the host modal shortcut scope')
assert.strictEqual(client.includes('Escape'), true, 'Escape handling')
assert.strictEqual(client.includes('focus-visible'), true, 'keyboard focus styling')
assert.strictEqual(/CheckIcon\(\s*\)/.test(client), false, 'icon components that read props are rendered through createElement')
assert.strictEqual(client.includes("h('span', { className: 'dshbd-check-mark', 'aria-hidden': 'true' }, h(CheckIcon, { size: 12 }))"), true, 'checkbox check mark passes its icon size')
assert.strictEqual(client.includes("setPhase('confirm')"), false, 'has no confirmation phase')
assert.strictEqual(client.includes('renderConfirm'), false, 'has no confirmation view')
assert.strictEqual(client.includes('confirmDelete'), false, 'has no confirmation handler')
assert.strictEqual(client.includes('dshbd-confirm'), false, 'has no confirmation styles')
assert.strictEqual(client.includes('onClick: () => void startDelete()'), true, 'delete button starts deletion directly')
assert.strictEqual(client.includes("a.group.localeCompare(b.group, undefined, { sensitivity: 'base', numeric: true })"), true, 'rows sort by workspace A–Z')
assert.strictEqual(client.includes("if (a.group === '') return 1"), true, 'rows without a workspace sort last')

// Theme-only styling: no raw colour literals in the injected CSS.
const css = client.slice(client.indexOf('const CSS = `'), client.indexOf('    `', client.indexOf('const CSS = `')))
assert.strictEqual(/#[0-9a-fA-F]{3,8}\b/.test(css), false, 'no hex colour literals')
assert.strictEqual(/\brgba?\(/.test(css), false, 'no raw rgb colour literals')
assert.strictEqual(css.includes('var(--dsw-alias-'), true, 'uses theme alias tokens')

assert.strictEqual(pkg.name, 'dsh-batch-delete')
assert.strictEqual(pkg.dsh.client.platform, 'web')
assert.strictEqual(pkg.dsh.client.immediately, true)
assert.strictEqual(typeof pkg.engines.dsh, 'string')
assert.strictEqual(pkg.dsh.bundle.patch, './cordis.patch.yml')
assert.strictEqual(pkg.exports['./client'], './client.js')
assert.strictEqual(pkg.exports['./icon'], './icon.svg')

for (const [locale, dict] of [['zh', zh], ['en', en]]) {
  assert.strictEqual(typeof dict.meta.title, 'string', `${locale} meta.title`)
  assert.strictEqual(typeof dict.meta.description, 'string', `${locale} meta.description`)
  assert.strictEqual(dict.meta.detail, undefined, `${locale} does not declare an absent detail document`)
  for (const key of [
    'action', 'title', 'selectAll', 'deleteSelected',
    'deleting', 'deletingOne', 'done', 'doneOne', 'partial',
    'running', 'runningHint', 'loadingTitle', 'loadError', 'stopWaiting', 'retryFailed',
    'reasonOrigin', 'reasonUnsupported', 'reasonOwned',
    'reasonOpen',
  ]) {
    assert.strictEqual(typeof dict[key], 'string', `${locale} ${key}`)
  }
  for (const key of ['confirmTitle', 'confirmTitleOne', 'confirmDescription', 'confirm', 'confirmOne']) {
    assert.strictEqual(key in dict, false, `${locale} has no ${key}`)
  }
}

assert.strictEqual(icon.includes('<svg'), true, 'icon is an SVG')
assert.strictEqual(icon.includes('viewBox="0 0 36 36"'), true, 'icon uses the plugin icon canvas')
assert.strictEqual(icon.includes('role="img"'), true, 'icon is accessible')

console.log('client-smoke: all assertions passed')
