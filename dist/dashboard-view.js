export function dashboardHtml(nonce) {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Grind — Inits &amp; Memory</title>
<style nonce="${nonce}">
:root {
  --bg: #f1f3ee;
  --surface: #ffffff;
  --surface-subtle: #fafbf8;
  --header: #183b2d;
  --header-mint: #bad6b5;
  --header-dot: #bfe7a8;
  --ink: #24352e;
  --ink-muted: #5e6f64;
  --ink-soft: #7b8a80;
  --border: #d5ddd0;
  --border-subtle: #e7ece4;
  --focus: #84a98c;
  --accent: #234a33;
  --accent-bg: #dce8d8;
  --notice-ink: #34562c;
  --memory-bg: #edeaf6;
  --memory-ink: #534273;
  --memory-border: #d8d1eb;
  --ref-bg: #e8f1f5;
  --ref-ink: #2a566b;
  --warn-bg: #fff5df;
  --warn-ink: #8b5b22;
  --err-ink: #984e35;
  --radius-sm: 6px;
  --radius-md: 11px;
  --radius-lg: 16px;
  --shadow-card: 0 1px 2px rgba(24, 59, 45, 0.06), 0 4px 12px rgba(24, 59, 45, 0.03);
  font-family: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: var(--ink);
  background: var(--bg);
  font-synthesis: none;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}

button, input, select, textarea { font: inherit; color: inherit; }
button { cursor: pointer; }
button:disabled { cursor: default; opacity: 0.45; }

button:focus-visible,
input:focus-visible,
select:focus-visible,
textarea:focus-visible,
a:focus-visible,
.table-wrapper:focus-visible {
  outline: 3px solid var(--focus);
  outline-offset: 2px;
}

header {
  background: var(--header);
  color: #fff;
  padding: 14px max(2.5vw, 20px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 22px;
  flex-wrap: wrap;
}

.brand {
  font-size: 21px;
  font-weight: 750;
  letter-spacing: -0.8px;
  display: flex;
  align-items: baseline;
  gap: 9px;
}

.brand span {
  color: var(--header-mint);
  font-weight: 400;
  font-size: 11px;
  letter-spacing: 1.8px;
  text-transform: uppercase;
}

.view-tabs {
  display: inline-flex;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  padding: 3px;
  gap: 2px;
}

.view-tab {
  border: 0;
  background: transparent;
  color: #d3e2d7;
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 550;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.view-tab:hover { color: #fff; background: rgba(255, 255, 255, 0.08); }

.view-tab[aria-selected="true"] {
  background: #fff;
  color: var(--header);
  font-weight: 650;
}

.tab-count {
  font-size: 11px;
  font-weight: 650;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
}

.view-tab[aria-selected="true"] .tab-count {
  background: var(--accent-bg);
  color: var(--accent);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.header-btn,
.editor-select {
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.24);
  color: #fff;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 550;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.header-btn:hover { background: rgba(255, 255, 255, 0.2); }

.editor-select { padding: 6px 10px; font-size: 12px; }
.editor-select option { color: var(--ink); background: #fff; }

.workspace-shell {
  flex: 1;
  display: flex;
  min-height: 0;
  position: relative;
}

.workspace-main {
  flex: 1;
  min-width: 0;
  padding: 20px max(2.5vw, 20px) 84px;
  max-width: 1480px;
  margin: 0 auto;
  width: 100%;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.scope-filters {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.scope-btn {
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-muted);
  padding: 6px 12px;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 500;
}

.scope-btn:hover { background: #e5eae2; color: var(--ink); }

.scope-btn[aria-pressed="true"] {
  background: var(--accent-bg);
  color: var(--accent);
  font-weight: 650;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.search-input {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  padding: 7.5px 12px;
  min-width: 230px;
  font-size: 13px;
}

.btn-primary {
  background: var(--header);
  color: #fff;
  border: 1px solid var(--header);
  padding: 7.5px 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.btn-primary:hover { background: #204c3a; }

.btn-secondary {
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--border);
  padding: 6.5px 11px;
  border-radius: 7px;
  font-size: 12.5px;
  font-weight: 550;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.btn-secondary:hover { background: #f0f4ee; }

.status-bar {
  min-height: 20px;
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
  flex-wrap: wrap;
}

.status-notice { color: var(--notice-ink); font-weight: 550; }

#error { color: var(--err-ink); font-size: 13px; margin-bottom: 12px; }
#error:empty { display: none; }

#fallback {
  background: var(--warn-bg);
  padding: 14px 16px;
  border-radius: 8px;
  margin-bottom: 14px;
  font-size: 12.5px;
}

#fallback textarea {
  display: block;
  width: 100%;
  margin-top: 8px;
  padding: 8px;
  min-height: 60px;
  border: 1px solid #d3c7a8;
  border-radius: 5px;
  background: #fff;
}

.init-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 15px;
  align-items: start;
}

.init-empty {
  border: 1.5px dashed #bcc8b8;
  border-radius: var(--radius-md);
  background: rgba(255, 255, 255, 0.55);
  padding: 54px 24px;
  text-align: center;
  color: var(--ink-muted);
  font-size: 13.5px;
  grid-column: 1 / -1;
}

.init-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 14px 15px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 9px;
  position: relative;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.init-card:hover {
  border-color: #aebfa8;
  box-shadow: 0 4px 14px rgba(24, 59, 45, 0.09);
}

.card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.card-meta-left {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.scope-tag {
  font-size: 10.5px;
  font-weight: 650;
  letter-spacing: 0.4px;
  text-transform: uppercase;
  padding: 2px 7px;
  border-radius: 4px;
  background: #edf1eb;
  color: #44594c;
}

.shape-tag {
  font-size: 10.5px;
  color: var(--ink-soft);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.warn-tag {
  font-size: 10px;
  font-weight: 650;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--warn-bg);
  color: var(--warn-ink);
}

.card-open-btn {
  border: 0;
  padding: 0;
  background: transparent;
  text-align: left;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.card-title {
  font-size: 14.5px;
  font-weight: 680;
  letter-spacing: -0.2px;
  color: var(--ink);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.card-open-btn:hover .card-title {
  color: var(--header);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.card-next {
  font-size: 12.5px;
  color: var(--ink-muted);
  line-height: 1.48;
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 2px;
}

.chip {
  font-size: 11px;
  font-weight: 550;
  padding: 2px 7px;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid transparent;
  text-decoration: none;
}

.chip-ref {
  background: var(--ref-bg);
  color: var(--ref-ink);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
}

.chip-memory {
  background: var(--memory-bg);
  color: var(--memory-ink);
  border-color: var(--memory-border);
}

button.chip-memory:hover { background: #e2dcf2; }

.card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 7px;
  border-top: 1px solid var(--border-subtle);
  font-size: 11px;
  color: var(--ink-soft);
}

.repo-inline {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.card-updated { white-space: nowrap; flex-shrink: 0; }

.empty-cell {
  padding: 28px 14px;
  text-align: center;
  color: var(--ink-soft);
}

.table-wrapper {
  overflow: auto;
  max-inline-size: 100%;
  max-block-size: calc(100dvh - 230px);
  min-block-size: 300px;
  container-type: inline-size;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}

.memories-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
  --label-1: "Memory";
  --label-2: "Scope";
  --label-3: "Current state";
  --label-4: "Linked inits";
  --label-5: "Related";
  --label-6: "Updated";
}

.memories-table caption {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.memories-table thead { position: sticky; inset-block-start: 0; z-index: 2; }

.memories-table thead th {
  background: var(--surface-subtle);
  color: var(--ink-soft);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.9px;
  text-transform: uppercase;
  text-align: left;
  padding: 11px 14px;
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}

.memories-table tbody th,
.memories-table tbody td {
  padding: 12px 14px;
  border-bottom: 1px solid var(--border-subtle);
  vertical-align: top;
}

.memories-table tbody tr:last-child th,
.memories-table tbody tr:last-child td { border-bottom: 0; }

.memories-table tbody th {
  position: sticky;
  inset-inline-start: 0;
  z-index: 1;
  background: var(--surface);
  text-align: left;
  font-weight: 600;
  min-width: 230px;
  max-width: 280px;
}

.memories-table tbody tr:hover th,
.memories-table tbody tr:hover td { background: #f8faf7; }

.mem-cell-btn {
  border: 0;
  padding: 0;
  background: transparent;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.mem-cell-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: var(--memory-ink);
  font-weight: 600;
}

.mem-cell-title { font-size: 13.5px; font-weight: 650; color: var(--ink); line-height: 1.3; }

.mem-cell-btn:hover .mem-cell-title {
  color: var(--memory-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.mem-cell-summary { color: var(--ink-muted); line-height: 1.45; min-width: 250px; max-width: 420px; }
.mem-cell-links { min-width: 210px; }
.mem-cell-related { min-width: 170px; }
.mem-cell-date { white-space: nowrap; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; color: var(--ink-soft); }

.backlink-chip {
  font-size: 11px;
  font-weight: 550;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  color: var(--ink);
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.backlink-chip:hover { background: var(--accent-bg); border-color: #b4cbb0; }

@container (width < 760px) {
  .memories-table, .memories-table thead, .memories-table tbody,
  .memories-table tr, .memories-table th, .memories-table td { display: block; }
  .memories-table thead { display: none; }
  .memories-table tbody tr { border-bottom: 2px solid var(--border); padding-bottom: 10px; margin-bottom: 10px; }
  .memories-table tbody th { position: sticky; inset-block-start: 0; z-index: 2; background: var(--surface-subtle); max-width: none; border-bottom: 1px solid var(--border-subtle); }
  .memories-table tbody td { border-bottom: 0; padding: 6px 14px; max-width: none; min-width: 0; }
  .memories-table td:nth-child(2)::before { content: var(--label-2) ": "; font-weight: 650; color: var(--ink-soft); font-size: 11px; text-transform: uppercase; }
  .memories-table td:nth-child(3)::before { content: var(--label-3) ": "; font-weight: 650; color: var(--ink-soft); font-size: 11px; text-transform: uppercase; display: block; margin-bottom: 2px; }
  .memories-table td:nth-child(4)::before { content: var(--label-4) ": "; font-weight: 650; color: var(--ink-soft); font-size: 11px; text-transform: uppercase; display: block; margin-bottom: 4px; }
  .memories-table td:nth-child(5)::before { content: var(--label-5) ": "; font-weight: 650; color: var(--ink-soft); font-size: 11px; text-transform: uppercase; display: block; margin-bottom: 4px; }
  .memories-table td:nth-child(6)::before { content: var(--label-6) ": "; font-weight: 650; color: var(--ink-soft); font-size: 11px; text-transform: uppercase; }
}

dialog {
  border: 0;
  padding: 0;
  background: var(--surface);
  color: var(--ink);
  opacity: 0;
  transition-property: opacity, transform, display, overlay;
  transition-duration: 0.22s;
  transition-timing-function: ease-out;
  transition-behavior: allow-discrete;
}

dialog:modal { overscroll-behavior: contain; }

dialog::backdrop {
  background-color: rgba(24, 59, 45, 0);
  overflow: hidden;
  overscroll-behavior: contain;
  transition-property: background-color, display, overlay;
  transition-duration: 0.22s;
  transition-timing-function: ease-out;
  transition-behavior: allow-discrete;
}

dialog.drawer {
  margin: 0 0 0 auto;
  height: 100dvh;
  max-height: 100dvh;
  width: min(560px, 94vw);
  border-left: 1px solid var(--border);
  box-shadow: -12px 0 36px rgba(24, 59, 45, 0.14);
}

@media (prefers-reduced-motion: no-preference) {
  dialog.drawer { transform: translateX(28px); }
}

dialog[open]:where(:not([data-closing])) { display: flex; flex-direction: column; opacity: 1; }
@starting-style { dialog[open]:where(:not([data-closing])) { opacity: 0; } }

@media (prefers-reduced-motion: no-preference) {
  dialog.drawer[open]:where(:not([data-closing])) { transform: translateX(0); }
  @starting-style {
    dialog.drawer[open]:where(:not([data-closing])) { transform: translateX(28px); }
  }
}

dialog[open]:where(:not([data-closing]))::backdrop { background-color: rgba(24, 59, 45, 0.36); }
@starting-style { dialog[open]:where(:not([data-closing]))::backdrop { background-color: rgba(24, 59, 45, 0); } }
@media (prefers-reduced-motion: reduce) { dialog, dialog::backdrop { transition-duration: 0.08s; } }

.dialog-head {
  padding: 18px 22px 14px;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.dialog-head h1 { margin: 4px 0 0; font-size: 19px; letter-spacing: -0.3px; line-height: 1.3; overflow-wrap: anywhere; }

.close-btn {
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  width: 30px;
  height: 30px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
  flex-shrink: 0;
}

.close-btn:hover { background: #e9eee6; }

.dialog-body {
  padding: 18px 22px 24px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
  flex: 1;
}

.drawer-section { display: flex; flex-direction: column; gap: 8px; }
.micro-label { font-size: 10px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: var(--ink-soft); }

.inline-textarea {
  width: 100%;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-subtle);
  padding: 9px 11px;
  font-size: 13px;
  line-height: 1.45;
  resize: vertical;
  min-height: 62px;
}

.memory-summary { margin: 0; font-size: 13px; color: var(--ink-muted); line-height: 1.5; white-space: pre-wrap; }

.repo-row {
  background: var(--surface-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.repo-row-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.repo-name { font-size: 13px; font-weight: 650; }
.repo-branch { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: var(--ink-soft); overflow-wrap: anywhere; }
.repo-actions { display: flex; gap: 6px; flex-wrap: wrap; }

.diag-list {
  margin: 0;
  padding: 10px 12px;
  background: var(--warn-bg);
  border-radius: 8px;
  color: var(--warn-ink);
  font-size: 12px;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.dialog-actions {
  padding: 14px 22px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  background: var(--surface-subtle);
}

.hidden { display: none !important; }
</style>
</head>
<body>

<header>
  <div class="header-left">
    <div class="brand">grind<span>Inits &amp; Memory</span></div>
    <div class="view-tabs" role="tablist" aria-label="Dashboard views">
      <button id="tab-inits" class="view-tab" role="tab" aria-selected="true" aria-controls="panel-inits" type="button">
        Inits <span id="inits-count" class="tab-count">0</span>
      </button>
      <button id="tab-memories" class="view-tab" role="tab" aria-selected="false" aria-controls="panel-memories" type="button">
        Memories <span id="memories-count" class="tab-count">0</span>
      </button>
    </div>
  </div>
  <div class="header-right">
    <button id="refresh" class="header-btn" type="button" title="Refresh workspace">↻ Refresh</button>
    <select id="editor" class="editor-select" aria-label="Editor">
      <option value="vscode">VS Code</option>
      <option value="webstorm">WebStorm</option>
    </select>
  </div>
</header>

<div class="workspace-shell">
  <main class="workspace-main">
    <div class="toolbar">
      <div id="scope-filters" class="scope-filters" aria-label="Filter by scope"></div>
      <div class="toolbar-actions">
        <input id="search" class="search-input" type="search" placeholder="Filter inits…" aria-label="Search">
        <button id="archived-toggle" class="scope-btn" type="button" aria-pressed="false">Archived <span id="archived-count"></span></button>
      </div>
    </div>

    <div class="status-bar">
      <span id="notice" class="status-notice" role="status" aria-live="polite"></span>
      <span id="workspace" class="shape-tag">Loading workspace…</span>
    </div>
    <div id="error" role="alert"></div>
    <div id="fallback" hidden>
      <label for="command">Clipboard unavailable. Copy this text manually.</label>
      <textarea id="command" readonly></textarea>
    </div>

    <section id="panel-inits" role="tabpanel" aria-labelledby="tab-inits">
      <div id="init-grid" class="init-grid"></div>
    </section>

    <section id="panel-memories" role="tabpanel" aria-labelledby="tab-memories" class="hidden">
      <div tabindex="0" role="region" aria-labelledby="memories-table-caption" class="table-wrapper">
        <table class="memories-table">
          <caption id="memories-table-caption">Workspace memories and computed init backlinks</caption>
          <thead>
            <tr>
              <th scope="col">Memory</th>
              <th scope="col">Scope</th>
              <th scope="col">Current state</th>
              <th scope="col">Linked inits</th>
              <th scope="col">Related</th>
              <th scope="col">Updated</th>
            </tr>
          </thead>
          <tbody id="memories-tbody"></tbody>
        </table>
      </div>
    </section>
  </main>

</div>

<dialog id="card-drawer" class="drawer" closedby="any" aria-labelledby="card-drawer-title">
  <div class="dialog-head">
    <div>
      <div id="card-drawer-meta" class="card-meta-left"></div>
      <h1 id="card-drawer-title"></h1>
    </div>
    <button type="button" class="close-btn" data-close-dialog="card-drawer" aria-label="Close card details">✕</button>
  </div>
  <div class="dialog-body" id="card-drawer-body"></div>
  <div class="dialog-actions" id="card-drawer-actions"></div>
</dialog>

<dialog id="memory-drawer" class="drawer" closedby="any" aria-labelledby="memory-drawer-title">
  <div class="dialog-head">
    <div>
      <div id="memory-drawer-meta" class="card-meta-left"></div>
      <h1 id="memory-drawer-title"></h1>
    </div>
    <button type="button" class="close-btn" data-close-dialog="memory-drawer" aria-label="Close memory details">✕</button>
  </div>
  <div class="dialog-body" id="memory-drawer-body"></div>
  <div class="dialog-actions" id="memory-drawer-actions"></div>
</dialog>

<script nonce="${nonce}" src="app.js"></script>
</body>
</html>`;
}
export const dashboardTreeScript = String.raw `
function initiativeScope(initiative) {
  if (initiative.scope) return initiative.scope;
  const clean = initiative.archived && initiative.id.startsWith('_archive/')
    ? initiative.id.slice('_archive/'.length)
    : initiative.id;
  return clean.includes('/') ? clean.split('/')[0] : 'workspace';
}

function collectScopes(initiatives, memories) {
  const scopes = new Set();
  for (const item of initiatives || []) scopes.add(initiativeScope(item));
  for (const mem of memories || []) if (mem.scope) scopes.add(mem.scope);
  return ['all', ...[...scopes].sort((a, b) => a.localeCompare(b))];
}

function filterInitiatives(initiatives, archived, scope, query) {
  const q = (query || '').trim().toLowerCase();
  return (initiatives || []).filter((item) => {
    if (Boolean(item.archived) !== archived) return false;
    if (scope && scope !== 'all' && initiativeScope(item) !== scope) return false;
    if (!q) return true;
    const hay = [
      item.id,
      item.title || '',
      item.next || '',
      item.result || '',
      ...(item.refs || []),
      ...(item.memories || []),
    ].join(' ').toLowerCase();
    return hay.includes(q);
  }).sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || a.id.localeCompare(b.id));
}

function filterMemories(memories, scope, query) {
  const q = (query || '').trim().toLowerCase();
  return (memories || []).filter((mem) => {
    if (scope && scope !== 'all' && mem.scope !== scope) return false;
    if (!q) return true;
    const linked = (mem.linkedInits || []).map((i) => i.id + ' ' + i.title);
    const hay = [
      mem.id,
      mem.title || '',
      mem.scope || '',
      mem.summary || '',
      ...(mem.tags || []),
      ...(mem.connectedMemories || []),
      ...linked,
    ].join(' ').toLowerCase();
    return hay.includes(q);
  });
}

`;
export const dashboardScript = dashboardTreeScript + String.raw `
const $ = (id) => document.getElementById(id);

const ui = {
  data: null,
  view: 'inits',
  archived: false,
  scope: 'all',
  query: '',
  activeCardId: null,
  activeMemoryId: null,
};

function setNotice(message) {
  $('notice').textContent = '';
  requestAnimationFrame(() => { $('notice').textContent = message; });
}

function setError(message) {
  $('error').textContent = message || '';
}

async function copyText(text) {
  $('fallback').hidden = true;
  setNotice('');
  try {
    await navigator.clipboard.writeText(text);
    setNotice('Copied: ' + text);
  } catch {
    $('command').value = text;
    $('fallback').hidden = false;
    $('command').focus();
    $('command').select();
  }
}

function shortDate(iso) {
  if (!iso) return '—';
  return String(iso).slice(0, 10);
}

function displaySummary(card) {
  return card.next || card.result || 'No next action recorded.';
}

function getCard(id) {
  return (ui.data?.initiatives || []).find((c) => c.id === id) || null;
}

function getMemory(id) {
  return (ui.data?.memories || []).find((m) => m.id === id) || null;
}

async function postJson(endpoint, payload) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, result };
}

async function openTargetInEditor(id, target) {
  setError('');
  const editor = $('editor').value;
  const { ok, result } = await postJson('open', { id, editor, target });
  if (!ok) {
    setError(result.error || 'Could not open in editor.');
    return;
  }
  setNotice('Opened ' + id + ' in ' + (editor === 'vscode' ? 'VS Code' : 'WebStorm'));
}

function renderScopeFilters() {
  const scopes = collectScopes(ui.data.initiatives, ui.data.memories);
  if (!scopes.includes(ui.scope)) ui.scope = 'all';
  const container = $('scope-filters');
  container.replaceChildren();
  for (const sc of scopes) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scope-btn';
    btn.setAttribute('aria-pressed', String(ui.scope === sc));
    btn.textContent = sc === 'all' ? 'All scopes' : sc;
    btn.addEventListener('click', () => { ui.scope = sc; render(); });
    container.append(btn);
  }
}

function renderInits() {
  const counts = { current: 0, archived: 0 };
  for (const item of ui.data.initiatives) counts[item.archived ? 'archived' : 'current']++;
  if (!counts.archived) ui.archived = false;
  $('inits-count').textContent = String(counts.current);
  $('archived-count').textContent = String(counts.archived);
  $('archived-toggle').setAttribute('aria-pressed', String(ui.archived));
  $('archived-toggle').classList.toggle('hidden', ui.view !== 'inits' || !counts.archived);

  const visible = filterInitiatives(ui.data.initiatives, ui.archived, ui.scope, ui.query);
  const grid = $('init-grid');
  grid.replaceChildren();

  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'init-empty';
    empty.textContent = ui.data.initiatives.length
      ? 'No inits match this filter.'
      : 'No inits yet. Running grind log in a repository creates one for its branch.';
    grid.append(empty);
    return;
  }

  for (const card of visible) {
    const el = document.createElement('article');
    el.className = 'init-card';

    const top = document.createElement('div');
    top.className = 'card-top';

    const meta = document.createElement('div');
    meta.className = 'card-meta-left';
    const scopeTag = document.createElement('span');
    scopeTag.className = 'scope-tag';
    scopeTag.textContent = initiativeScope(card);
    const shapeTag = document.createElement('span');
    shapeTag.className = 'shape-tag';
    shapeTag.textContent = card.shape === 'file' ? '.md' : 'folder/';
    meta.append(scopeTag, shapeTag);
    if (card.diagnostics && card.diagnostics.length) {
      const warn = document.createElement('span');
      warn.className = 'warn-tag';
      warn.textContent = 'Needs attention';
      meta.append(warn);
    }

    top.append(meta);

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'card-open-btn';
    const titleEl = document.createElement('span');
    titleEl.className = 'card-title';
    titleEl.textContent = card.title || card.id;
    const nextEl = document.createElement('p');
    nextEl.className = 'card-next';
    nextEl.textContent = displaySummary(card);
    openBtn.append(titleEl, nextEl);
    openBtn.addEventListener('click', () => openCardDrawer(card.id));

    const chips = document.createElement('div');
    chips.className = 'chip-row';
    for (const ref of (card.refs || [])) {
      const refChip = document.createElement('span');
      refChip.className = 'chip chip-ref';
      refChip.textContent = ref;
      chips.append(refChip);
    }
    for (const memId of (card.memories || [])) {
      const memBtn = document.createElement('button');
      memBtn.type = 'button';
      memBtn.className = 'chip chip-memory';
      memBtn.textContent = '◈ ' + memId;
      memBtn.title = 'Open memory: ' + memId;
      memBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openMemoryDrawer(memId);
      });
      chips.append(memBtn);
    }

    const footer = document.createElement('div');
    footer.className = 'card-footer';
    const repoSpan = document.createElement('span');
    repoSpan.className = 'repo-inline';
    repoSpan.textContent = card.repositories && card.repositories.length
      ? card.repositories[0].name + ' · ' + card.repositories[0].branch
      : 'No repo attached';
    const updSpan = document.createElement('span');
    updSpan.className = 'card-updated';
    updSpan.textContent = shortDate(card.updatedAt);
    footer.append(repoSpan, updSpan);

    el.append(top, openBtn);
    if (chips.childElementCount) el.append(chips);
    el.append(footer);
    grid.append(el);
  }
}

function renderMemoriesTable() {
  const allMemories = ui.data.memories || [];
  const visible = filterMemories(allMemories, ui.scope, ui.query);
  $('memories-count').textContent = String(allMemories.length);
  const tbody = $('memories-tbody');
  tbody.replaceChildren();

  if (!visible.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'empty-cell';
    td.textContent = allMemories.length
      ? 'No memories match this filter.'
      : 'No memories yet. Agents maintain topic notes under memories/.';
    tr.append(td);
    tbody.append(tr);
    return;
  }

  for (const mem of visible) {
    const tr = document.createElement('tr');

    const th = document.createElement('th');
    th.scope = 'row';
    const titleBtn = document.createElement('button');
    titleBtn.type = 'button';
    titleBtn.className = 'mem-cell-btn';
    const idSpan = document.createElement('span');
    idSpan.className = 'mem-cell-id';
    idSpan.textContent = '◈ ' + mem.id;
    const tSpan = document.createElement('span');
    tSpan.className = 'mem-cell-title';
    tSpan.textContent = mem.title;
    titleBtn.append(idSpan, tSpan);
    titleBtn.addEventListener('click', () => openMemoryDrawer(mem.id));
    th.append(titleBtn);

    const tdScope = document.createElement('td');
    const scTag = document.createElement('span');
    scTag.className = 'scope-tag';
    scTag.textContent = mem.scope;
    tdScope.append(scTag);

    const tdSum = document.createElement('td');
    tdSum.className = 'mem-cell-summary';
    tdSum.textContent = mem.summary || '(no summary)';

    const tdLinks = document.createElement('td');
    tdLinks.className = 'mem-cell-links';
    const bl = mem.linkedInits || [];
    const blRow = document.createElement('div');
    blRow.className = 'chip-row';
    if (!bl.length) {
      const none = document.createElement('span');
      none.className = 'shape-tag';
      none.textContent = '—';
      blRow.append(none);
    } else {
      for (const initCard of bl.slice(0, 4)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'backlink-chip';
        b.textContent = initCard.title;
        b.addEventListener('click', () => openCardDrawer(initCard.id));
        blRow.append(b);
      }
      if (bl.length > 4) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'backlink-chip';
        more.textContent = '+' + (bl.length - 4) + ' more';
        more.addEventListener('click', () => openMemoryDrawer(mem.id));
        blRow.append(more);
      }
    }
    tdLinks.append(blRow);

    const tdRel = document.createElement('td');
    tdRel.className = 'mem-cell-related';
    const relIds = mem.connectedMemories || [];
    const relRow = document.createElement('div');
    relRow.className = 'chip-row';
    if (!relIds.length) {
      const none = document.createElement('span');
      none.className = 'shape-tag';
      none.textContent = '—';
      relRow.append(none);
    } else {
      for (const rid of relIds) {
        const rb = document.createElement('button');
        rb.type = 'button';
        rb.className = 'chip chip-memory';
        rb.textContent = '↔ ' + rid;
        rb.addEventListener('click', () => openMemoryDrawer(rid));
        relRow.append(rb);
      }
    }
    tdRel.append(relRow);

    const tdDate = document.createElement('td');
    tdDate.className = 'mem-cell-date';
    tdDate.textContent = shortDate(mem.updatedAt);

    tr.append(th, tdScope, tdSum, tdLinks, tdRel, tdDate);
    tbody.append(tr);
  }
}

let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS || !window.CSS.supports || !window.CSS.supports('transition-behavior', 'allow-discrete') || !document.body) return false;
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS && window.CSS.supports && window.CSS.supports('overlay', 'auto') && canTransitionDisplay());
}

async function closeDialogAnimated(dialog) {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 350)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  dialog.close();
}

for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
  dialog.addEventListener('cancel', (event) => {
    if (!supportsTopLayerExit()) {
      event.preventDefault();
      void closeDialogAnimated(dialog);
    }
  });
  dialog.addEventListener('close', () => { dialog.returnValue = ''; });
}

if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) void closeDialogAnimated(dialog);
    });
  }
}

document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = $(btn.dataset.closeDialog);
    if (target) void closeDialogAnimated(target);
  });
});

function switchButton(card, repo) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn-secondary';
  button.textContent = 'Switch to foreground';
  button.title = 'Check out ' + repo.branch + ' in the canonical checkout of ' + repo.name;
  button.addEventListener('click', async () => {
    button.disabled = true;
    setError('');
    setNotice('');
    try {
      let res = await postJson('switch', { id: card.id, repository: repo.name, force: false });
      if (!res.ok && res.result.canForce && window.confirm(res.result.error + ' Switch anyway?')) {
        res = await postJson('switch', { id: card.id, repository: repo.name, force: true });
      }
      if (!res.ok) throw new Error(res.result.error || 'Could not switch');
      setNotice(res.result.message);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      button.disabled = false;
    }
  });
  return button;
}

