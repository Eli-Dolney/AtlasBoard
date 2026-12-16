# Atlas — a little space for everything

> The project lives at github.com/Eli-Dolney/AtlasBoard and the npm package is still `atlas-boards`; the app itself is simply **Atlas**.

## Personal workspace

The personal app now brings together Today, Inbox & Ideas, Projects, Tasks, Calendar, Journal, Focus, and visual Boards. Notes, docs, habits, and other existing tools remain in the collapsible Library.

- **Tonight → tomorrow:** open Journal → Daily journal, choose Nightly Review, and create an entry. Write freely, capture linked tasks or ideas, and choose up to three priorities for tomorrow. Today uses those same tasks. Unfinished priorities are offered for review, never carried forward automatically.
- **Journals:** Dream journal, Daily journal, and Random & whatever are included. Add or rename journals, edit templates, browse dated entries, and search your writing. Templates are copied into new entries, preserving past entries.
- **Ideas and projects:** capture without a deadline. Turn an idea into a task or project while retaining the original notes. Projects collect task lists, notes, and mind maps. Categories and comma-separated tags organize your content.
- **Task workflows:** select a list, open List settings, and customize its stages. Each stage maps to To do, In progress, Blocked, or Done. Tasks can have subtasks and appear in lists, boards, daily priorities, and calendars without duplication.
- **Weekly review:** a page that closes one week and opens the next. Looking back shows tasks finished (Atlas now records when a task was completed), focus minutes, habit check-ins, events, and journal entries. Carry over lists open tasks that were due or planned by the end of the week with one-tap choices: Next week (same weekday, schedule shifted), Someday (dates cleared), or Let go (archive). Next week holds an intention, a Top 3 for the week, a quick add, and a Mon–Sun agenda of events and tasks. Write the review creates a journal entry prefilled with the numbers, finished items, carry-over, and plan, once per week.
- **Outline mode for mind maps:** press **Outline** on a board to edit the map as an indented list. Enter adds a line, Tab and Shift+Tab indent and outdent, Alt+↑↓ reorder, and Backspace on an empty line removes it; the map updates as you type, keeping colors, links, and positions of existing nodes. Paste any indented list (bullets, numbers, or Markdown headings), import `.md` or `.opml` files, and export the map as Markdown or OPML from the panel or the File menu. The Markdown archive now includes an OPML file per map.
- **Saved views:** on Tasks and on every Table, open **Filter · Sort · Group** to combine rules on any property (status, priority, list, category, labels, tags, due date with relative dates like "end of this week", estimates, checklists, or any table column). Group a list to get sections, or group the task board by priority, label, list, category, or due-date bucket and drag cards between columns to assign that value. Save the result as a named view, update or rename it later, and Atlas reopens the last one you used.
- **Boards that feel like Trello:** drag cards by their grip to reorder within a column or move across stages (keyboard: focus the grip, Space, arrows). Cards show colored labels, due badges, checklist progress, subtask counts, and a ↻ for repeating tasks. Open a card for labels (shared per workspace, rename or recolor them), a checklist, and a Repeat setting; finishing a repeating task leaves it done and creates the next copy with the following due date. Archive finished cards one at a time or with **Archive done**; archived tasks stay out of Today, Calendar, and Focus until restored.
- **Calendar:** task deadlines and scheduled work blocks appear separately. Dragging unscheduled work schedules a block without inventing a deadline. Existing events and recurrence remain available.
- **Deep work:** choose a task in Focus, set a work or break duration, and start. The clock survives navigation and reload, uses elapsed time, and pauses between work/break sessions. Ending early saves only the time spent. Track your daily goal, last seven days, task totals, and session history. A closed app cannot display a completion alert; reopening reconciles the elapsed session.
- **Storage:** everything in personal mode stays on the current device and browser/origin unless you turn on sync (below). External calendars do not sync. Settings → Data & Backup exports all planner and focus data. Previous-version backups are supported; restoration preserves an undo backup first.
- **Workspaces:** the switcher under the Atlas logo creates and switches between separate spaces (for example Home and Work), each with its own maps, tasks, notes, docs, categories, journals, and category filter. Settings → Workspaces renames, recolors, or deletes a space (a rescue copy is made first; the last one cannot be deleted). Backups, exports, and sync always cover every workspace.
- **Sync through your own server:** when Atlas is opened from a self-hosted Atlas server, Settings → Data & Backup → **Sync between your devices → Through this Atlas server** syncs the personal planner for the signed-in account. The same mirror document described below is shared with the server as `personal:<user id>` over the live connection boards use, so only changes travel and edits arrive in real time; files go through `/api/personal/attachments`. This is the option that works on iPhone. Steps are in [PUBLIC-SHARING.md](PUBLIC-SHARING.md#sync-your-own-planner-between-iphone-pc-and-mac).
- **Sync between devices, no account:** Settings → Data & Backup → **Sync between your devices** lets you pick a folder that iCloud Drive, Dropbox, Syncthing, or a shared drive already keeps in sync (desktop app, or Chrome/Edge via the folder picker). Atlas mirrors its database into a Yjs document (one shared map per table, last write wins per field), keeps that document locally, and each device writes only its own snapshot file under `devices/` while merging the others' snapshots, so two devices never fight over one file and edits from both sides are kept. Images travel as files under `attachments/`. The header pill shows "Synced across devices" and Settings lists the other devices seen. Browsers ask for folder permission again each session; the Settings card offers Reconnect. Turning sync off forgets the document so nothing deleted meanwhile can come back later.
- **Keeping data safe:** Atlas asks the browser for persistent storage so local data is not evicted, and Settings → Data & Backup shows whether that protection was granted. The desktop app writes a complete JSON backup to `~/Documents/Atlas Backups` twice a day (newest 14 kept; folder is changeable). **Export as Markdown & CSV** bundles documents, notes, journals, ideas, projects, task lists, and mind-map outlines as Markdown plus tables as CSV, and each document, note, and table also has its own download button.

Validation: `npm test`, `npm run lint`, `npm run type-check`, and `npm run build`. `npm run test:smoke` drives the real app in Chrome (Playwright) through creating a task, writing a document, editing a mind map outline, and reloading to check everything persists; it starts its own Vite server on port 5199. With the local development server running, `node scripts/verify-planner.mjs` checks the connected workflow in an isolated Chrome profile and saves screenshots under `/tmp/atlas-planner-qa`. Set `ATLAS_PLANNER_URL` to test a different preview URL.

## Optional shared projects

Atlas now includes an invite-only, self-hosted server for live shared boards, tasks, and calendars. Personal planning remains local. Start with the [MacBook setup guide](SHARED-MACBOOK.md); Docker Desktop runs everything at `http://localhost:8080`. For a link your friends can open, follow the [public sharing guide](PUBLIC-SHARING.md). Shared planning includes named task lists, status columns, and month/agenda calendars. The hosted GitHub Pages demo remains local-only.


[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-6366f1)](https://eli-dolney.github.io/AtlasBoard/)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)](https://reactjs.org/)

> **Free, privacy-first mind mapping + planner** — tasks, calendar, Kanban, habits, goals, notes, and docs. Personal mode stays in your browser. Optional self-hosted shared projects add accounts and live collaboration.

**[Try the live demo](https://eli-dolney.github.io/AtlasBoard/)** · **[Run locally](#-quick-start)** · MIT licensed

**[Open and install Atlas](https://eli-dolney.github.io/AtlasBoard/)** — no Terminal required.

## 🚀 Overview

Atlas is a local-first productivity workspace that combines the best of mind mapping, note-taking, task management, and knowledge organization. Built for privacy-conscious users who want professional-grade tools without cloud dependencies.

### Safe family trial

The Home dashboard can be tested without connecting to or changing an existing calendar or task app. **Settings → Data & Backup** can download a complete shareable copy, creates a browser rescue point before any restore, and downloads a rescue copy before the workspace is cleared. A family member can restore a shared copy in their own browser; these copies remain independent; use shared projects for live collaboration.

**🔒 100% Local** • **⚡ Lightning Fast** • **🎨 Beautiful UI** • **🔍 Global Search** • **📝 Rich Notes**

## ✨ Key Features

### 🏠 **Dashboard Home**
- **Unified workspace** with quick access to all features
- **Quick stats** showing active tasks, boards, and productivity metrics
- **Recent activity** feed across all sections
- **Section cards** for quick navigation to Mind Maps, Tasks, Tables, and more
- **One-click access** to start focus sessions and view daily habits

### 🧠 **Advanced Mind Mapping**
- **Interactive canvas** with drag-and-drop nodes and connections
- **Rich node types**: Editable nodes, sticky notes, checklists, Kanban boards, timelines, decision matrices
- **Wikilinks & backlinks** - Create `[[Node Title]]` connections
- **Focus/Hoist mode** - Drill down into subtrees
- **Auto-layout algorithms** - Radial and hierarchical arrangements
- **Shape variations** - Rectangles, circles, ellipses, diamonds, rounded corners

### 📋 **Task Management**
- **Kanban boards** with drag-and-drop columns
- **Gantt/Timeline view** for project planning with task dependencies
- **Calendar integration** with month, week, and day views
- **Task priorities** and due dates
- **Task linking** to boards and notes

### 📊 **Data Management**
- **Tables/Spreadsheets** with customizable columns and data types
- **Relations and rollups** - A Relation column links rows to another table (one or many); click + in a cell to pick rows. A Rollup column counts the linked rows or sums, averages, or takes the min/max of one of their columns, or counts checked boxes. Both show in the table, in gallery cards, in filters and grouping, and in CSV exports; deleting a row removes it from every relation that pointed at it
- **Gallery view** - Card-based visualization of table data
- **Tags and categories** for organization
- **Export/Import** - JSON backup and restore
- **Full-text search** across all tables

### 🍅 **Focus & Productivity**
- **Pomodoro Timer** - Customizable work/break sessions (15-60 min work, 5-30 min breaks)
- **Focus sessions tracking** with daily, weekly, and monthly statistics
- **Task integration** - Link timer to specific tasks
- **Audio notifications** for session completion
- **Session history** and progress tracking

### 🔥 **Habit Tracking**
- **Daily habits checklist** with time-of-day groupings (Morning, Afternoon, Evening, Anytime)
- **Streak tracking** with visual calendar (GitHub-style contribution graph)
- **Habit logs** with completion history
- **Carry-forward** uncompleted habits to next day
- **Daily reset** and progress visualization

### 🎯 **Goals & Milestones**
- **Goal setting** with target dates and categories (Personal, Work, Health, Learning, Finance)
- **Milestone tracking** with progress indicators
- **Goal status** management (Active, Completed, Paused)
- **Visual progress bars** and completion tracking
- **Milestone celebrations** and achievement tracking

### 📝 **Notes & Documentation**
- **Standalone Notes** - Rich text notes with tags, categories, and search
- **Docs/Wiki System** - Nested page hierarchy with Markdown support
- **Block editor** (TipTap): type `/` for headings, lists, to-dos, quotes, code, dividers, tables, images, callouts, and toggles; drag blocks by the handle that appears on hover
- **Tables** with header rows, add/remove rows and columns, merge and split cells
- **Images** pasted, dropped, or picked from disk are stored on this device alongside your notes (phone photos are shrunk to 1800px)
- **Callouts** with a clickable emoji and **toggles** that collapse their content
- **`[[` autocomplete** for linking documents and notes, with Cmd/Ctrl-click to open or create the page
- **Rich text editor** (TipTap) with syntax highlighting
- **Code blocks** with language detection (JavaScript, Python, HTML, CSS, etc.)
- **Task lists** and checklists within notes
- **Text formatting** - Bold, italic, underline, colors, highlights
- **Wikilinks** - Create `[[Page Title]]` connections between docs
- **Backlinks** - See all pages linking to current page
- **Favorites** - Star important pages for quick access
- **Auto-generated table of contents** for long documents

### 📅 **Calendar**
- **Full calendar views** - Month, week, and day views
- **Task integration** - See all tasks with due dates
- **Drag-and-drop scheduling** - Move tasks between dates
- **Event management** - Create and manage calendar events
- **Today indicator** and date navigation

### 🔍 **Global Search**
- **Instant full-text search** across all content (boards, tasks, notes, docs, nodes)
- **Fuzzy matching** with relevance scoring
- **Keyboard shortcut** (Ctrl/Cmd + K)
- **Direct navigation** to found items
- **Search filters** by content type

### 🎨 **Professional Templates**
- **10+ Ready-to-use templates** for different use cases:
  - Academic Hub, Business Framework, Project Management
  - Knowledge Base, Personal Productivity, Decision Making
  - SWOT Analysis, Timeline Planning, Goal Achievement
- **Template gallery** with categories and previews
- **Custom templates** - Save your own board layouts

### 🔗 **Graph View**
- **Visual knowledge graph** showing all connections
- **Node relationships** across boards, tasks, notes, and docs
- **Interactive exploration** of your workspace

## Technical Stack

- **Frontend**: React 19 + TypeScript + Vite 7
- **Styling**: Tailwind CSS 4 + PostCSS design system
- **Canvas**: React Flow 11 (mind mapping)
- **Rich Text**: TipTap 2 (notes & docs)
- **Database**: Dexie 4 (IndexedDB, 100% local)
- **Search**: MiniSearch (full-text, offline)
- **State**: React hooks + Dexie `useLiveQuery` + custom events

## Quick Start

### Install the app on a Mac (easiest)

1. Open [Atlas](https://eli-dolney.github.io/AtlasBoard/) in Google Chrome.
2. Click **Install app** inside Atlas. If the button is not visible, click Chrome's install icon at the right side of the address bar.
3. Confirm **Install**. Atlas is added to Applications and can be kept in the Dock like a normal app.

Updates keep the app's local data. Use **Settings → Data & Backup → Download / share copy** before moving to another computer or changing browsers.

### Option A: Use instantly (no install)

Open the **[live demo](https://eli-dolney.github.io/AtlasBoard/)** in your browser. Data is saved in that browser only (IndexedDB). Use **Settings → Export** to back up your workspace.

### Option B: Run locally (recommended for daily use)

**Prerequisites:** Node.js 18+ and npm

To download without Git, open the [AtlasBoard repository](https://github.com/Eli-Dolney/AtlasBoard), choose **Code → Download ZIP**, unzip it, then use the Mac launcher below. Do not double-click the top-level `index.html`; it is a source file, not the finished app.

```bash
git clone https://github.com/Eli-Dolney/AtlasBoard.git
cd AtlasBoard
npm install
npm run dev
```

Open **http://localhost:5173** — your planner, calendar, tasks, and mind maps persist across sessions at this URL.

### Mac one-click launcher

Double-click [`scripts/start-atlas.command`](scripts/start-atlas.command) in Finder. It installs dependencies on first run, starts the dev server, and opens the dashboard. Drag it to your Dock or add it to **Login Items** for daily use.

> **Important:** Local data is tied to `http://localhost:5173`. The live demo and local app use separate storage. Use **Export/Import** in Settings to move data between them.

### Build for production

```bash
npm run build
npm run preview
```

GitHub Pages deploys automatically on push to `main` or `master` (see [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)).

### Desktop app: build, sync, and backup check

`npm run desktop:build` builds the app with `DESKTOP_APP=true` and packages it with electron-builder into `release/` (`Atlas-<version>-arm64.dmg`/`.zip` and the x64 pair; the unpacked app is `release/mac-arm64/Atlas.app`). Code signing is skipped when no Developer ID is installed, which only matters for distribution.

`npm run test:desktop` then drives the packaged app with Playwright and records what the sync and backup features actually do (it is skipped by the ordinary `npm run test:smoke`, which has no packaged app). The spec is [`e2e/desktop-sync.spec.ts`](e2e/desktop-sync.spec.ts); it needs Chrome installed for the last step. What it does, in order:

1. Launches `Atlas.app` as-is and checks the window and document title are "Atlas", Settings → About shows the `package.json` version, and `app.getPath('userData')` is the legacy `~/Library/Application Support/Atlas Home` folder when that exists and no `Atlas` folder does (otherwise `Atlas`).
2. Starts two copies of the packaged app on throwaway profiles (`--user-data-dir=…`, which the main process now respects instead of redirecting to "Atlas Home"), each with `atlas-desktop-settings.json` pointing backups at a temp folder. Only the native folder dialog is replaced; both copies connect through Settings → **Choose a synced folder…** to the same temp folder.
3. A task made on A appears on B (under `devices/<id>.ysnap` plus `<id>.json`), a task made on B appears on A, and A lists B as a peer.
4. Both copies change the same task's title inside the 2.5 s push window. They converge on one of the two titles, no other row is lost, and a later edit on B wins on A (last writer wins per field).
5. An image added to a doc on A (toolbar → Image from this device) lands as `attachments/<id>.png`, is stored on B with the same bytes, and renders in the doc on B.
6. The scheduled backup (20 s after launch when the profile has none) writes `atlas-backup-YYYY-MM-DD-HHMM.json` to the configured folder; it is a Dexie export that contains the synced tasks. Settings shows "Last backup …" and **Back up now** works.
7. A plain Chrome tab given the same folder (as a dropped directory handle, which the File System Access API can only read) imports both copies' rows. Writing from a browser needs the real permission prompt, so that half of the browser path is not automated.

Result on 2026-10-17 (macOS, Electron 44, app 1.1.1): every step passed. Two defects turned up and were fixed along the way: the main process ignored an explicit `--user-data-dir` whenever the legacy profile folder existed, and the Dexie ⇄ Yjs mirror used one global "applying remote" flag, so a local write that landed while another device's row was being written back was silently dropped from the shared document until the next restart (now the mirror skips only the exact rows it is writing back; see the "keeps a local write made while a remote row is being written back" test). Harmless console noise seen on launch: `file:///api/setup` (the shared-projects probe) fails in the packaged app, and a doc preview logs `ERR_UNKNOWN_URL_SCHEME` for `atlas-attachment:` sources before the image node view swaps in the blob URL.

## 🎯 Quick Start Guide

See [USAGE.md](USAGE.md) for comprehensive documentation.

### Getting Started

1. **Start the app**: Run `npm run dev` and open http://localhost:5173
2. **Dashboard**: The home page shows quick stats and access to all features
3. **Navigation**: Use the sidebar to switch between different sections
4. **Search**: Press `Ctrl/Cmd + K` to search across all content

### Keyboard Shortcuts

| Action | Shortcut | Description |
|--------|----------|-------------|
| Global Search | **Ctrl/Cmd + K** | Open global search dialog |
| Settings | **Ctrl/Cmd + ,** | Open settings modal |
| New Board | **Ctrl/Cmd + B** | Create new mind map board |
| Add Child Node | **Tab** | Create child node below selection |
| Add Sibling Node | **Enter** | Create sibling node next to selection |
| Delete | **Backspace/Delete** | Remove selected nodes/edges |
| Undo | **Ctrl/Cmd + Z** | Undo last action |
| Redo | **Ctrl/Cmd + Shift + Z** | Redo last undone action |
| Quick Create | **Q** | Open quick creation palette |

## 📁 Project Structure

```
src/
├── components/          # Reusable UI components
│   ├── CommandMenu.tsx      # Global command palette
│   ├── SearchDialog.tsx     # Global search interface
│   ├── SettingsModal.tsx    # Settings and data management
│   ├── PomodoroTimer.tsx    # Focus timer widget
│   ├── RichTextEditor.tsx   # Rich text editor component
│   ├── TaskDetailModal.tsx  # Task detail view
│   └── WelcomeScreen.tsx    # First-time user welcome
├── features/
│   ├── dashboard/      # Dashboard home page
│   │   ├── DashboardPage.tsx
│   │   └── DashboardCard.tsx
│   ├── boards/         # Mind mapping canvas
│   │   ├── BoardCanvas.tsx    # Canvas: state, callbacks, React Flow
│   │   ├── BoardMenus.tsx     # Top bar and Insert/Templates/File/Edit/Layout/Help menus
│   │   ├── BoardInspector.tsx # Right panel: node properties and knowledge links
│   │   ├── BoardLeftbar.tsx   # Zoom, view toggles, alignment
│   │   ├── OutlinePanel.tsx   # Outline mode editor
│   │   ├── useBoardDocument.ts / useBoardHistory.ts  # Load, autosave, undo/redo
│   │   ├── boardLayouts.ts / boardTypes.ts           # Pure layouts and shared types
│   │   ├── EditableNode.tsx   # Editable text nodes
│   │   ├── NoteNode.tsx       # Rich text note nodes
│   │   ├── ChecklistNode.tsx  # Checklist nodes
│   │   ├── KanbanNode.tsx     # Kanban board nodes
│   │   ├── TimelineNode.tsx   # Timeline nodes
│   │   ├── MatrixNode.tsx     # Decision matrix nodes
│   │   ├── LabeledEdge.tsx    # Edge labels
│   │   └── QuickPalette.tsx   # Quick creation menu
│   ├── tasks/          # Task management
│   │   ├── TasksPage.tsx      # Tasks overview
│   │   ├── Kanban.tsx         # Kanban board component
│   │   └── GanttView.tsx      # Gantt chart timeline view
│   ├── tables/         # Spreadsheet functionality
│   │   ├── TablesView.tsx     # Table/grid component
│   │   └── GalleryView.tsx    # Card-based gallery view
│   ├── notes/          # Standalone notes
│   │   └── NotesPage.tsx
│   ├── docs/           # Docs/Wiki system
│   │   └── DocsPage.tsx
│   ├── calendar/       # Calendar views
│   │   └── CalendarPage.tsx
│   ├── focus/          # Focus sessions
│   │   └── FocusPage.tsx
│   ├── habits/         # Habit tracking
│   │   ├── HabitsPage.tsx
│   │   ├── DailyHabitsWidget.tsx
│   │   └── StreakCalendar.tsx
│   ├── goals/          # Goals and milestones
│   │   └── GoalsPage.tsx
│   ├── graph/          # Knowledge graph view
│   │   └── GraphPage.tsx
│   └── templates/      # Template gallery
│       └── TemplatesPage.tsx
└── lib/               # Core utilities
    ├── db.ts          # IndexedDB schema (Dexie)
    ├── search.ts      # Full-text search service
    ├── links.ts       # Wikilink parsing utilities
    ├── events.ts      # Event system for inter-component communication
    ├── autosave.ts    # Auto-save functionality
    └── reminders.ts   # Reminder system
```

## 🔒 Privacy & Security

- **Zero servers** - All data stays on your device
- **IndexedDB storage** - Browser-native database
- **No tracking** - No analytics or telemetry
- **Local file handling** - Export/import your own data
- **Full data ownership** - You control everything

## Deployment

### GitHub Pages (included)

Push to `main` and GitHub Actions builds with `GITHUB_PAGES=true` and deploys to Pages. The app uses hash routing (`#/dashboard`, `#/mind`, etc.) so deep links work without server config.

Items live in the address too, so links can be bookmarked or shared between devices: `#/docs/<id>`, `#/tasks/<id>` (opens the task), `#/tasks/list/<listId>`, `#/notes/<id>`, `#/calendar/<eventId>`, `#/mind/<boardId>`, `#/mind/<boardId>/node/<nodeId>` (centres a node), and `#/mind/<boardId>/template/<templateId>` (applies a template to that map once).

For other static hosts, run `npm run build` and upload `dist/`. Set `GITHUB_PAGES=true` when building if hosting under a subpath (see [`vite.config.ts`](vite.config.ts)).

## 🤝 Contributing

1. **Fork** the repository
2. **Create** a feature branch (`git checkout -b feature/amazing-feature`)
3. **Commit** your changes (`git commit -m 'Add amazing feature'`)
4. **Push** to the branch (`git push origin feature/amazing-feature`)
5. **Open** a Pull Request

### Development Guidelines

- Run `npm run lint` before submitting PRs
- Follow existing TypeScript patterns
- Add tests for new features
- Update documentation for UI changes

## 📜 License

**MIT License** - See [LICENSE](LICENSE) file for details.

Built with ❤️ for privacy-focused productivity enthusiasts.

---

**Atlas** - Your complete local productivity ecosystem. No servers, no subscriptions, no compromises. 🚀
