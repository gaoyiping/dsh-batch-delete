/**
 * Client half of dsh-batch-delete: only the plugin-page settings form.
 *
 * The cleaner itself runs entirely on the Host with no manual UI. This half
 * registers a `plugins.bundle.config` form (keyed by the package name) so the
 * Plugins page shows the `autoClean` toggle and `intervalMinutes` field. The
 * form derives from the Host Config schema through `ctx.configForms`; edits
 * write back through the shared settings mutation contract.
 */
window.__ModuleLoader__.load({
  id: 'dsh-batch-delete',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dshBatchDelete'
    const PACKAGE = 'dsh-batch-delete'

    const zh = {
      summary: '后台定时清理已归档会话，并清扫失效的投影缓存。',
      loading: '正在读取设置…',
      unavailable: '设置暂不可用。',
      autoClean: '启用定时清理',
      autoCleanHint: '关闭后不再自动删除已归档会话。',
      intervalMinutes: '清理间隔（分钟）',
      intervalHint: '1–1440。修改保存后重启插件生效。',
      save: '保存',
      saved: '已保存',
      refused: '保存被拒绝，请重试',
    }
    const en = {
      summary: 'Background cleanup of archived sessions and orphaned projection caches.',
      loading: 'Loading settings…',
      unavailable: 'Settings are unavailable.',
      autoClean: 'Enable scheduled cleanup',
      autoCleanHint: 'When off, archived sessions are no longer auto-deleted.',
      intervalMinutes: 'Cleanup interval (minutes)',
      intervalHint: '1–1440. Restart the plugin after saving for changes to apply.',
      save: 'Save',
      saved: 'Saved',
      refused: 'Save was refused; please retry',
    }

    const CSS = `
      .dshbd-settings { display: flex; flex-direction: column; gap: 14px; padding: 4px 0; }
      .dshbd-settings-field { display: flex; flex-direction: column; gap: 4px; }
      .dshbd-settings-row { display: flex; align-items: center; gap: 8px; color: var(--dsw-alias-label-primary); font-size: 14px; }
      .dshbd-settings-hint { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .dshbd-settings input[type="number"] {
        width: 120px; height: 32px; padding: 0 8px;
        border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm);
        background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 14px;
      }
      .dshbd-settings-actions { display: flex; align-items: center; gap: 10px; }
      .dshbd-settings-save {
        height: 32px; padding: 0 16px; border: none; border-radius: var(--dsw-radius-md);
        background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground);
        font-size: 14px; cursor: pointer;
      }
      .dshbd-settings-save:disabled { opacity: .4; cursor: not-allowed; }
      .dshbd-settings-status { color: var(--dsw-alias-label-secondary); font-size: 12px; }
    `

    function useSnapshot(form) {
      const [snap, setSnap] = React.useState(() => form.getSnapshot())
      React.useEffect(() => {
        const sync = () => setSnap(form.getSnapshot())
        sync()
        return form.subscribe(sync)
      }, [form])
      return snap
    }

    function SettingsView({ view, cfg, t }) {
      const snap = useSnapshot(cfg)
      const [autoClean, setAutoClean] = React.useState(true)
      const [minutes, setMinutes] = React.useState(15)
      const [status, setStatus] = React.useState('')

      React.useEffect(() => {
        if (snap.status === 'ready' && snap.value) {
          setAutoClean(snap.value.autoClean !== false)
          const m = Number(snap.value.intervalMinutes)
          setMinutes(Number.isFinite(m) && m > 0 ? m : 15)
        }
      }, [snap.status, snap.revision])

      if (view === 'summary') return h('span', null, t('summary'))
      if (snap.status === 'loading') return h('p', { className: 'dshbd-settings-hint' }, t('loading'))
      if (snap.status !== 'ready') return h('p', { className: 'dshbd-settings-hint' }, t('unavailable'))

      const save = async () => {
        const clamped = Math.max(1, Math.min(1440, Math.round(minutes) || 15))
        const ok = await cfg.mutate([
          { op: 'set', path: ['autoClean'], value: autoClean },
          { op: 'set', path: ['intervalMinutes'], value: clamped },
        ], snap.revision)
        setStatus(ok ? 'saved' : 'refused')
      }

      return h('div', { className: 'dshbd-settings' },
        h('div', { className: 'dshbd-settings-field' },
          h('label', { className: 'dshbd-settings-row' },
            h('input', { type: 'checkbox', checked: autoClean, onChange: (e) => setAutoClean(e.target.checked) }),
            t('autoClean'),
          ),
          h('span', { className: 'dshbd-settings-hint' }, t('autoCleanHint')),
        ),
        h('div', { className: 'dshbd-settings-field' },
          h('label', { className: 'dshbd-settings-row' },
            t('intervalMinutes'),
            h('input', {
              type: 'number', min: 1, max: 1440, step: 1, value: minutes,
              onChange: (e) => setMinutes(Number(e.target.value)),
            }),
          ),
          h('span', { className: 'dshbd-settings-hint' }, t('intervalHint')),
        ),
        h('div', { className: 'dshbd-settings-actions' },
          h('button', { type: 'button', className: 'dshbd-settings-save', disabled: !snap.writable, onClick: () => void save() }, t('save')),
          status ? h('span', { className: 'dshbd-settings-status' }, t(status)) : null,
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-batch-delete: dictionaries')
        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-dsh-batch-delete', '')
          style.textContent = CSS
          document.head.appendChild(style)
          return () => style.remove()
        }, 'dsh-batch-delete: styles')
        ctx.effect(() => {
          const cfg = ctx.configForms.get(PACKAGE)
          const t = ctx.locale.bind(NS)
          return ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register(
            { name: 'plugins.bundle.config', key: PACKAGE, locale: NS, inject: () => ({ cfg, t }) },
            SettingsView,
          ))
        }, 'dsh-batch-delete: settings form')
      },
    }
  },
})