function renderCardDrawer(card) {
  const meta = $('card-drawer-meta');
  meta.replaceChildren();
  const sTag = document.createElement('span');
  sTag.className = 'scope-tag';
  sTag.textContent = initiativeScope(card);
  const fTag = document.createElement('span');
  fTag.className = 'shape-tag';
  fTag.textContent = card.id + (card.shape === 'file' ? '.md' : '/');
  meta.append(sTag, fTag);

  $('card-drawer-title').textContent = card.title || card.id;

  const body = $('card-drawer-body');
  body.replaceChildren();

  const nextSec = document.createElement('div');
  nextSec.className = 'drawer-section';
  const nextLbl = document.createElement('label');
  nextLbl.className = 'micro-label';
  nextLbl.setAttribute('for', 'drawer-next-input');
  nextLbl.textContent = 'Next action';
  const nextInput = document.createElement('textarea');
  nextInput.id = 'drawer-next-input';
  nextInput.className = 'inline-textarea';
  nextInput.value = card.next || '';
  nextInput.disabled = Boolean(card.archived);
  nextInput.placeholder = 'No next action recorded.';
  nextInput.addEventListener('change', async () => {
    const res = await postJson('update', { id: card.id, nextAction: nextInput.value });
    if (!res.ok) {
      setError(res.result.error || 'Could not update next action.');
      return;
    }
    setNotice('Updated next action on ' + card.title);
    await refresh();
  });
  nextSec.append(nextLbl, nextInput);
  body.append(nextSec);

  const refSec = document.createElement('div');
  refSec.className = 'drawer-section';
  const refLbl = document.createElement('span');
  refLbl.className = 'micro-label';
  refLbl.textContent = 'External refs (JIRA / GitHub)';
  const refRow = document.createElement('div');
  refRow.className = 'chip-row';
  if (!card.refs || !card.refs.length) {
    const emptyRef = document.createElement('span');
    emptyRef.className = 'shape-tag';
    emptyRef.textContent = 'None — self-contained init';
    refRow.append(emptyRef);
  } else {
    for (const ref of card.refs) {
      if (/^https?:\/\//i.test(ref)) {
        const a = document.createElement('a');
        a.className = 'chip chip-ref';
        a.href = ref;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = ref + ' ↗';
        refRow.append(a);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chip chip-ref';
        btn.textContent = ref;
        btn.title = 'Copy ref ' + ref;
        btn.addEventListener('click', () => { void copyText(ref); });
        refRow.append(btn);
      }
    }
  }
  refSec.append(refLbl, refRow);
  body.append(refSec);

  const memSec = document.createElement('div');
  memSec.className = 'drawer-section';
  const memLbl = document.createElement('span');
  memLbl.className = 'micro-label';
  memLbl.textContent = 'Linked memories (loaded by grind context)';
  const memRow = document.createElement('div');
  memRow.className = 'chip-row';
  for (const memId of (card.memories || [])) {
    const m = getMemory(memId);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip chip-memory';
    btn.textContent = '◈ ' + memId + (m ? ' — ' + m.title : '');
    btn.addEventListener('click', async () => {
      await closeDialogAnimated($('card-drawer'));
      openMemoryDrawer(memId);
    });
    memRow.append(btn);
  }
  if (!card.memories || !card.memories.length) {
    const none = document.createElement('span');
    none.className = 'shape-tag';
    none.textContent = 'No linked memories yet';
    memRow.append(none);
  }
  memSec.append(memLbl, memRow);
  body.append(memSec);

  if (card.result) {
    const stateSec = document.createElement('div');
    stateSec.className = 'drawer-section';
    const stateLbl = document.createElement('span');
    stateLbl.className = 'micro-label';
    stateLbl.textContent = 'Recorded result';
    const stateP = document.createElement('p');
    stateP.className = 'memory-summary';
    stateP.textContent = card.result;
    stateSec.append(stateLbl, stateP);
    body.append(stateSec);
  }

  const repoSec = document.createElement('div');
  repoSec.className = 'drawer-section';
  const repoLbl = document.createElement('span');
  repoLbl.className = 'micro-label';
  repoLbl.textContent = 'Repositories & checkouts';
  repoSec.append(repoLbl);
  if (!card.repositories || !card.repositories.length) {
    const none = document.createElement('span');
    none.className = 'shape-tag';
    none.textContent = 'No repository checkout attached';
    repoSec.append(none);
  } else {
    for (const r of card.repositories) {
      const row = document.createElement('div');
      row.className = 'repo-row';
      const info = document.createElement('div');
      info.className = 'repo-row-info';
      const rName = document.createElement('span');
      rName.className = 'repo-name';
      rName.textContent = r.name;
      const rBranch = document.createElement('span');
      rBranch.className = 'repo-branch';
      rBranch.textContent = r.branch + ' · ' + r.directory;
      info.append(rName, rBranch);

      const act = document.createElement('div');
      act.className = 'repo-actions';
      if (r.command) {
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn-secondary';
        copyBtn.textContent = 'Copy cd';
        copyBtn.addEventListener('click', () => { void copyText(r.command); });
        act.append(copyBtn);
      }
      if (!card.archived && r.available && r.location !== 'canonical') {
        act.append(switchButton(card, r));
      }
      row.append(info, act);
      repoSec.append(row);
    }
  }
  body.append(repoSec);

  if (card.diagnostics && card.diagnostics.length) {
    const dSec = document.createElement('div');
    dSec.className = 'drawer-section';
    const dLbl = document.createElement('span');
    dLbl.className = 'micro-label';
    dLbl.textContent = 'Diagnostics';
    const ul = document.createElement('ul');
    ul.className = 'diag-list';
    for (const d of card.diagnostics) {
      const li = document.createElement('li');
      li.textContent = d.code + ': ' + d.message;
      ul.append(li);
    }
    dSec.append(dLbl, ul);
    body.append(dSec);
  }

  const actions = $('card-drawer-actions');
  actions.replaceChildren();
  const copyStart = document.createElement('button');
  copyStart.type = 'button';
  copyStart.className = 'btn-secondary';
  copyStart.textContent = 'Copy /grind:start';
  copyStart.addEventListener('click', () => { void copyText('/grind:start ' + card.id); });
  actions.append(copyStart);

  if (card.roadmap) {
    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'btn-secondary';
    rmBtn.textContent = 'Open Roadmap';
    rmBtn.addEventListener('click', () => { void openTargetInEditor(card.id, 'roadmap'); });
    actions.append(rmBtn);
  }

  const openEditorBtn = document.createElement('button');
  openEditorBtn.type = 'button';
  openEditorBtn.className = 'btn-primary';
  openEditorBtn.textContent = 'Open in ' + ($('editor').value === 'vscode' ? 'VS Code' : 'WebStorm');
  openEditorBtn.addEventListener('click', () => { void openTargetInEditor(card.id, 'init'); });
  actions.append(openEditorBtn);
}

