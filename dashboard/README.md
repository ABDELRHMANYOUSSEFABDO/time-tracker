# Dashboard — Admin web app

React 19 · Vite 8 · TypeScript · Tailwind CSS 4 · TanStack Query · Supabase Auth & Realtime

## Setup

```bash
cp .env.example .env     # VITE_API_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
npm install
npm run dev              # http://localhost:5173
```

Sign in with `admin@timetracker.test` / `Admin123!`. Employee accounts are signed out straight away, with a message that the dashboard is for admins and managers only.

## Pages

- **Dashboard:** KPI cards (clocked in now, hours this week, overtime, late arrivals today), a **live "who is clocked in" board** fed by Supabase Realtime on `time_entries` (bonus), and an approval queue.
- **Live floor:** a Gantt chart of the day, one row per employee. It shows the planned shift (dashed), the time actually worked (orange), breaks (amber), overtime (ink) and lateness, with a moving "now" line and status filters. Supabase Realtime keeps it current. Arrows move to other days.
- **Time entries:** filter by employee, status and date range. The filters live in the URL, so a view can be shared. Correct an entry with a required note in an accessible dialog, or approve it optimistically. Checkboxes allow **bulk approval** in a single request, and the page has **keyboard shortcuts**: J/K to move, X to select, A to approve, ⇧A to approve the selection, C to correct, ? for help. Late, overtime and short-break flags are shown on each row.
- **Shifts:** a weekly planner (employees × days). Click an empty cell to add a shift, or a shift to edit or cancel it. Overnight shifts are supported, and overlapping shifts are rejected by the API.
- **Reports:** presets or a custom range, grouped by day, week or month, filterable by employee. Shows hours, overtime and late arrivals in a stacked bar chart (hand-built SVG with tooltips), a per-employee table and the full period × employee table, plus **CSV export**. Each export is also archived to Supabase Storage.

The layout has a sidebar and is responsive: on tablets the sidebar becomes an off-canvas menu. It also has loading skeletons, toasts for every action, and dark/light mode. Each page is code-split, so it only loads when first visited.

```bash
npm run build   # typecheck + production build
```
