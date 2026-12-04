# Sidebar explorer

A DSH Web plugin that adds **资源管理器 / Explorer** as a tab in the right sidebar. It browses the current Session's workspace folder by folder, with an Explorer-style details list, a breadcrumb bar, sorting, filtering, and an inline text preview.

## What it adds

- A right-sidebar tab type `resource-explorer` (identity `dsh-plugin-sidebar-explorer`).
- A guide entry on the right sidebar's start page, so the tab can be opened from the column's **+** control.
- The tab body: breadcrumb navigation, Up/Refresh, filter, sort by name/size/type, hidden-entry toggle, preview toggle, and double-click to open a file in the shipped DSH document preview.

## Use it

1. Expand the right sidebar (the panel toggle at the conversation header's right edge).
2. Press **+** in the tab strip to open the guide, then choose **资源管理器**.
3. Click a folder to select it, double-click to enter it. Double-click a file (or press Enter) to open it in the DSH document preview.
4. Selecting a text file shows the first 120 lines in the bottom preview pane; the arrow button there opens the full preview tab.

Keyboard: `↑` / `↓` move the selection, `Enter` opens, `Backspace` goes up one level, `Esc` clears the selection.

## Scope and limits

- Listings are **workspace-scoped**: the tab starts at the Session working directory and cannot navigate above it. This is the boundary of the `workspaceFiles` service DSH exposes to client plugins.
- File sizes come from the directory listing; folders do not report a size.
- Hidden entries are dot-prefixed names (the platform hidden attribute is not exposed by the service).
- The inline preview renders text only. Images, PDFs, Office files, and binaries are opened in the shipped document preview instead.
- Read-only: the tab never writes, renames, or deletes anything.

## Development

The Client half is `client.js`, loaded through `window.__ModuleLoader__.load`. The Host half (`index.js`) intentionally registers nothing; the bundle exists for its client surface.

```
dsh_plugin_check <this directory>
dsh_project_check <this directory>
```

## Install

This is an in-development local bundle. Test it in a sandbox first:

```
dsh_sandbox { action: 'create', name: 'dev', plugin: '<this directory>' }
dsh_sandbox { action: 'start', name: 'dev' }
```

Installing into the environment you actually work in is a deliberate step:

- publish it and install by registry spec, or
- link it locally after setting `DSH_ALLOW_LOCAL_PLUGIN_INSTALL=1` (the install guard in `dsh-plugin-creator` refuses a local bundle install otherwise).

A local directory install links this checkout, but a changed client module needs a client restart to load a fresh module generation.

## Verify

1. `dsh --profile <profile> --dump-config` shows the `sidebar-explorer` row.
2. In the page, the right sidebar's guide lists **资源管理器**, opening it renders the explorer, and the browser console has no `slot entry crashed` line.
3. Open a folder, sort by size, filter, select a text file, and open a file into the document preview.