function openCardDrawer(cardId) {
  const card = getCard(cardId);
  if (!card) return;
  ui.activeCardId = cardId;
  renderCardDrawer(card);
  const drawer = $('card-drawer');
  if (!drawer.open) drawer.showModal();
}

function renderMemoryDrawer(mem) {
  const meta = $('memory-drawer-meta');
  meta.replaceChildren();
  const idTag = document.createElement('span');
  idTag.className = 'chip chip-memory';
  idTag.textContent = '◈ ' + mem.id;
  const pathTag = document.createElement('span');
  pathTag.className = 'shape-tag';
  pathTag.textContent = 'memories/' + mem.id + '.md';
  meta.append(idTag, pathTag);

  $('memory-drawer-title').textContent = mem.title;

  const body = $('memory-drawer-body');
  body.replaceChildren();

  const blSec = document.createElement('div');
  blSec.className = 'drawer-section';
  const bl = mem.linkedInits || [];
  const blLbl = document.createElement('span');
  blLbl.className = 'micro-label';
  blLbl.textContent = 'Linked inits (' + bl.length + ' computed backlinks)';
  const blRow = document.createElement('div');
  blRow.className = 'chip-row';
  if (!bl.length) {
    const none = document.createElement('span');
    none.className = 'shape-tag';
    none.textContent = 'No inits currently reference this memory.';
    blRow.append(none);
  } else {
    for (const c of bl) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'backlink-chip';
      b.textContent = c.title;
      b.addEventListener('click', async () => {
        await closeDialogAnimated($('memory-drawer'));
        openCardDrawer(c.id);
      });
      blRow.append(b);
    }
  }
  blSec.append(blLbl, blRow);
  body.append(blSec);

  const relSec = document.createElement('div');
  relSec.className = 'drawer-section';
  const relIds = mem.connectedMemories || [];
  const relLbl = document.createElement('span');
  relLbl.className = 'micro-label';
  relLbl.textContent = 'Connected memories';
  const relRow = document.createElement('div');
  relRow.className = 'chip-row';
  if (!relIds.length) {
    const none = document.createElement('span');
    none.className = 'shape-tag';
    none.textContent = 'No connected memories yet.';
    relRow.append(none);
  } else {
    for (const rid of relIds) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip chip-memory';
      b.textContent = '↔ ' + rid;
      b.addEventListener('click', () => openMemoryDrawer(rid));
      relRow.append(b);
    }
  }
  relSec.append(relLbl, relRow);
  body.append(relSec);

  const contentSec = document.createElement('div');
  contentSec.className = 'drawer-section';
  const contentLbl = document.createElement('span');
  contentLbl.className = 'micro-label';
  contentLbl.textContent = 'Memory content';
  const contentP = document.createElement('p');
  contentP.className = 'memory-summary';
  contentP.textContent = (mem.body || mem.summary || '').trim();
  contentSec.append(contentLbl, contentP);
  body.append(contentSec);

  const actions = $('memory-drawer-actions');
  actions.replaceChildren();
  const copyCmd = document.createElement('button');
  copyCmd.type = 'button';
  copyCmd.className = 'btn-secondary';
  copyCmd.textContent = 'Copy grind memory show';
  copyCmd.addEventListener('click', () => { void copyText('grind memory show ' + mem.id); });

  const openEditorBtn = document.createElement('button');
  openEditorBtn.type = 'button';
  openEditorBtn.className = 'btn-primary';
  openEditorBtn.textContent = 'Open in ' + ($('editor').value === 'vscode' ? 'VS Code' : 'WebStorm');
  openEditorBtn.addEventListener('click', () => { void openTargetInEditor(mem.id, 'memory'); });

  actions.append(copyCmd, openEditorBtn);
}

