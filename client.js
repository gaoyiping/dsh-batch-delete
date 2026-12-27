/**
 * Client half of dsh-batch-delete.
 *
 * The sidebar footer owns the entry point; the overlay slot owns the modal.
 * Both read the Host-authoritative archive set and session summaries, so the
 * list updates when another tab archives, unarchives, or deletes a session.
 *
 * The UI deliberately avoids importing any Harness Client package. It uses the
 * browser module table's React, plus local copies of the host's
 * Modal/Button/Checkbox interaction patterns styled with theme tokens. The
 * dialog is mounted through the slot system's document portal so it sits above
 * the mobile sidebar drawer rather than inside the shell overlay's lower
 * stacking context.
 */

window.__ModuleLoader__.load({
  id: 'dsh-batch-delete',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dshBatchDelete'
    const ROUTE_PATH = '/dsh-batch-delete/batch'

    const zh = {
      action: '批量删除归档',
      actionLabel: '批量删除已归档会话',
      title: '批量删除归档会话',
      description: '勾选要删除的已归档会话。删除后无法恢复。',
      selectAll: '全选',
      selected: '已选 {n} 个',
      empty: '没有已归档的会话。',
      emptyHint: '先归档一个会话，再回到这里删除。',
      updated: '更新于 {time}',
      ungrouped: '未分组',
      running: '运行中',
      runningHint: '运行中的会话不可选。',
      loadingTitle: '正在读取会话标题…',
      deleteSelected: '删除所选（{n}）',
      cancel: '取消',
      close: '关闭',
      deleting: '正在删除 {n} 个会话…',
      deletingOne: '正在删除 1 个会话…',
      deletingHint: '操作完成前请保持此窗口打开。',
      done: '已删除 {n} 个会话',
      doneOne: '已删除 1 个会话',
      partial: '已删除 {deleted} 个，{failed} 个失败',
      allFailed: '没有会话被删除',
      requestFailed: '删除请求失败：{reason}',
      closeAction: '完成',
      loading: '正在读取已归档会话…',
      loadError: '读取归档列表失败',
      loadErrorHint: '请稍后重试，或刷新页面。',
      stopWaiting: '停止等待',
      cancelWaitingHint: '已停止等待。服务器可能仍在处理删除，请稍后查看列表。',
      timeoutHint: '请求超时。服务器可能仍在处理删除，请稍后查看列表。',
      retryFailed: '重试失败项',
      retryFailedHint: '失败项已重新勾选，点击「删除所选」重试。',
      reasonNotArchived: '已不再处于归档状态',
      reasonRunning: '这个会话还有未结束的工作',
      reasonIo: '无法删除会话文件',
      reasonOrigin: '子代理会话只能随创建它的会话一起删除',
      reasonUnsupported: '当前会话存储后端不支持删除',
      reasonOwned: '另一个进程正在使用这个会话',
      reasonOpen: '这个会话还在页面里开着，请先关闭再删除',
      reasonUnknown: '未知错误',
    }

    const en = {
      action: 'Delete archived',
      actionLabel: 'Batch delete archived sessions',
      title: 'Batch delete archived sessions',
      description: 'Select the archived sessions you want to remove. Deletion is permanent.',
      selectAll: 'Select all',
      selected: '{n} selected',
      empty: 'There are no archived sessions.',
      emptyHint: 'Archive a session first, then return here to delete it.',
      updated: 'Updated {time}',
      ungrouped: 'Ungrouped',
      running: 'Running',
      runningHint: 'Running sessions cannot be selected.',
      loadingTitle: 'Loading session title…',
      deleteSelected: 'Delete selected ({n})',
      cancel: 'Cancel',
      close: 'Close',
      deleting: 'Deleting {n} sessions…',
      deletingOne: 'Deleting 1 session…',
      deletingHint: 'Please keep this window open until the operation finishes.',
      done: 'Deleted {n} sessions',
      doneOne: 'Deleted 1 session',
      partial: 'Deleted {deleted}; {failed} failed',
      allFailed: 'No sessions were deleted',
      requestFailed: 'Delete request failed: {reason}',
      closeAction: 'Done',
      loading: 'Loading archived sessions…',
      loadError: 'Could not load the archived list',
      loadErrorHint: 'Try again shortly, or refresh the page.',
      stopWaiting: 'Stop waiting',
      cancelWaitingHint: 'Stopped waiting. The server may still be processing the deletion; check the list again shortly.',
      timeoutHint: 'The request timed out. The server may still be processing the deletion; check the list again shortly.',
      retryFailed: 'Retry failed',
      retryFailedHint: 'Failed sessions are selected again; click Delete selected to retry.',
        reasonNotArchived: 'No longer archived',
        reasonRunning: 'This session still has unfinished work',
        reasonIo: 'Could not remove the session files',
        reasonOrigin: 'A subagent session is deleted only with its creator',
        reasonUnsupported: 'The session storage backend cannot delete sessions',
        reasonOwned: 'Another process is using this session',
        reasonOpen: 'This session is still open in a page; close it before deleting',
        reasonUnknown: 'Unknown error',
    }

    const CSS = `
      .dshbd-layer {
        position: fixed;
        inset: 0;
        z-index: 1000;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px;
        pointer-events: auto;
      }
      .dshbd-mask {
        position: absolute;
        inset: var(--dsh-frame-chrome-top, 0px) 0 0;
        background: var(--dsw-alias-bg-mask-1);
        backdrop-filter: var(--dsw-mask-blur);
      }
      .dshbd-dialog {
        box-sizing: border-box;
        position: relative;
        z-index: 1;
        display: flex;
        flex-direction: column;
        width: min(560px, 100%);
        max-height: min(80vh, 720px);
        min-height: 0;
        overflow: hidden;
        border: 0;
        border-radius: var(--dsw-radius-panel);
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-primary);
        box-shadow: var(--dsw-elevation-prominent);
        outline: none;
      }
      .dshbd-dialog:focus { outline: none; }
      .dshbd-header {
        flex: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 20px 24px 12px;
      }
      .dshbd-title {
        margin: 0;
        font-size: 16px;
        line-height: 24px;
        font-weight: 500;
        color: var(--dsw-alias-label-primary);
      }
      .dshbd-close {
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border: none;
        border-radius: var(--dsw-radius-sm);
        background: transparent;
        cursor: pointer;
        color: var(--dsw-alias-label-secondary);
      }
      @media (hover: hover) {
        .dshbd-close:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
      }
      .dshbd-close:disabled { opacity: .4; cursor: not-allowed; }
      .dshbd-body {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 0 24px 16px;
        overflow: hidden;
      }
      .dshbd-desc {
        margin: 0;
        font-size: 14px;
        line-height: 22px;
        color: var(--dsw-alias-label-primary);
      }
      .dshbd-hint {
        margin: 0;
        font-size: 12px;
        line-height: 18px;
        color: var(--dsw-alias-label-secondary);
      }
      .dshbd-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 4px 0 8px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
      }
      .dshbd-count {
        font-size: 12px;
        line-height: 18px;
        color: var(--dsw-alias-label-secondary);
        font-variant-numeric: tabular-nums;
      }
      .dshbd-list {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 2px;
        margin: 0 -8px;
        padding: 0 8px;
      }
      .dshbd-row {
        display: flex;
        align-items: flex-start;
        width: 100%;
        padding: 8px;
        border-radius: var(--dsw-radius-sm);
      }
      @media (hover: hover) {
        .dshbd-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
      }
      .dshbd-row-selected { background: var(--dsw-alias-bg-layer-1); }
      .dshbd-row .dshbd-check { align-items: flex-start; width: 100%; }
      .dshbd-row .dshbd-check-control { margin-top: 2px; }
      .dshbd-row-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        width: 100%;
      }
      .dshbd-row-title {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 14px;
        line-height: 20px;
        color: var(--dsw-alias-label-primary);
      }
      .dshbd-row-meta {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 12px;
        line-height: 18px;
        color: var(--dsw-alias-label-secondary);
      }
      .dshbd-row-disabled .dshbd-row-title,
      .dshbd-row-disabled .dshbd-row-meta {
        opacity: .6;
      }
      .dshbd-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 40px 0 32px;
        text-align: center;
      }
      .dshbd-empty-title {
        margin: 0;
        font-size: 14px;
        line-height: 22px;
        color: var(--dsw-alias-label-primary);
      }
      .dshbd-empty-hint {
        margin: 0;
        font-size: 12px;
        line-height: 18px;
        color: var(--dsw-alias-label-secondary);
      }
      .dshbd-error {
        margin: 0;
        padding: 8px 10px;
        border-radius: var(--dsw-radius-sm);
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-state-error-primary);
        font-size: 12px;
        line-height: 18px;
      }
      .dshbd-notice {
        margin: 0;
        padding: 8px 10px;
        border-radius: var(--dsw-radius-sm);
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 18px;
      }
      .dshbd-footer {
        flex: none;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
        padding: 12px 24px 20px;
      }
      .dshbd-btn {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 36px;
        padding: 0 14px;
        border: none;
        border-radius: var(--dsw-radius-md);
        font-family: inherit;
        font-size: 14px;
        line-height: 22px;
        cursor: pointer;
      }
      .dshbd-btn:disabled { opacity: .4; cursor: not-allowed; }
      .dshbd-btn:focus-visible,
      .dshbd-close:focus-visible,
      .dshbd-footer-button:focus-visible {
        outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary));
        outline-offset: 2px;
      }
      .dshbd-btn-outline {
        background: transparent;
        color: var(--dsw-alias-label-primary);
        box-shadow: inset 0 0 0 var(--dsh-hairline-width, .5px) var(--dsw-alias-border-l2);
      }
      @media (hover: hover) {
        .dshbd-btn-outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
      }
      .dshbd-btn-primary {
        background: var(--dsw-alias-button-primary-fill);
        color: var(--dsw-alias-label-primary-foreground);
      }
      @media (hover: hover) {
        .dshbd-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
      }
      .dshbd-btn-danger {
        background: var(--dsw-alias-state-error-primary);
        color: var(--dsw-alias-label-primary-foreground);
      }
      @media (hover: hover) {
        .dshbd-btn-danger:hover:not(:disabled) { opacity: .88; }
      }
      .dshbd-progress-wrap {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 8px 0 12px;
      }
      .dshbd-progress {
        height: 4px;
        overflow: hidden;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-1);
      }
      .dshbd-progress-bar {
        display: block;
        width: 40%;
        height: 100%;
        border-radius: inherit;
        background: var(--dsw-alias-brand-primary);
        animation: dshbd-progress 1.2s ease-in-out infinite;
      }
      @keyframes dshbd-progress {
        0% { transform: translateX(-100%); }
        100% { transform: translateX(250%); }
      }
      .dshbd-result {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-height: 0;
      }
      .dshbd-result-head {
        display: flex;
        align-items: flex-start;
        gap: 10px;
      }
      .dshbd-result-icon {
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 20px;
        height: 20px;
        margin-top: 1px;
      }
      .dshbd-result-icon-success { color: var(--dsw-alias-state-success-primary); }
      .dshbd-result-icon-warning { color: var(--dsw-alias-state-warn-primary); }
      .dshbd-result-title {
        margin: 0;
        font-size: 14px;
        line-height: 22px;
        color: var(--dsw-alias-label-primary);
      }
      .dshbd-failures {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 220px;
        overflow-y: auto;
        padding: 10px 12px;
        border-radius: var(--dsw-radius-sm);
        background: var(--dsw-alias-bg-layer-1);
      }
      .dshbd-failure {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .dshbd-failure-title {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 13px;
        line-height: 18px;
        color: var(--dsw-alias-label-primary);
      }
      .dshbd-failure-reason {
        font-size: 12px;
        line-height: 18px;
        color: var(--dsw-alias-state-error-primary);
      }
      .dshbd-check {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 14px;
        line-height: 20px;
        color: var(--dsw-alias-label-primary);
        cursor: pointer;
      }
      .dshbd-check-control {
        position: relative;
        display: inline-flex;
        flex: none;
      }
      .dshbd-check input {
        appearance: none;
        box-sizing: border-box;
        flex: 0 0 auto;
        width: 16px;
        height: 16px;
        margin: 0;
        border: .5px solid var(--dsw-alias-border-l4);
        border-radius: var(--dsw-radius-xs);
        background: var(--dsw-alias-bg-layer-1);
        cursor: inherit;
      }
      .dshbd-check input:checked,
      .dshbd-check input:indeterminate {
        border-color: var(--dsw-alias-button-primary-fill);
        background: var(--dsw-alias-button-primary-fill);
      }
      .dshbd-check-mark {
        position: absolute;
        inset: 0;
        margin: auto;
        display: flex;
        width: 12px;
        height: 12px;
        visibility: hidden;
        pointer-events: none;
        color: var(--dsw-alias-label-primary-foreground);
      }
      .dshbd-check input:checked:not(:indeterminate) + .dshbd-check-mark { visibility: visible; }
      .dshbd-check-dash {
        position: absolute;
        inset: 0;
        margin: auto;
        width: 8px;
        height: 2px;
        border-radius: 1px;
        visibility: hidden;
        pointer-events: none;
        background: var(--dsw-alias-label-primary-foreground);
      }
      .dshbd-check input:indeterminate ~ .dshbd-check-dash { visibility: visible; }
      .dshbd-check input:focus-visible {
        outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary));
        outline-offset: 2px;
      }
      .dshbd-check:has(input:disabled) { cursor: default; opacity: .5; }
      .dshbd-check-label { min-width: 0; }
      @media (forced-colors: active) {
        .dshbd-check input { appearance: auto; }
        .dshbd-check input:checked:not(:indeterminate) + .dshbd-check-mark,
        .dshbd-check input:indeterminate ~ .dshbd-check-dash { visibility: hidden; }
      }
      @media (prefers-reduced-motion: reduce) {
        .dshbd-progress-bar { animation: none; width: 100%; }
      }
      .dshbd-footer-layer {
        flex: none;
        display: flex;
        align-items: center;
        width: 100%;
        height: 42px;
        margin: 4px 0;
      }
      .dshbd-footer-button {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        gap: var(--dsh-sidebar-label-gap, 8px);
        width: 100%;
        height: 42px;
        margin: 0;
        padding: 0 calc(var(--dsh-sidebar-row-padding, 8px) - var(--dsh-sidebar-paint-inset, 0px));
        border: none;
        border-inline: var(--dsh-sidebar-paint-inset, 0px) solid transparent;
        border-radius: var(--dsw-radius-md);
        background: transparent;
        background-clip: padding-box;
        color: var(--dsw-alias-label-primary);
        font-family: inherit;
        font-size: 14px;
        line-height: 22px;
        cursor: pointer;
        overflow: hidden;
      }
      @media (hover: hover) {
        .dshbd-footer-button:hover { background: var(--dsw-alias-interactive-bg-hover); }
      }
      .dshbd-footer-icon {
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .dshbd-footer-label {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dshbd-footer-rail {
        width: 36px;
        height: 36px;
        margin: 8px 0 10px;
      }
      .dshbd-footer-rail .dshbd-footer-button {
        justify-content: center;
        width: 36px;
        height: 36px;
        gap: 0;
        padding: 0;
        border-inline: 0;
        background-clip: border-box;
      }
    `

    const EMPTY_WORKSPACES = {
      items: [],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      state: 'idle',
      phase: 'ready',
      error: null,
    }
    const EMPTY_SESSIONS = {
      ids: [],
      byId: {},
      phase: 'ready',
      projectionsBySession: {},
    }

    let modalOpen = false
    const openListeners = new Set()

    function subscribeOpen(listener) {
      openListeners.add(listener)
      return () => openListeners.delete(listener)
    }

    function setModalOpen(next) {
      if (modalOpen === next) return
      modalOpen = next
      for (const listener of openListeners) listener()
    }

    function openModal() {
      setModalOpen(true)
    }

    function closeModal() {
      setModalOpen(false)
    }

    function useOpen() {
      const [value, setValue] = React.useState(modalOpen)
      React.useEffect(() => {
        setValue(modalOpen)
        return subscribeOpen(() => setValue(modalOpen))
      }, [])
      return value
    }

    function useSource(source, fallback) {
      const [value, setValue] = React.useState(() => (source ? source.getSnapshot() : fallback))
      React.useEffect(() => {
        if (!source) return undefined
        const sync = () => setValue(source.getSnapshot())
        sync()
        return source.subscribe(sync)
      }, [source])
      return value
    }

    function TrashIcon({ size }) {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: size || 16,
          height: size || 16,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M2.5 4.5h11' }),
        h('path', { d: 'M6 4.5V3.2c0-.4.3-.7.7-.7h2.6c.4 0 .7.3.7.7v1.3' }),
        h('path', { d: 'M4 4.5l.6 8.1c0 .4.4.8.8.8h5.2c.4 0 .8-.4.8-.8L12 4.5' }),
        h('path', { d: 'M6.5 7v3.8M9.5 7v3.8' }),
      )
    }

    function CloseIcon() {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 14,
          height: 14,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M4 4l8 8M12 4l-8 8' }),
      )
    }

    function CheckIcon({ size } = {}) {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: size || 12,
          height: size || 12,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M3 8.5l3.1 3.1L13 4.7' }),
      )
    }

    function WarningIcon() {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 18,
          height: 18,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M8 2.2l5.7 10.4H2.3L8 2.2z' }),
        h('path', { d: 'M8 6.2v3.2' }),
        h('circle', { cx: 8, cy: 11.4, r: 0.5, fill: 'currentColor', stroke: 'none' }),
      )
    }

    function Checkbox({ checked, indeterminate, disabled, onChange, label }) {
      const ref = React.useRef(null)
      React.useEffect(() => {
        if (ref.current) ref.current.indeterminate = Boolean(indeterminate)
      }, [indeterminate, checked])
      return h(
        'label',
        { className: 'dshbd-check' },
        h(
          'span',
          { className: 'dshbd-check-control' },
          h('input', {
            ref,
            type: 'checkbox',
            checked,
            disabled,
            onChange: (event) => onChange(event.target.checked),
          }),
          h('span', { className: 'dshbd-check-mark', 'aria-hidden': 'true' }, h(CheckIcon, { size: 12 })),
          h('span', { className: 'dshbd-check-dash', 'aria-hidden': 'true' }),
        ),
        label === undefined ? null : h('span', { className: 'dshbd-check-label' }, label),
      )
    }

    function Button({ variant, disabled, onClick, children }) {
      return h(
        'button',
        {
          type: 'button',
          className: `dshbd-btn dshbd-btn-${variant || 'outline'}`,
          disabled,
          onClick,
        },
        children,
      )
    }

    function basename(value) {
      if (typeof value !== 'string' || value === '') return ''
      const parts = value.split(/[\\/]+/).filter(Boolean)
      return parts.length > 0 ? parts[parts.length - 1] : value
    }

    function formatDate(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return ''
      const date = new Date(ms)
      const pad = (value) => String(value).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    function reasonOf(result, t) {
      switch (result && result.code) {
        case 'not-archived': return t('reasonNotArchived')
        case 'running': return t('reasonRunning')
        case 'io': return t('reasonIo')
        case 'origin': return t('reasonOrigin')
        case 'unsupported': return t('reasonUnsupported')
        case 'owned': return t('reasonOwned')
        case 'open': return t('reasonOpen')
        default: return (result && result.message) || t('reasonUnknown')
      }
    }

    function createFooterAction(ctx) {
      return function FooterAction({ wide, t: translate }) {
        const t = translate || ctx.locale.bind(NS)
        const open = useOpen()
        return h(
          'div',
          { className: wide ? 'dshbd-footer-layer' : 'dshbd-footer-layer dshbd-footer-rail' },
          h(
            'button',
            {
              type: 'button',
              className: 'dshbd-footer-button',
              'aria-label': t('actionLabel'),
              'aria-haspopup': 'dialog',
              'aria-expanded': open,
              title: t('actionLabel'),
              onClick: openModal,
            },
            h('span', { className: 'dshbd-footer-icon' }, h(TrashIcon, { size: wide ? 16 : 18 })),
            wide ? h('span', { className: 'dshbd-footer-label' }, t('action')) : null,
          ),
        )
      }
    }

    function createOverlay(ctx) {
      return function BatchDeleteOverlay({ t: translate, useDocumentPortal }) {
        const t = translate || ctx.locale.bind(NS)
        const DocumentPortal = useDocumentPortal()
        const open = useOpen()
        const workspaceSnapshot = useSource(ctx.workspaces && ctx.workspaces.list, EMPTY_WORKSPACES)
        const sessionSnapshot = useSource(ctx.sessions && ctx.sessions.list, EMPTY_SESSIONS)
        const dialogRef = React.useRef(null)
        const previousFocusRef = React.useRef(null)
        const deleteControllerRef = React.useRef(null)
        const [selected, setSelected] = React.useState(() => new Set())
        const [phase, setPhase] = React.useState('select')
        const [result, setResult] = React.useState(null)
        const [requestError, setRequestError] = React.useState('')
        const [notice, setNotice] = React.useState('')
        const [pendingCount, setPendingCount] = React.useState(0)

        const rows = React.useMemo(() => {
          const summaries = sessionSnapshot && sessionSnapshot.byId ? sessionSnapshot.byId : {}
          const workspaces = workspaceSnapshot && Array.isArray(workspaceSnapshot.items)
            ? workspaceSnapshot.items : []
          const archivedIds = workspaceSnapshot && Array.isArray(workspaceSnapshot.archivedSessionIds)
            ? workspaceSnapshot.archivedSessionIds : []
          const owners = new Map()
          for (const workspace of workspaces) {
            for (const id of workspace.sessionIds || []) owners.set(id, workspace.title || '')
          }
          return archivedIds.map((id) => {
            const summary = summaries[id]
            return {
              id,
              title: summary ? (summary.displayTitle || summary.title || id) : null,
              missingTitle: !summary,
              running: Boolean(summary && summary.running),
              group: owners.get(id) || basename(summary && summary.cwd) || '',
              updatedAt: summary && typeof summary.updatedAt === 'number' ? summary.updatedAt : 0,
            }
          }).sort((a, b) => {
            // Primary order: the workspace shown in each row, A–Z (locale-aware,
            // case-insensitive, numeric). Rows without a workspace sort last;
            // within one workspace keep the newest sessions first.
            if (a.group !== b.group) {
              if (a.group === '') return 1
              if (b.group === '') return -1
              const byGroup = a.group.localeCompare(b.group, undefined, { sensitivity: 'base', numeric: true })
              if (byGroup !== 0) return byGroup
            }
            return b.updatedAt - a.updatedAt || (a.title || '').localeCompare(b.title || '')
          })
        }, [workspaceSnapshot, sessionSnapshot])

        const loading = Boolean(
          (workspaceSnapshot && workspaceSnapshot.phase === 'pending')
          || (sessionSnapshot && sessionSnapshot.phase === 'pending'),
        )
        const loadError = workspaceSnapshot && workspaceSnapshot.state === 'error'
          ? (workspaceSnapshot.error && workspaceSnapshot.error.message
            ? workspaceSnapshot.error.message
            : t('loadError'))
          : ''
        const selectableRows = React.useMemo(
          () => rows.filter((row) => !row.running && !(row.missingTitle && loading)),
          [rows, loading],
        )
        const selectedRows = React.useMemo(
          () => selectableRows.filter((row) => selected.has(row.id)),
          [selectableRows, selected],
        )
        const titleById = React.useMemo(
          () => new Map(rows.map((row) => [row.id, row.title || row.id])),
          [rows],
        )
        const failedResults = result && Array.isArray(result.results)
          ? result.results.filter((item) => !item.ok) : []
        const retryableFailed = failedResults.filter((item) => selectableRows.some((row) => row.id === item.sessionId))
        const selectedCount = selectedRows.length
        const allSelected = selectableRows.length > 0 && selectedCount === selectableRows.length
        const someSelected = selectedCount > 0 && selectedCount < selectableRows.length

        React.useEffect(() => {
          if (open) return
          setSelected(new Set())
          setPhase('select')
          setResult(null)
          setRequestError('')
          setNotice('')
          setPendingCount(0)
          deleteControllerRef.current = null
        }, [open])

        React.useEffect(() => {
          setSelected((previous) => {
            if (previous.size === 0) return previous
            const available = new Set(selectableRows.map((row) => row.id))
            const next = new Set([...previous].filter((id) => available.has(id)))
            return next.size === previous.size ? previous : next
          })
        }, [selectableRows])

        React.useEffect(() => {
          if (open) {
            previousFocusRef.current = document.activeElement
            return undefined
          }
          const previous = previousFocusRef.current
          previousFocusRef.current = null
          if (previous && typeof previous.focus === 'function') previous.focus()
          return undefined
        }, [open])

        React.useEffect(() => {
          if (!open) return undefined
          const timer = setTimeout(() => {
            if (dialogRef.current) dialogRef.current.focus()
          }, 0)
          return () => clearTimeout(timer)
        }, [open, phase])

        React.useEffect(() => () => {
          if (deleteControllerRef.current) deleteControllerRef.current.abort()
        }, [])

        const handleClose = React.useCallback(() => {
          if (phase === 'deleting') return
          closeModal()
        }, [phase])

        React.useEffect(() => {
          if (!open) return undefined
          const onKeyDown = (event) => {
            if (event.key === 'Escape') {
              if (phase === 'deleting') return
              event.preventDefault()
              handleClose()
              return
            }
            if (event.key !== 'Tab') return
            const root = dialogRef.current
            if (!root) return
            const nodes = Array.from(root.querySelectorAll(
              'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
            )).filter((node) => node.offsetParent !== null)
            if (nodes.length === 0) {
              event.preventDefault()
              root.focus()
              return
            }
            const first = nodes[0]
            const last = nodes[nodes.length - 1]
            const active = document.activeElement
            if (!root.contains(active) || active === root) {
              event.preventDefault()
              ;(event.shiftKey ? last : first).focus()
              return
            }
            if (event.shiftKey && active === first) {
              event.preventDefault()
              last.focus()
            } else if (!event.shiftKey && active === last) {
              event.preventDefault()
              first.focus()
            }
          }
          document.addEventListener('keydown', onKeyDown, true)
          return () => document.removeEventListener('keydown', onKeyDown, true)
        }, [open, phase, handleClose])

        if (!open) return null

        const toggle = (id) => {
          if (!selectableRows.some((row) => row.id === id)) return
          setSelected((previous) => {
            const next = new Set(previous)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
          })
        }

        const toggleAll = (checked) => {
          setSelected(checked ? new Set(selectableRows.map((row) => row.id)) : new Set())
        }

        const stopWaiting = () => {
          if (deleteControllerRef.current) deleteControllerRef.current.abort()
        }

        const retryFailed = () => {
          setSelected(new Set(retryableFailed.map((item) => item.sessionId)))
          setResult(null)
          setRequestError('')
          setNotice(t('retryFailedHint'))
          setPhase('select')
        }

        const startDelete = async () => {
          if (selectedCount === 0) return
          setPendingCount(selectedCount)
          setPhase('deleting')
          setRequestError('')
          setNotice('')
          const controller = new AbortController()
          deleteControllerRef.current = controller
          let timedOut = false
          const timeout = setTimeout(() => {
            timedOut = true
            controller.abort()
          }, 2 * 60 * 1000)
          try {
            const response = await fetch(ROUTE_PATH, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ sessionIds: selectedRows.map((row) => row.id) }),
              signal: controller.signal,
            })
            let payload = null
            try {
              payload = await response.json()
            } catch (error) {
              payload = null
            }
            if (!response.ok || !payload || payload.ok !== true) {
              const reason = payload && typeof payload.message === 'string'
                ? payload.message : `HTTP ${response.status}`
              throw new Error(reason)
            }
            setResult(payload)
            setPhase('result')
            // Cold deletions produce no api-session/removed push; re-read the
            // Host catalog so the sidebar drops the rows without a manual refresh.
            if (typeof payload.deleted === 'number' && payload.deleted > 0) {
              void ctx.sessions.refresh().catch(() => {})
            }
          } catch (error) {
            if (error && error.name === 'AbortError') {
              setRequestError('')
              setNotice(timedOut ? t('timeoutHint') : t('cancelWaitingHint'))
            } else {
              setRequestError(String((error && error.message) || error))
            }
            setPhase('select')
          } finally {
            clearTimeout(timeout)
            if (deleteControllerRef.current === controller) deleteControllerRef.current = null
          }
        }

        const renderEmpty = () => {
          if (loadError) {
            return h(
              'div',
              { className: 'dshbd-empty' },
              h('p', { className: 'dshbd-empty-title' }, t('loadError')),
              h('p', { className: 'dshbd-empty-hint' }, t('loadErrorHint')),
              h('p', { className: 'dshbd-error', role: 'alert' }, loadError),
            )
          }
          return h(
            'div',
            { className: 'dshbd-empty' },
            h('p', { className: 'dshbd-empty-title' }, loading ? t('loading') : t('empty')),
            loading ? null : h('p', { className: 'dshbd-empty-hint' }, t('emptyHint')),
          )
        }

        const renderSelect = () => {
          if (rows.length === 0) return renderEmpty()
          return [
            h('p', { key: 'description', id: 'dshbd-desc', className: 'dshbd-desc' }, t('description')),
            h(
              'div',
              { key: 'toolbar', className: 'dshbd-toolbar' },
              h(Checkbox, {
                checked: allSelected,
                indeterminate: someSelected,
                disabled: selectableRows.length === 0,
                onChange: toggleAll,
                label: t('selectAll'),
              }),
              h('span', { className: 'dshbd-count' }, t('selected', { n: selectedCount })),
            ),
            rows.some((row) => row.running)
              ? h('p', { key: 'running-hint', className: 'dshbd-hint' }, t('runningHint'))
              : null,
            loadError
              ? h('p', { key: 'load-error', className: 'dshbd-error', role: 'alert' }, t('loadError'))
              : null,
            notice
              ? h('p', { key: 'notice', className: 'dshbd-notice', role: 'status' }, notice)
              : null,
            requestError
              ? h('p', { key: 'error', className: 'dshbd-error', role: 'alert' }, t('requestFailed', { reason: requestError }))
              : null,
            h(
              'div',
              { key: 'list', className: 'dshbd-list' },
              rows.map((row) => {
                const unavailable = row.running || (row.missingTitle && loading)
                const meta = [
                  row.running ? t('running') : '',
                  row.group || t('ungrouped'),
                  row.updatedAt > 0 ? t('updated', { time: formatDate(row.updatedAt) }) : '',
                ].filter(Boolean).join(' · ')
                const rowClass = [
                  'dshbd-row',
                  selected.has(row.id) ? 'dshbd-row-selected' : '',
                  unavailable ? 'dshbd-row-disabled' : '',
                ].filter(Boolean).join(' ')
                return h(
                  'div',
                  {
                    key: row.id,
                    className: rowClass,
                  },
                  h(Checkbox, {
                    checked: selected.has(row.id),
                    disabled: unavailable,
                    onChange: () => toggle(row.id),
                    label: h(
                      'span',
                      { className: 'dshbd-row-text' },
                      h('span', { className: 'dshbd-row-title' }, row.title || (loading ? t('loadingTitle') : row.id)),
                      h('span', { className: 'dshbd-row-meta' }, meta),
                    ),
                  }),
                )
              }),
            ),
          ]
        }

        const renderDeleting = () => h(
          'div',
          { className: 'dshbd-progress-wrap' },
          h('p', { className: 'dshbd-desc' }, t(pendingCount === 1 ? 'deletingOne' : 'deleting', { n: pendingCount })),
          h('p', { className: 'dshbd-hint' }, t('deletingHint')),
          h(
            'div',
            {
              className: 'dshbd-progress',
              role: 'progressbar',
              'aria-label': t(pendingCount === 1 ? 'deletingOne' : 'deleting', { n: pendingCount }),
              'aria-valuetext': t(pendingCount === 1 ? 'deletingOne' : 'deleting', { n: pendingCount }),
            },
            h('span', { className: 'dshbd-progress-bar' }),
          ),
        )

        const renderResult = () => {
          const deleted = result && typeof result.deleted === 'number' ? result.deleted : 0
          const failed = result && typeof result.failed === 'number' ? result.failed : 0
          const allOk = failed === 0
          return h(
            'div',
            { className: 'dshbd-result', 'aria-live': 'polite' },
            h(
              'div',
              { className: 'dshbd-result-head' },
              h(
                'span',
                {
                  className: `dshbd-result-icon ${allOk ? 'dshbd-result-icon-success' : 'dshbd-result-icon-warning'}`,
                  'aria-hidden': 'true',
                },
                allOk ? h(CheckIcon, { size: 18 }) : h(WarningIcon),
              ),
              h(
                'p',
                { className: 'dshbd-result-title' },
                allOk
                  ? t(deleted === 1 ? 'doneOne' : 'done', { n: deleted })
                  : deleted > 0
                    ? t('partial', { deleted, failed })
                    : t('allFailed'),
              ),
            ),
            failedResults.length === 0 ? null : h(
              'div',
              { className: 'dshbd-failures' },
              failedResults.map((item) => h(
                'div',
                { key: item.sessionId, className: 'dshbd-failure' },
                h('span', { className: 'dshbd-failure-title' }, titleById.get(item.sessionId) || item.sessionId),
                h('span', { className: 'dshbd-failure-reason' }, reasonOf(item, t)),
              )),
            ),
          )
        }

        let body = null
        if (phase === 'select') body = renderSelect()
        else if (phase === 'deleting') body = renderDeleting()
        else if (phase === 'result') body = renderResult()

        let footer = null
        if (phase === 'select') {
          footer = h(
            'div',
            { className: 'dshbd-footer' },
            h(Button, { variant: 'outline', onClick: handleClose }, t('cancel')),
            rows.length > 0
              ? h(Button, { variant: 'danger', disabled: selectedCount === 0, onClick: () => void startDelete() }, t('deleteSelected', { n: selectedCount }))
              : null,
          )
        } else if (phase === 'deleting') {
          footer = h(
            'div',
            { className: 'dshbd-footer' },
            h(Button, { variant: 'outline', onClick: stopWaiting }, t('stopWaiting')),
          )
        } else if (phase === 'result') {
          footer = h(
            'div',
            { className: 'dshbd-footer' },
            retryableFailed.length > 0
              ? h(Button, { variant: 'primary', onClick: retryFailed }, t('retryFailed'))
              : null,
            h(Button, { variant: 'outline', onClick: handleClose }, t('closeAction')),
          )
        }

        return h(
          DocumentPortal,
          null,
          h(
            'div',
            { className: 'dshbd-layer', role: 'presentation' },
            h('div', {
              className: 'dshbd-mask',
              'aria-hidden': 'true',
              onClick: () => {
                if (phase === 'deleting') return
                closeModal()
              },
            }),
            h(
              'div',
              {
                ref: dialogRef,
                className: 'dshbd-dialog',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-labelledby': 'dshbd-title',
                'aria-describedby': phase === 'select'
                  ? 'dshbd-desc'
                  : undefined,
                'aria-busy': phase === 'deleting' ? 'true' : undefined,
                'data-shortcut-modal': 'dsh-batch-delete',
                tabIndex: -1,
              },
              h(
                'div',
                { className: 'dshbd-header' },
                h('h2', { id: 'dshbd-title', className: 'dshbd-title' }, t('title')),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshbd-close',
                    'aria-label': t('close'),
                    disabled: phase === 'deleting',
                    onClick: handleClose,
                  },
                  h(CloseIcon),
                ),
              ),
              h('div', { className: 'dshbd-body' }, body),
              footer,
            ),
          ),
        )
      }
    }

    return {
      inject: ['slots', 'locale', 'workspaces', 'sessions'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-batch-delete: dictionaries')

        ctx.effect(() => {
          const style = document.createElement('style')
          style.setAttribute('data-dsh-batch-delete', '')
          style.textContent = CSS
          document.head.appendChild(style)
          return () => style.remove()
        }, 'dsh-batch-delete: styles')

        ctx.effect(() => () => {
          openListeners.clear()
          modalOpen = false
        }, 'dsh-batch-delete: modal store')

        ctx.effect(
          () => ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register(
            {
              name: 'sidebar.footer.action',
              id: 'dsh-batch-delete',
              order: 100,
              locale: NS,
            },
            createFooterAction(ctx),
          )),
          'dsh-batch-delete: footer entry',
        )

        ctx.effect(
          () => ctx.slots.inject('shell.overlay', () => ctx.slots.register(
            {
              name: 'shell.overlay',
              id: 'dsh-batch-delete',
              order: 900,
              locale: NS,
            },
            createOverlay(ctx),
          )),
          'dsh-batch-delete: batch overlay',
        )
      },
    }
  },
})
