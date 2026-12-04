/**
 * Sidebar explorer — the Client half.
 *
 * A right-sidebar tab that behaves like a small file manager for the Session's
 * workspace: folder navigation through a breadcrumb bar, a sortable details
 * list, a filter, and an inline text preview. Files are opened in the shipped
 * document preview through `tab.actions.openResource`.
 *
 * The tab type is registered in two stages, as the sidebar-right contract
 * requires: the static definition (kind, chip title, guide capsule), then the
 * keyed body in `sidebar.right.pane.tab`.
 */

window.__ModuleLoader__.load({
  id: 'dsh-plugin-sidebar-explorer',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /** This plugin's dictionary namespace. */
    const NS = 'sidebarExplorer'
    /** This implementation's identity in the tab system; also the keyed slot key. */
    const TAB_ID = 'dsh-plugin-sidebar-explorer'
    /** The tab kind; a distinct kind leaves every shipped tab untouched. */
    const TAB_KIND = 'resource-explorer'

    const zh = {
      'tab.title': '资源管理器',
      'guide.title': '资源管理器',
      'guide.description': '按文件夹浏览工作区，排序筛选，选中文本文件可直接预览。',
      'up': '上一级',
      'refresh': '刷新',
      'filter': '筛选当前文件夹',
      'sort.name': '名称',
      'sort.size': '大小',
      'sort.type': '类型',
      'hidden.show': '显示隐藏文件',
      'hidden.hide': '隐藏隐藏文件',
      'preview.show': '显示预览',
      'preview.hide': '隐藏预览',
      'preview.title': '预览',
      'preview.text': '文本',
      'preview.binary': '该文件不是文本，双击可用 DSH 预览打开。',
      'preview.tooMany': '仅显示前 {n} 行',
      'empty': '此文件夹为空',
      'noMatch': '没有匹配的条目',
      'noWorkspace': '此会话没有工作区目录',
      'loading': '载入中…',
      'retry': '重试',
      'error.notFound': '目录不存在或已被移动',
      'error.outside': '该路径不在工作区内',
      'error.notDirectory': '目标不是文件夹',
      'error.generic': '无法读取目录：{message}',
      'folders': '个文件夹',
      'files': '个文件',
      'total': '共 {size}',
      'truncated': '（结果已截断）',
      'open': '打开',
    }

    const en = {
      'tab.title': 'Explorer',
      'guide.title': 'Explorer',
      'guide.description': 'Browse the workspace folder by folder, sort and filter, and preview text files inline.',
      'up': 'Up one level',
      'refresh': 'Refresh',
      'filter': 'Filter this folder',
      'sort.name': 'Name',
      'sort.size': 'Size',
      'sort.type': 'Type',
      'hidden.show': 'Show hidden files',
      'hidden.hide': 'Hide hidden files',
      'preview.show': 'Show preview',
      'preview.hide': 'Hide preview',
      'preview.title': 'Preview',
      'preview.text': 'Text',
      'preview.binary': 'This file is not text; double-click to open it in the DSH preview.',
      'preview.tooMany': 'Showing the first {n} lines',
      'empty': 'This folder is empty',
      'noMatch': 'No matching entries',
      'noWorkspace': 'This Session has no workspace folder',
      'loading': 'Loading…',
      'retry': 'Retry',
      'error.notFound': 'The folder no longer exists',
      'error.outside': 'That path is outside the workspace',
      'error.notDirectory': 'The target is not a folder',
      'error.generic': 'Could not read the folder: {message}',
      'folders': 'folders',
      'files': 'files',
      'total': '{size} total',
      'truncated': '(truncated)',
      'open': 'Open',
    }

    const TEXT_EXTENSIONS = new Set([
      'txt', 'md', 'markdown', 'json', 'jsonc', 'json5', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx',
      'css', 'scss', 'less', 'html', 'htm', 'xml', 'svg', 'yml', 'yaml', 'toml', 'ini', 'conf',
      'cfg', 'properties', 'env', 'py', 'rs', 'go', 'java', 'kt', 'c', 'h', 'cc', 'cpp', 'hpp',
      'cs', 'rb', 'php', 'sh', 'bash', 'zsh', 'bat', 'cmd', 'ps1', 'sql', 'graphql', 'log',
      'csv', 'tsv', 'gitignore', 'gitattributes', 'editorconfig', 'lock', 'diff', 'patch', 'tex',
    ])

    const TEXT_NAMES = new Set([
      'dockerfile', 'makefile', 'license', 'readme', 'changelog', 'gemfile', 'rakefile',
      'procfile', 'cmakelists.txt', 'requirements.txt',
    ])

    /** Normalize a host path for display and for the workspace-files API. */
    function normalizePath(path) {
      const slashed = String(path).replace(/\\/g, '/')
      const trimmed = slashed.replace(/\/+$/, '')
      return trimmed === '' ? '/' : trimmed
    }

    /** Join one child name onto a directory path. */
    function joinPath(directory, name) {
      return directory === '/' ? `/${name}` : `${directory}/${name}`
    }

    /** Whether `path` is the workspace root or below it. */
    function insideRoot(root, path) {
      return path === root || path.startsWith(`${root}/`)
    }

    /** The parent of `path`, clamped at the workspace root. */
    function parentOf(root, path) {
      if (path === root) return root
      const index = path.lastIndexOf('/')
      if (index <= 0) return root
      const candidate = path.slice(0, index)
      return insideRoot(root, candidate) ? candidate : root
    }

    /** The workspace-relative form of a path. */
    function relativeOf(root, path) {
      if (path === root) return ''
      return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path
    }

    /** The last path segment, or the whole path when it is a root. */
    function baseName(path) {
      const trimmed = path.replace(/\/+$/, '')
      const index = trimmed.lastIndexOf('/')
      return index === -1 ? trimmed : trimmed.slice(index + 1)
    }

    /** The lower-case extension of a file name, or the lower-case name when it has none. */
    function extensionOf(name) {
      const lower = name.toLowerCase()
      if (TEXT_NAMES.has(lower)) return lower
      const index = lower.lastIndexOf('.')
      return index <= 0 ? lower : lower.slice(index + 1)
    }

    /** Whether the explorer can preview this file as text. */
    function isTextFile(name) {
      const lower = name.toLowerCase()
      if (TEXT_NAMES.has(lower)) return true
      const index = lower.lastIndexOf('.')
      if (index <= 0 || index === lower.length - 1) return false
      return TEXT_EXTENSIONS.has(lower.slice(index + 1))
    }

    /** Human-readable byte size. */
    function formatSize(bytes) {
      if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—'
      if (bytes < 1024) return `${bytes} B`
      const units = ['KB', 'MB', 'GB', 'TB']
      let value = bytes / 1024
      let unit = 0
      while (value >= 1024 && unit < units.length - 1) {
        value /= 1024
        unit += 1
      }
      return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
    }

    /** Component-encode one address segment, keeping a drive colon literal. */
    function encodeSegment(segment) {
      return encodeURIComponent(segment).replace(/%3A/gi, ':')
    }

    /** Build the `dsh-resource://file/session/<id>/<path>` address of an absolute path. */
    function sessionFileAddress(sessionId, absolutePath) {
      const normalized = absolutePath.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
      return `dsh-resource://file/session/${encodeSegment(String(sessionId))}/${normalized
        .split('/')
        .map(encodeSegment)
        .join('/')}`
    }

    /** One icon, drawn from a 24px stroke grid. */
    function Glyph(props) {
      const { path, paths, size = 16, className } = props
      const shapes = (paths ?? [path]).map((d, index) => h('path', { key: index, d }))
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        className,
      }, shapes)
    }

    /** Folder mark for a directory row and the guide capsule. */
    function FolderGlyph(props) {
      return Glyph({
        ...props,
        paths: ['M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z'],
      })
    }

    /** Sheet mark for a file row. */
    function FileGlyph(props) {
      return Glyph({
        ...props,
        paths: ['M6 3h7l5 5v13H6z', 'M13 3v5h5'],
      })
    }

    /** Guide capsule art: a folder opening onto a list. */
    function ExplorerGuideArtwork() {
      return h('svg', {
        viewBox: '0 0 24 24',
        width: 24,
        height: 24,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      },
        h('path', { d: 'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z' }),
        h('path', { d: 'M3 10h18' }),
        h('path', { d: 'M7 13h4M7 16h6' }),
      )
    }

    const CSS = `
      .dse-page {
        display: flex; flex-direction: column; height: 100%; min-height: 0;
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
        font: 12px/1.45 var(--dsw-font-family, system-ui, sans-serif);
      }
      .dse-header {
        display: flex; align-items: center; gap: 2px;
        padding: 6px 6px 6px 8px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        min-height: 36px; box-sizing: border-box;
      }
      .dse-toolbar {
        display: flex; align-items: center; gap: 4px;
        padding: 6px 8px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        min-height: 38px; box-sizing: border-box;
      }
      .dse-button {
        flex: none; display: grid; place-items: center;
        width: 26px; height: 26px; padding: 0;
        border: 0; border-radius: 6px; background: transparent;
        color: var(--dsw-alias-label-secondary); cursor: pointer;
      }
      .dse-button:hover:not(:disabled) {
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
      }
      .dse-button[aria-pressed="true"] {
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary);
      }
      .dse-button:disabled { opacity: .35; cursor: default; }
      .dse-crumbs {
        display: flex; align-items: center; gap: 1px;
        flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap;
      }
      .dse-crumb {
        min-width: 0; max-width: 45%; overflow: hidden; text-overflow: ellipsis;
        padding: 2px 5px; border: 0; border-radius: 4px; background: transparent;
        color: var(--dsw-alias-label-secondary); font: inherit; cursor: pointer;
      }
      .dse-crumb:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
      .dse-crumb[data-current="true"] {
        color: var(--dsw-alias-label-primary); font-weight: 600; max-width: none;
      }
      .dse-separator { flex: none; color: var(--dsw-alias-label-secondary); opacity: .45; }
      .dse-filter {
        flex: 1 1 auto; min-width: 40px; height: 26px;
        padding: 0 8px; box-sizing: border-box;
        border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px;
        background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
        font: inherit; outline: none;
      }
      .dse-filter:focus { border-color: var(--dsw-alias-brand-primary); }
      .dse-filter::placeholder { color: var(--dsw-alias-label-secondary); opacity: .75; }
      .dse-sort {
        flex: none; height: 26px; padding: 0 7px; box-sizing: border-box;
        border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px;
        background: transparent; color: var(--dsw-alias-label-secondary);
        font: inherit; cursor: pointer; white-space: nowrap;
      }
      .dse-sort:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
      .dse-list {
        flex: 1 1 auto; min-height: 0; overflow: auto;
        padding: 4px; outline: none;
      }
      .dse-list:focus-visible { box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2); }
      .dse-row {
        display: flex; align-items: center; gap: 7px;
        height: 28px; padding: 0 7px; box-sizing: border-box;
        border-radius: 6px; cursor: default; user-select: none;
      }
      .dse-row:hover { background: var(--dsw-alias-bg-layer-2); }
      .dse-row[data-selected="true"] {
        background: var(--dsw-alias-bg-layer-2);
        box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2);
      }
      .dse-row[data-kind="directory"] .dse-glyph { color: var(--dsw-alias-brand-primary); }
      .dse-glyph { flex: none; color: var(--dsw-alias-label-secondary); }
      .dse-name {
        flex: 1 1 auto; min-width: 0; overflow: hidden;
        text-overflow: ellipsis; white-space: nowrap;
      }
      .dse-size {
        flex: none; color: var(--dsw-alias-label-secondary);
        font-variant-numeric: tabular-nums; font-size: 11px;
      }
      .dse-chevron { flex: none; opacity: 0; color: var(--dsw-alias-label-secondary); }
      .dse-row:hover .dse-chevron, .dse-row[data-selected="true"] .dse-chevron { opacity: 1; }
      .dse-state {
        display: flex; flex-direction: column; align-items: center; gap: 6px;
        padding: 22px 14px; text-align: center;
        color: var(--dsw-alias-label-secondary);
      }
      .dse-state[data-error="true"] { color: var(--dsw-alias-state-error-primary); }
      .dse-retry {
        margin-top: 2px; padding: 4px 10px; border-radius: 6px;
        border: 1px solid var(--dsw-alias-border-l1); background: transparent;
        color: var(--dsw-alias-label-primary); font: inherit; cursor: pointer;
      }
      .dse-preview {
        flex: 0 0 38%; min-height: 96px; display: flex; flex-direction: column;
        border-top: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-1);
      }
      .dse-preview-head {
        display: flex; align-items: center; gap: 6px;
        padding: 3px 6px 3px 9px; color: var(--dsw-alias-label-secondary);
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        min-height: 28px; box-sizing: border-box;
      }
      .dse-preview-head .dse-preview-title {
        flex: 1 1 auto; min-width: 0; overflow: hidden;
        text-overflow: ellipsis; white-space: nowrap;
      }
      .dse-preview-body { flex: 1 1 auto; min-height: 0; overflow: auto; }
      .dse-preview-body pre {
        margin: 0; padding: 8px 10px;
        font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        white-space: pre; color: var(--dsw-alias-label-primary);
      }
      .dse-preview-note {
        padding: 12px 10px; color: var(--dsw-alias-label-secondary); font-size: 11px;
      }
      .dse-status {
        flex: none; display: flex; align-items: center; gap: 8px;
        padding: 3px 9px; border-top: 1px solid var(--dsw-alias-border-l1);
        color: var(--dsw-alias-label-secondary); font-size: 11px;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .dse-status span { overflow: hidden; text-overflow: ellipsis; }
      .dse-spacer { flex: 1 1 auto; }
      @media (max-width: 360px) {
        .dse-size { display: none; }
      }
    `

    /** Turn a Remote failure into the line the page shows. */
    function failureText(t, failure) {
      const code = failure && failure.code
      const message = failure && failure.message ? failure.message : ''
      if (code === 'workspace-file/not-found') return t('error.notFound')
      if (code === 'workspace-file/outside-workspace') return t('error.outside')
      if (code === 'workspace-file/not-directory') return t('error.notDirectory')
      return t('error.generic', { message: message || String(code || 'unknown error') })
    }

    /** The tab body: a details-list file browser for the Session workspace. */
    function ExplorerPage(props) {
      const { sessionId, useSessions, useTabInfo, remote, t } = props
      const { tab, panel } = useTabInfo()
      const root = useSessions(sessions => sessions.byId[sessionId]?.cwd)
      const rootPath = root === undefined ? '' : normalizePath(root)

      const [path, setPath] = useState(rootPath)
      const [entries, setEntries] = useState([])
      const [truncated, setTruncated] = useState(false)
      const [phase, setPhase] = useState('loading')
      const [error, setError] = useState(null)
      const [reload, setReload] = useState(0)
      const [query, setQuery] = useState('')
      const [showHidden, setShowHidden] = useState(false)
      const [sortKey, setSortKey] = useState('name')
      const [sortDir, setSortDir] = useState('asc')
      const [selected, setSelected] = useState(null)
      const [previewOpen, setPreviewOpen] = useState(true)
      const [preview, setPreview] = useState(null)
      const listRef = useRef(null)

      // Follow the workspace root as the Session gains or changes one.
      useEffect(() => {
        setPath(rootPath)
        setSelected(null)
        setQuery('')
      }, [rootPath])

      // List the current folder, aborting the previous scan when the target moves.
      useEffect(() => {
        if (rootPath === '' || path === '') return undefined
        const controller = new AbortController()
        let alive = true
        setPhase('loading')
        setError(null)
        Promise.resolve(remote.workspaceFiles.list(sessionId, path, controller.signal))
          .then((result) => {
            if (!alive) return
            if (result.ok) {
              setEntries(result.value.entries)
              setTruncated(result.value.truncated === true)
              setPhase('ready')
            } else {
              setEntries([])
              setTruncated(false)
              setError(result.error)
              setPhase('error')
            }
          })
          .catch((cause) => {
            if (!alive) return
            setEntries([])
            setError({ code: '', message: String((cause && cause.message) || cause) })
            setPhase('error')
          })
        return () => {
          alive = false
          controller.abort()
        }
      }, [remote, sessionId, path, rootPath, reload])

      const visible = useMemo(() => {
        const needle = query.trim().toLowerCase()
        const filtered = entries.filter((entry) => {
          if (!showHidden && entry.name.startsWith('.')) return false
          if (needle !== '' && !entry.name.toLowerCase().includes(needle)) return false
          return true
        })
        const direction = sortDir === 'asc' ? 1 : -1
        return filtered.slice().sort((left, right) => {
          const leftDir = left.type === 'directory'
          const rightDir = right.type === 'directory'
          if (leftDir !== rightDir) return leftDir ? -1 : 1
          let order = 0
          if (sortKey === 'size') order = (left.size ?? 0) - (right.size ?? 0)
          else if (sortKey === 'type') order = extensionOf(left.name).localeCompare(extensionOf(right.name))
          else order = left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' })
          if (order === 0) order = left.name.localeCompare(right.name)
          return order * direction
        })
      }, [entries, query, showHidden, sortKey, sortDir])

      const selectedEntry = useMemo(
        () => visible.find(entry => entry.name === selected) ?? null,
        [visible, selected],
      )

      // Drop a selection that the current listing no longer holds.
      useEffect(() => {
        if (selected !== null && selectedEntry === null) setSelected(null)
      }, [selected, selectedEntry])

      // Preview the selected text file; binary files only get an explanation.
      useEffect(() => {
        setPreview(null)
        if (!previewOpen || selectedEntry === null || selectedEntry.type === 'directory') return undefined
        if (!isTextFile(selectedEntry.name)) {
          setPreview({ kind: 'binary' })
          return undefined
        }
        const controller = new AbortController()
        let alive = true
        const fullPath = joinPath(path, selectedEntry.name)
        Promise.resolve(remote.workspaceFiles.read(sessionId, fullPath, { limit: 120 }, controller.signal))
          .then((result) => {
            if (!alive) return
            if (result.ok) {
              setPreview({
                kind: 'text',
                text: result.value.text,
                lines: result.value.lines,
                eof: result.value.eof,
              })
            } else {
              setPreview({ kind: 'unavailable', message: result.error.message })
            }
          })
          .catch((cause) => {
            if (!alive) return
            setPreview({ kind: 'unavailable', message: String((cause && cause.message) || cause) })
          })
        return () => {
          alive = false
          controller.abort()
        }
      }, [previewOpen, path, remote, selectedEntry, sessionId])

      const go = useCallback((nextPath) => {
        setPath(normalizePath(nextPath))
        setSelected(null)
        setQuery('')
      }, [])

      const goUp = useCallback(() => {
        if (rootPath === '' || path === rootPath) return
        go(parentOf(rootPath, path))
      }, [go, path, rootPath])

      const openEntry = useCallback((entry) => {
        if (entry.type === 'directory') {
          go(joinPath(path, entry.name))
          return
        }
        const address = sessionFileAddress(sessionId, joinPath(path, entry.name))
        const options = panel.isFloating ? undefined : { paneId: panel.id }
        tab.actions.openResource(address, options)
      }, [go, panel.id, panel.isFloating, path, sessionId, tab.actions])

      const moveSelection = useCallback((delta) => {
        if (visible.length === 0) return
        const index = selectedEntry === null ? -1 : visible.indexOf(selectedEntry)
        const next = Math.max(0, Math.min(visible.length - 1, index + delta))
        if (next === index) return
        setSelected(visible[next].name)
      }, [selectedEntry, visible])

      const onListKeyDown = useCallback((event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          moveSelection(1)
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          moveSelection(-1)
        } else if (event.key === 'Enter' && selectedEntry !== null) {
          event.preventDefault()
          openEntry(selectedEntry)
        } else if (event.key === 'Backspace') {
          event.preventDefault()
          goUp()
        } else if (event.key === 'Escape') {
          setSelected(null)
        }
      }, [goUp, moveSelection, openEntry, selectedEntry])

      const crumbs = useMemo(() => {
        const list = [{ label: baseName(rootPath) || rootPath, path: rootPath }]
        if (rootPath === '' || path === rootPath) return list
        const relative = relativeOf(rootPath, path)
        let cursor = rootPath
        for (const segment of relative.split('/').filter(Boolean)) {
          cursor = joinPath(cursor, segment)
          list.push({ label: segment, path: cursor })
        }
        return list
      }, [path, rootPath])

      const folderCount = visible.filter(entry => entry.type === 'directory').length
      const fileCount = visible.filter(entry => entry.type !== 'directory').length
      const totalBytes = visible.reduce((sum, entry) => entry.type === 'file' ? sum + (entry.size ?? 0) : sum, 0)
      const atRoot = rootPath === '' || path === rootPath

      if (rootPath === '') {
        return h('div', { className: 'dse-page' },
          h('style', null, CSS),
          h('div', { className: 'dse-state' },
            h(FolderGlyph, { size: 22 }),
            h('div', null, t('noWorkspace')),
          ),
        )
      }

      const sortLabel = t(`sort.${sortKey}`) + (sortDir === 'asc' ? ' ↑' : ' ↓')

      return h('div', { className: 'dse-page' },
        h('style', null, CSS),

        h('div', { className: 'dse-header' },
          h('button', {
            type: 'button',
            className: 'dse-button',
            title: t('up'),
            'aria-label': t('up'),
            disabled: atRoot,
            onClick: goUp,
          }, h(Glyph, { path: 'M12 19V5M6 11l6-6 6 6' })),
          h('div', { className: 'dse-crumbs' },
            crumbs.map((crumb, index) => {
              const last = index === crumbs.length - 1
              return h(React.Fragment, { key: crumb.path },
                index === 0 ? null : h('span', { className: 'dse-separator' }, '/'),
                h('button', {
                  type: 'button',
                  className: 'dse-crumb',
                  title: crumb.path,
                  'data-current': last ? 'true' : 'false',
                  onClick: () => { if (!last) go(crumb.path) },
                }, crumb.label),
              )
            }),
          ),
          h('button', {
            type: 'button',
            className: 'dse-button',
            title: t('refresh'),
            'aria-label': t('refresh'),
            onClick: () => setReload(value => value + 1),
          }, h(Glyph, { path: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6' })),
        ),

        h('div', { className: 'dse-toolbar' },
          h('input', {
            className: 'dse-filter',
            type: 'search',
            value: query,
            placeholder: t('filter'),
            'aria-label': t('filter'),
            onChange: event => setQuery(event.target.value),
          }),
          h('button', {
            type: 'button',
            className: 'dse-sort',
            title: `${t('sort.name')} / ${t('sort.size')} / ${t('sort.type')}`,
            onClick: () => {
              if (sortKey === 'name') { setSortKey('size'); setSortDir('asc') }
              else if (sortKey === 'size') { setSortKey('type'); setSortDir('asc') }
              else if (sortDir === 'asc') setSortDir('desc')
              else { setSortKey('name'); setSortDir('asc') }
            },
          }, sortLabel),
          h('button', {
            type: 'button',
            className: 'dse-button',
            title: t(showHidden ? 'hidden.hide' : 'hidden.show'),
            'aria-label': t(showHidden ? 'hidden.hide' : 'hidden.show'),
            'aria-pressed': showHidden ? 'true' : 'false',
            onClick: () => setShowHidden(value => !value),
          }, h(Glyph, {
            paths: showHidden
              ? ['M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z']
              : ['M3 3l18 18', 'M10.6 6.2A10.9 10.9 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3 3.7M6.6 6.7C3.6 8.6 2 12 2 12s3.5 6 10 6a11 11 0 0 0 4.4-.9'],
          })),
          h('button', {
            type: 'button',
            className: 'dse-button',
            title: t(previewOpen ? 'preview.hide' : 'preview.show'),
            'aria-label': t(previewOpen ? 'preview.hide' : 'preview.show'),
            'aria-pressed': previewOpen ? 'true' : 'false',
            onClick: () => setPreviewOpen(value => !value),
          }, h(Glyph, { paths: ['M4 5h16v14H4z', 'M4 9h16'] })),
        ),

        h('div', {
          className: 'dse-list',
          role: 'listbox',
          tabIndex: 0,
          ref: listRef,
          onKeyDown: onListKeyDown,
          'data-explorer-list': true,
        },
          phase === 'loading'
            ? h('div', { className: 'dse-state' }, h('div', null, t('loading')))
            : phase === 'error'
              ? h('div', { className: 'dse-state', 'data-error': 'true' },
                h('div', null, failureText(t, error)),
                h('button', {
                  type: 'button',
                  className: 'dse-retry',
                  onClick: () => setReload(value => value + 1),
                }, t('retry')),
              )
              : visible.length === 0
                ? h('div', { className: 'dse-state' },
                  h('div', null, query.trim() !== '' ? t('noMatch') : t('empty')),
                )
                : visible.map(entry => {
                  const directory = entry.type === 'directory'
                  const isSelected = selectedEntry !== null && selectedEntry.name === entry.name
                  return h('div', {
                    key: entry.name,
                    className: 'dse-row',
                    role: 'option',
                    'aria-selected': isSelected ? 'true' : 'false',
                    'data-selected': isSelected ? 'true' : 'false',
                    'data-kind': directory ? 'directory' : 'file',
                    'data-name': entry.name,
                    title: entry.name,
                    onClick: () => {
                      setSelected(entry.name)
                      if (listRef.current !== null) listRef.current.focus()
                    },
                    onDoubleClick: () => openEntry(entry),
                  },
                    h(directory ? FolderGlyph : FileGlyph, { size: 16, className: 'dse-glyph' }),
                    h('span', { className: 'dse-name' }, entry.name),
                    h('span', { className: 'dse-size' }, directory ? '—' : formatSize(entry.size)),
                    h(Glyph, { path: 'M9 6l6 6-6 6', size: 14, className: 'dse-chevron' }),
                  )
                }),
        ),

        previewOpen && selectedEntry !== null && selectedEntry.type !== 'directory'
          ? h('div', { className: 'dse-preview' },
            h('div', { className: 'dse-preview-head' },
              h(FileGlyph, { size: 13 }),
              h('span', { className: 'dse-preview-title' }, selectedEntry.name),
              h('span', { className: 'dse-spacer' }),
              h('button', {
                type: 'button',
                className: 'dse-button',
                title: t('open'),
                'aria-label': t('open'),
                onClick: () => openEntry(selectedEntry),
              }, h(Glyph, { path: 'M14 5h5v5M19 5l-8 8M10 5H5v14h14v-5' })),
              h('button', {
                type: 'button',
                className: 'dse-button',
                title: t('preview.hide'),
                'aria-label': t('preview.hide'),
                onClick: () => setPreviewOpen(false),
              }, h(Glyph, { path: 'M6 6l12 12M18 6L6 18' })),
            ),
            h('div', { className: 'dse-preview-body' },
              preview === null
                ? h('div', { className: 'dse-preview-note' }, t('loading'))
                : preview.kind === 'text'
                  ? h(React.Fragment, null,
                    h('pre', null, preview.text),
                    preview.eof === false
                      ? h('div', { className: 'dse-preview-note' }, t('preview.tooMany', { n: 120 }))
                      : null,
                  )
                  : preview.kind === 'binary'
                    ? h('div', { className: 'dse-preview-note' }, t('preview.binary'))
                    : h('div', { className: 'dse-preview-note' }, preview.message),
            ),
          )
          : null,

        h('div', { className: 'dse-status' },
          h('span', null, `${folderCount} ${t('folders')} · ${fileCount} ${t('files')} · ${t('total', { size: formatSize(totalBytes) })}`),
          truncated ? h('span', null, t('truncated')) : null,
        ),
      )
    }

    /** Register the tab type and its body. */
    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'sidebar-explorer: dictionaries')

      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: TAB_ID,
        kind: TAB_KIND,
        keepMounted: true,
        priority: 'extension',
        title: () => t('tab.title'),
        guide: [{
          id: 'open',
          order: 15,
          title: () => t('guide.title'),
          description: () => t('guide.description'),
          icon: ExplorerGuideArtwork,
        }],
      }), 'sidebar-explorer: tab type')

      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: TAB_ID,
        locale: NS,
        inject: () => ({ remote: ctx.remote }),
      }, ExplorerPage)), 'sidebar-explorer: tab body')
    }

    return { inject: ['slots', 'locale', 'sidebarRightTabs', 'remote', 'remote.workspaceFiles'], apply }
  },
})