function openMemoryDrawer(memoryId) {
  const mem = getMemory(memoryId);
  if (!mem) {
    setError('Memory "' + memoryId + '" was not found under memories/.');
    return;
  }
  ui.activeMemoryId = memoryId;
  renderMemoryDrawer(mem);
  const drawer = $('memory-drawer');
  if (!drawer.open) drawer.showModal();
}

function switchView(view) {
  ui.view = view;
  const isInits = view === 'inits';
  $('tab-inits').setAttribute('aria-selected', String(isInits));
  $('tab-memories').setAttribute('aria-selected', String(!isInits));
  $('panel-inits').classList.toggle('hidden', !isInits);
  $('panel-memories').classList.toggle('hidden', isInits);
  $('search').placeholder = isInits ? 'Filter inits…' : 'Search memories & linked inits…';
  if (ui.data) renderInits();
}

$('tab-inits').addEventListener('click', () => switchView('inits'));
$('tab-memories').addEventListener('click', () => switchView('memories'));
$('archived-toggle').addEventListener('click', () => { ui.archived = !ui.archived; renderInits(); });
$('search').addEventListener('input', (e) => { ui.query = e.target.value; if (ui.data) render(); });
$('refresh').addEventListener('click', () => { void refresh(); });

function render() {
  if (!ui.data) return;
  $('workspace').textContent = ui.data.workspace;
  renderScopeFilters();
  renderInits();
  renderMemoriesTable();
}

async function refresh() {
  $('refresh').disabled = true;
  setError('');
  try {
    const response = await fetch('api');
    if (!response.ok) throw new Error('Could not read workspace (' + response.status + ')');
    ui.data = await response.json();
    render();
  } catch (err) {
    setError(err.message);
  } finally {
    $('refresh').disabled = false;
  }
}

void refresh();
`;
//# sourceMappingURL=dashboard-view.js.map