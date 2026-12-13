# MaxCut Desktop — Cutlist & Sheet Layout Optimizer

[![Latest Windows Release](https://img.shields.io/github/v/release/leoivardomondi/maxcut-app?label=Download%20Windows%20Installer&color=0078d7&style=for-the-badge)](https://github.com/leoivardomondi/maxcut-app/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20(x64)-0078d7?style=for-the-badge)](https://github.com/leoivardomondi/maxcut-app/releases/latest)

A fast, offline-first Windows desktop & web sheet-goods cutting optimizer built for cabinetmakers, joinery workshops, and board-cutting factories — combining the familiar **MaxCut** workflow with a modern high-speed optimization engine, exact A4 21-up peel-off sticker label printing, and a native **Odoo Online (v19/v20)** ERP integration addon.

---

## Download & Install (Windows)

Anyone can download the latest Windows installer directly from GitHub Releases:

1. Open the **[Latest Release page](https://github.com/leoivardomondi/maxcut-app/releases/latest)**.
2. Download **`MaxCut-Setup-<version>.exe`** (and optional `.sha256` checksum).
3. Run the installer — it installs the standalone native Windows desktop app with the beveled MaxCut icon and Start Menu / Desktop shortcuts.
4. Works **100% offline** after installation (no browser tabs, no local server setup, no subscription lock-in).
5. **Automatic Update Reminders & 1-Click Launcher Updates:** MaxCut checks GitHub Releases quietly in the background and shows an in-app **Update Available** popup when a newer version is out. Clicking **Update via Launcher** (or opening **MaxCut Launcher (Updates)** from the Start Menu) downloads the latest installer, verifies its SHA-256 checksum, installs into a versioned folder (with 1-click rollback), and relaunches MaxCut automatically.

> **Note:** On Windows 10/11, the lightweight (~4.7 MB) installer uses the built-in Microsoft Edge WebView2 Runtime. For air-gapped PCs without Edge/WebView2, see [Building an Offline Installer](#building-the-windows-installer).

---

## Why Choose This Repo (Key Advantages)

| Advantage | What It Means for Your Workshop |
| :--- | :--- |
| **2.3×–3.7× Faster Optimization (Zero Quality Loss)** | 64-sheet production jobs optimize in **~5.4 seconds** instead of 12+ seconds using a flat TypedArray 1D strip DP, geometry deduplication, and Web Worker execution — without sacrificing a single sheet of yield. |
| **100% Offline Native Desktop App** | Ships as a lightweight native Windows executable (`MaxCut.exe`) via WebView2 with zero cloud dependency for day-to-day cutting, costing, and printing. |
| **Native Odoo Online v19/v20 Addon** | Eliminates manual re-typing between MaxCut and Odoo: create structured quotations, auto-provision missing boards + cutting services + BoMs, audit quantities against draft SOs or confirmed POs, and post text + A4 PDF Job Summaries straight to the order chatter. |
| **Exact A4 21-Up Peel-Off Sticker Labels** | Calibrated to standard A4 21-up sticker sheets (`63.5 × 38.1 mm`, `15.15 mm` top/bottom margins, `7.25 mm` left/right margins, `0 mm` row gap, `2.5 mm` column gap) with accurate edging edge indicators. |
| **Authentic, Keyboard-First MaxCut UX** | Familiar ribbon, menus, shortcuts (`Ctrl+F` search in Input Items, `Ctrl+1..4` tab switching, single-Enter field progression in Add Panel, responsive sizing across 14" laptops and large monitors). |
| **Full `.mc3` Project Compatibility** | Open, edit, optimize, and export standard MaxCut `.mc3` XML project files alongside CSV/Excel cutlists and DXF CNC exports. |
| **Smart Staleness Detection** | Automatically detects when panel dimensions, quantities, kerf, trim, or layout settings change (`Re-Optimization Required` overlay) while ignoring non-layout actions like Odoo syncing, customer linking, or display tweaks. |

---

## Complete Feature Overview

### 1. Sheet Cutting & Guillotine Optimization Engine
- **Guillotine & Multi-Stage Cutting:** Configurable cut modes (Normal, Multi-Stage with configurable stage levels, Length-first / Width-first, and wastage placement).
- **Exact & Heuristic Hybrid Solver:** Uses HiGHS WebAssembly ILP (`highs`) + multi-start guillotine heuristics running in a dedicated background Web Worker so the UI stays responsive.
- **Grain Direction & Grain Matching:** Respects sheet grain (`hasGrain`), per-panel rotation locks, and multi-panel **Grain Match Groups** (strip & position layout with kerf spacing).
- **Sheet Trim, Saw Kerf & Sub-Sizes:** Per-material or global saw kerf, 4-sided sheet trim, reusable offcut thresholds, and multi-stock sheet sub-sizes (`last_sheet_only` or `minimize_wastage`).
- **Layout Locking & Manual Overrides:** Lock individual sheets, compare against reference layouts, zoom/pan/rotate/flip sheet diagrams, and inspect per-sheet wastage and cut length.

### 2. Fast Input Items & Material Management
- **Keyboard-Driven Panel Entry:** Auto-completing material selectors where pressing `Enter` advances immediately through dimensions, edging, holes, and grooves without double-Enter friction.
- **Edging All Round & Per-Edge Controls:** Quick one-click "Edged All Round" material picker, 4-edge thickness deduction (`subtractEdgingFromCutSize`), and corner-accurate edging rendering.
- **Built-In `Ctrl+F` Search Bar & Real Horizontal Scrollbar:** Instant filtering/jumping across large 300+ item cutlists with sticky column headers.
- **Mass Changes & Change Materials:** Bulk-replace sheet or edging materials across all or selected panels (sorted Sheet-first, then Edging).
- **Groups, Hardware & Labour:** Hierarchical item groups with multipliers and enable/disable toggles, plus standalone edging, hardware, and labour items.
- **Full Material Library:** Manage Sheet Materials, Edging Rolls, Hardware, Labour, and reusable Cabinet/Library Templates with CSV import/export.

### 3. Machining: Grooving & Holes
- **Standard Holes & Grooves:** Per-panel hole and groove specifications with configurable defaults (`Item Defaults`).
- **Name-Tag Auto-Grooving (`GROOVE L` / `Groove W`):** When enabled in the Odoo Addon, panels containing `GROOVE L` or `Groove W` in their name automatically calculate groove length along the panel length or width without double-counting standard grooves.
- **Totals Everywhere:** Total grooving length (m), groove count, and total hole count appear in the Job Summary PDF, Optimized Sheets sidebar, and Odoo quotation lines.

### 4. Reports, Printing & 21-Up Labels
- **Complete Report Suite:** Current Layout, Job Layout, Job Layout Simplified, Cutting List, Cutting List (Expanded vs Final Sizes), Cutting List With Holes and Grooving, Edging Item List, Hardware Item List, Input Item List, Job Summary, Job Resources Summary, Job Notes, and Invoice.
- **Exact A4 Pagination:** Pixel-accurate A4 (`296 mm`) pagination with `Page X of Y` footers and zero orphaned totals.
- **21-Up Peel-Off Sticker Labels:** Precision-aligned 3×7 A4 label grid (`63.5 × 38.1 mm`) showing panel name, dimensions, material, grain, and edging sides.
- **Customizable Fonts & Layout Settings:** Sequential step-1 font sizes (`1`–`100`), custom colors, diagram/report labelling modes, and print settings.

### 5. Native Odoo Online (v19 / v20) Integration Addon
Designed specifically for board-cutting & joinery workflows running **Odoo Online (JSON-2 REST API & JSON-RPC)**:

- **Structured Draft Quotations:** Creates draft quotations in Odoo arranged in exact production order:
  1. `Optimised Panels` (top count-only line at `0.00`)
  2. **`BOARDS`** section — matched physical board products (`Goods / Boards`)
  3. **`CUTTING+EDGING+GROOVING`** section — `Cutting <Board>`, `Edge Banding Service <Color>`, and `Grooving`
  - Automatically rounds edging and grooving metres **up** to the nearest whole metre (`Math.ceil`) so orders never fall short by fractional metres.
- **Send Job Summary (Text + A4 PDF):** One click posts both a clean HTML text summary **and** a generated A4 **`Job Summary - <Order>.pdf`** (`ir.attachment`) directly to the linked Sales Order chatter.
- **Strict Link Protection:** Once linked to an Odoo quotation/order, all other **Link** buttons are locked until you explicitly click **Unlink** — preventing accidental cross-linking.
- **Smart Quantity Audit:**
  - **Draft / Sent Quotations:** Verifies board quantities directly against the draft Sales Order lines (no Purchase Order checks or PO notes).
  - **Confirmed Sales Orders:** Checks confirmed Purchase Orders **only** when `Goods / Boards` items are present on the Sales Order lines, and logs verification notes (`From MaxCut`) on eligible POs.
  - **Edging Audit:** Passes whenever Odoo has equal or more than required; flags a shortage only when Odoo has less.
- **3-Record Board Provisioning (Zero Duplicates):** Creating or exporting a new board from MaxCut checks both **active and archived** Odoo records by Color + Finish + Substrate + Thickness, then automatically creates all 3 linked Odoo records:
  1. **Raw Physical Board** (`Goods / Boards`, storable, `Piece` UoM, Buy + MTO routes)
  2. **Matching Cutting Service** (`Services / Cutting`, `Cutting <Board Name>`, `Panel` UoM, Manufacture + MTO routes)
  3. **Strictly 1 Active Cutting BoM (`mrp.bom`)** consuming `1 Piece` of the Raw Board on `Table Saw Area`
- **Odoo Contacts Sync & Live Type-Ahead Search:** One-way Odoo → MaxCut contact import plus instant type-ahead customer search directly in the `Client Name` and `Customer` fields on the Job Details tab.
- **Automatic Job Naming:** Auto-formats saved job names with Customer Name, Date, and Odoo Sales Order number.

### 6. File Formats & Exports
- **MaxCut `.mc3` XML:** Full read/write support for MaxCut projects.
- **CSV & Excel (`.xlsx`):** Import/export cutlists and material libraries.
- **DXF / CNC Export:** Configurable DXF export settings for CNC routers and panel saws.
- **Portable Backup Packs (`.mcpack` / `.mcbackup.json`):** Back up and restore materials, customers, library items, and settings.

---

## Development & Building from Source

### Prerequisites
- **Node.js 20+** (Node 24 recommended)
- **Windows 10/11** with **Inno Setup 6** (only required for compiling the Windows `.exe` installer)

### Run Locally (Web Dev Server)
```bash
npm install
npm run dev
```

### Run Unit Tests & Typecheck
```bash
npx tsc --noEmit
npm run test -- --run
```

### Build the Windows Installer
```powershell
# Standard lightweight installer (~4.7 MB, uses Windows built-in WebView2)
.\build-installer.ps1

# Optional: 100% offline installer bundled with Microsoft Edge WebView2 x64 Runtime
.\build-installer.ps1 -WebViewInstaller "C:\path\to\MicrosoftEdgeWebView2RuntimeInstallerX64.exe"
```

### Automated GitHub Releases
Pushing to `main` with an updated version in [`desktop-version.txt`](desktop-version.txt) automatically triggers [`.github/workflows/windows-release.yml`](.github/workflows/windows-release.yml), which runs the full Vitest suite, compiles `MaxCut-Setup-<version>.exe` + `.sha256`, and publishes the latest GitHub Release.
