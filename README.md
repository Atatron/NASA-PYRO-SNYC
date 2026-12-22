# PyroSync — Fire history, in context

A local web application for exploring historical NASA FIRMS active-fire detections (MODIS and VIIRS) over Indonesia, with a day-by-day timeline, a burning calendar, area-of-interest (AOI) selection, seasonal and annual patterns, a baseline-eligibility check, explainable "elevated observed activity" periods, a three-stage MODIS–VIIRS harmonization with a chronological hold-out validation (since 1.1), (since 1.2) a **Harmonization** tab that applies a validated calibration to a map, a per-region error map and an original-vs-calibrated time series, and (since 1.5) a **multi-sensor harmonized history**: Terra, Aqua, S-NPP, NOAA-20 and NOAA-21 calibrated to the MODIS Aqua scale and averaged (never summed), with an adaptive map grid, *Analyze Location* circles and FIRMS-style detection popups.

> Independent hackathon prototype using NASA FIRMS data and, where enabled, NASA GIBS imagery. Not an official NASA application.

**This repository (NASA-PYRO-SNYC)** carries PyroSync with **interface 2.0**: a 3D Earth that shows every fire detection of a chosen day,
a flat map, and analysis pages that start with their finding. What changed is in [docs/CHANGES_UI_2.0.md](docs/CHANGES_UI_2.0.md). The version before it
is kept in the branch `backup/ui-1.7`.
It is a snapshot of `Atatron/nasapyrosync` branch `feature/provinces-38`; the full development history (1.0–1.5) stays in that repository.

- **Full raw archive** ([`indonesia_full_history.1.1.zip`](https://github.com/Atatron/NASA-PYRO-SNYC/releases/download/v1.6.0/indonesia_full_history.1.1.zip), 194 MB, 3,895 FIRMS CSV files, 2000–2026): too large for a normal Git file, so it is
  attached to the GitHub Release [v1.6.0](https://github.com/Atatron/NASA-PYRO-SNYC/releases/tag/v1.6.0). Import it in the local
  app under *Methods → Files out and in*, or run `python -m pyrosync.cli import indonesia_full_history.1.1.zip` (ZIP files are read directly).
- **Project proposal:** [docs/proposal/PyroSync_Proposal_Clean_Formatted.docx](docs/proposal/PyroSync_Proposal_Clean_Formatted.docx).

Everything runs on your own computer at **http://127.0.0.1:8000**. Nothing is published to the internet. The only outside requests are optional ones: NASA GIBS satellite-imagery tiles and the Esri basemap, which your browser fetches when you pick them, and the FIRMS API, which runs only if you add a key.

---

## 1. Quick start

### Requirements
- **Python 3.11 or newer** (tested with 3.13). On Windows, tick "Add python.exe to PATH" in the installer.
- Node.js is **not** needed. The built web interface (`frontend/dist`) is included. You only need Node.js 20.19+ or 22.12+ if you change the frontend code.
- About 1 GB of free disk space for the Python packages and the database.

### Start
| System | Command |
|---|---|
| Windows | Double-click `scripts\start.bat` |
| macOS / Linux | `./scripts/start.sh` in a terminal, from the project folder |

The first run creates a private Python environment (`.venv`) and installs the tested package versions listed in `backend/requirements.lock.txt`, which takes a few minutes. Later runs start in seconds. When the window shows `Uvicorn running on http://127.0.0.1:8000`, open **http://127.0.0.1:8000** in your browser. To stop the app, press `Ctrl+C` or close the window.

To use another port, set it in `.env` (`PYROSYNC_PORT=8010`) or run `PYROSYNC_PORT=8010 ./scripts/start.sh`.

## 2. Import the sample data (`indonesia.zip`)

The sample ZIP is included at `sample_data/indonesia.zip`. It holds 294 FIRMS CSV files: MODIS_SP and VIIRS_NOAA20_SP, 2023-01-01 to 2024-12-31, with 566,644 rows.

**In the browser (recommended):**
1. Open **Methods → Files out and in** and go to **Add FIRMS files**.
2. Choose `sample_data/indonesia.zip` and press **Check the files**. You get a validation report without anything being committed yet: columns, previews, platforms, versions, date range, rejected rows, and duplicates.
3. Press **Import them**. The import takes about 20 seconds on a 4-core laptop.

**From the command line** (stop the server first, because the database allows one writing process at a time):
```bash
./scripts/import.sh sample_data/indonesia.zip                         # macOS / Linux
powershell -ExecutionPolicy Bypass -File scripts\import.ps1 sample_data\indonesia.zip   # Windows
```
Add `--dry-run` to only inspect. Each import writes a JSON validation report and a rejected-rows CSV under `data/reports/`.

Importing the same file again is safe. Duplicates are recognised record by record, the counts stay the same, and the dataset revision does not change.

### Full history (2000–2026)
The full Indonesian FIRMS archive (`indonesia_full_history.zip`, 194 MB, 3,886 CSV files) is too large for GitHub, so it is not in the repository. Import it the same way, preferably from the command line:
```bash
./scripts/import.sh path/to/indonesia_full_history.zip        # about 9 minutes on a 4-core machine
```
Result on the development machine: 10,917,537 rows, 0 rejected, 2000-11-01 to 2026-11-14, MODIS Terra and Aqua, VIIRS S-NPP, NOAA-20 and NOAA-21. With this history the multi-year baselines unlock by themselves.

## 3. Adding future data (upgrading the website)

PyroSync adapts to new data without code changes:

1. Download more data from FIRMS ([archive download](https://firms.modaps.eosdis.nasa.gov/download/) or the Area API) as CSV or ZIP. MODIS (`brightness`/`bright_t31`) and VIIRS (`bright_ti4`/`bright_ti5`) schemas from any satellite are accepted: Terra, Aqua, NOAA-20, NOAA-21 and Suomi NPP.
2. Import it the same way, through **Methods → Files out and in** or `scripts/import.sh path/to/folder_or_zip`. Folders are scanned recursively.
3. The app picks up the new dataset revision automatically. Date ranges, year presets, calendars, available sensors and histories extend to whatever is loaded.

What the importer does with new data:
- Rows are assigned to days by their own `acq_date` and `acq_time` (UTC), never by the file name.
- Exact duplicates from overlapping downloads are stored once.
- **SP (standard/archive) replaces NRT** for the same satellite and UTC day. The NRT rows are kept for audit but excluded from analysis, so nothing is double counted.
- File names like `2024-06-19_5d.csv` or `2024-06-19_2024-06-23.csv` are recorded as *declared download windows*. Days inside a window with no rows become "zero detections reported". Days that no window covers stay "unknown". If your files have no such names, declare the interval yourself: `--declare 2025-01-01 2025-03-31` (optionally `--bbox W S E N`).
- **Baselines unlock by themselves.** When at least five comparable prior years are loaded (see Methods), "unusual above/below" flags and the baseline threshold mode become available. With the 2023–2024 sample they are honestly shown as *insufficient history*.

Large archives can be several GB. The CLI is faster for those, and the upload limits are configurable in `.env`.

### Optional: FIRMS API refresh
Copy `.env.example` to `.env` and set `FIRMS_MAP_KEY=` to your key ([request one](https://firms.modaps.eosdis.nasa.gov/api/map_key/)), then restart. **Methods → Files out and in → Fetch new detections from FIRMS** downloads a source, bounding box and date range in documented ≤5-day windows, caches each window on disk, and imports it with verified request intervals. The key stays on the backend. It never reaches the browser, the exports, or the logs.
**Status: the connector is tested with simulated responses (invalid key, rate limit, empty result, cancel, network failure). Authenticated live retrieval has not been verified: the development machine could not reach NASA servers. Test it once on your own computer with your key.**

## 4. Using the app (where things are)
The five pages are in the bar at the top, or at the bottom on a phone. Area, day and filters stay the same from page to page and are part of the address, so a link opens the same view.

- **Globe**: every detection of the chosen day on a 3D Earth, over NASA's satellite picture of that day where one exists, with the passes of the five satellites. Play the day, or widen it to 7 or 30 days. Click a detection for its record. *Fires*, *Density* and *Harmonized* change what is drawn. *Circle* counts everything around a point. *Flat map* adds place names and areas of your own: a rectangle, an outline, a circle or a GeoJSON file.
- **Calendar**: every day since November 2000 in one picture, then month by month. A day shows its count, what is usual for that date, and each satellite.
- **Insights**: *This season* compares the year with all others, lists critical weeks, unusual days and cells that burn again, ranks the provinces and prints a one-page briefing in English or Indonesian. It reads the last ten days from FIRMS when you press the button; these are provisional and not stored. *Past years* sets two years against each other. *Oceans* puts El Niño and the Indian Ocean Dipole next to the fire record.
- **Harmonization**: *One scale* tests the harmonized index by leaving Aqua out and estimating it from the other satellites. *Satellites side by side* shows each satellite by itself and matches the detections of two satellites in time and place. *Source records* lists the single FIRMS rows.
- **Methods**: *How the numbers are made* works out one day step by step and states what the numbers cannot tell. *Files out and in* has the downloads, saved views, imports and the FIRMS connection.

Nothing here is a forecast, a fire-danger rating or an official warning.

### Harmonization from the command line
```bash
cd backend
../.venv/bin/python -m pyrosync.cli harmonize --start 2012-01-20 --end 2026-11-14 --out ../harmonization_run
# options: --aoi region:kalimantan --viirs VIIRS_N20 --modis Aqua,Terra --tolerance 60 --grid 0.25 --metric frp_sum
#          --unit-set matched_plus_proxy --test-fraction 0.3 --split-date 2022-01-01 --no-units
../.venv/bin/python -m pyrosync.cli harmonize-audit --out ../harmonization_audit   # audit of runs A–E on the full archive
../.venv/bin/python -m pyrosync.cli harmonize-aggregate --out ../docs/harmonization/AGGREGATE --with-events   # 1.4 day-level ratio, runs A, C, D, F
../.venv/bin/python -m pyrosync.cli harmonize-fusion --out ../docs/harmonization/FUSION   # 1.5 multi-sensor fusion, runs N, K, S, T
```
It writes `report.md`, `report.json` and `units.csv`. See Methodology §15 for the method and what the results do and do not mean.

### AOI Insights from the command line or a notebook
```bash
cd backend
../.venv/bin/python -m pyrosync.cli insights --aoi region:kalimantan --series MODIS --as-of 2026-11-14 --out ../insights_kalimantan
```
It writes the same package as *Methods → Files out and in → Seasons and critical periods* (JSON and CSV for the regime, critical periods, years and recurrence, a manifest and a README). [docs/notebooks/aoi_insights_api.ipynb](docs/notebooks/aoi_insights_api.ipynb) shows the same numbers through the API. Method: Methodology §17.

## 5. Troubleshooting
| Symptom | Fix |
|---|---|
| `PyroSync needs Python 3.11 or newer` | Install Python from python.org, then run the start script again. |
| `pip` fails on a pinned version | The script falls back to `backend/requirements.txt` (compatible ranges) automatically. If that also fails, upgrade pip: `.venv/bin/python -m pip install -U pip` (Windows: `.venv\Scripts\python.exe -m pip install -U pip`). |
| `Address already in use` | Another program uses port 8000. Set `PYROSYNC_PORT=8010` in `.env`. |
| CLI import says the database is locked | Stop the running server (`Ctrl+C`) or import through the browser. |
| No satellite picture behind the fires | NASA GIBS has no picture of that day or cannot be reached. The detections do not depend on it. |
| Page says "Cannot reach the PyroSync backend" | The start script is not running. Start it and reload. |
| Start over with an empty database | Stop the server and delete the `data/` folder. Your original files are untouched. |
| Windows blocks `start.bat` | Right-click → Properties → Unblock, or run `powershell -ExecutionPolicy Bypass -File scripts\start.ps1`. |

## 6. Upgrading PyroSync itself
Earlier versions are kept on GitHub branches: **`legacy-v1`** (1.0.0), **`legacy-v1.1`** (1.1.0, before the Harmonization tab), **`legacy-v1.2`** (1.2.0, before AOI Insights) and **`legacy-v1.3-blob`** (1.3 with the online full archive, before the 1.4 day-level ratio). To go back: `git checkout legacy-v1.3-blob` (or `legacy-v1.2`, `legacy-v1.1`, `legacy-v1`); your `data/` folder and `.env` are not affected. Versions 1.1 to 1.4 add code, endpoints, a panel and tabs; they do not change stored data. 1.3 also changes the default type filter so FIRMS near-real-time rows (which have no type column) are no longer dropped. Changes are listed in [docs/CHANGES_1.1.md](docs/CHANGES_1.1.md), [docs/CHANGES_1.2.md](docs/CHANGES_1.2.md), [docs/CHANGES_1.3.md](docs/CHANGES_1.3.md) and [docs/CHANGES_1.4.md](docs/CHANGES_1.4.md).

1. Stop the server. Back up the `data/` folder, which holds your database, reports and raw copies.
2. Replace the program files with the new version, but keep `data/` and `.env`.
3. Run the start script. It notices changed requirement files and reinstalls the packages. The database schema is created with `IF NOT EXISTS`, so existing data stays. If a release changes `PROCESSING_VERSION`, re-import your raw files (kept under `data/raw/`) to apply the new processing.

## 7. Project layout
```
backend/pyrosync/    FastAPI app, DuckDB storage, ingestion, queries, analysis, exports, FIRMS/GIBS clients, CLI
backend/tests/       pytest suite (synthetic, clearly labelled fixtures in temporary folders)
frontend/src/        React + TypeScript + Vite + Tailwind; three.js for the globe, Leaflet for the flat map
frontend/public/record/ Ready-made files of the whole archive, so pages open before the server answers
frontend/dist/       Pre-built interface served by the backend
frontend/e2e/run.mjs Browser checks written for interface 1.7; they do not fit 2.0
scripts/             start/import scripts for Windows, macOS, Linux; boundary builder
sample_data/         indonesia.zip (the supplied FIRMS sample)
docs/                data dictionary, methodology, test results, demo script, 18-subtask checklist
data/                created on first run: database, reports, raw copies, caches (not shared)
```

## 8. Running the tests
```bash
cd backend && ../.venv/bin/python -m pytest -q       # server: 262 tests
cd frontend && npm ci && npx vitest run src          # interface: 287 tests
```
The tests use temporary folders and never touch your database. [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) has the results of earlier versions.

## 9. Documentation
- [docs/METHODOLOGY.md](docs/METHODOLOGY.md): methods, definitions, sources and limitations (§15: harmonization, §16: Harmonization tab and validity rules, §17: AOI Insights, §18: day-level ratio, §19: multi-sensor fusion, §20: adaptive grid and Analyze Location)
- [docs/MULTISENSOR_FUSION.md](docs/MULTISENSOR_FUSION.md): the 1.5 fusion method, validation and results; [docs/SCIENTIFIC_REFERENCES.md](docs/SCIENTIFIC_REFERENCES.md): checked references; [docs/CHANGES_1.5.md](docs/CHANGES_1.5.md): 1.5 change record
- [docs/HARMONIZATION_VALIDATION.md](docs/HARMONIZATION_VALIDATION.md): harmonization results on the full archive, with per-run reports in `docs/harmonization/` and the generated audit in `docs/harmonization/AUDIT/`
- [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md): stored fields, export columns and API metrics
- [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md): what was run and the actual results
- [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md): a two-minute demonstration
- [docs/CHECKLIST_18_SUBTASKS.md](docs/CHECKLIST_18_SUBTASKS.md): implementation evidence per subtask

## 10. Online read-only demo (Vercel)
The repository can also be deployed to Vercel as a **read-only** copy with a fixed dataset: all of Indonesia, five satellites, 10,917,537 rows from 2000 to 2026. Vercel functions have no permanent disk, so importing and fetching from FIRMS into the archive are switched off online. Everything else works as it does locally.

- `vercel.json` serves `frontend/dist` as static files and routes `/api/*` to `api/index.py`, which runs the same FastAPI backend with `PYROSYNC_READONLY=1`.
- The root `requirements.txt` lists only the packages the demo needs. pyarrow and pyproj are omitted, so the function fits Vercel's size limit.
- The pages first draw from the ready-made files in `frontend/dist/record`, so they open while the function is still asleep. The function answers what those files cannot: areas of your own, changed filters, single records and downloads.
- Counting runs in memory (`backend/pyrosync/columns.py`), one large question at a time, to stay within the 2 GB of a function. A visitor who has to wait too long gets the answer 503 and the page asks again.
- The database is larger than a function may be, so the function downloads it when it starts:
  - `deploy/blob/db/` holds it as xz-compressed parts (153 MB in three files) and `deploy/blob/manifest.json` their checksums and the public mirror they come from (`base_url`). It is built with `--slim`: brightness, scan/track and source-file details of the single records are blank, all counts are unchanged.
  - The Vercel build (`node deploy/blob/upload.mjs`) uploads any part that is not yet in the store and removes parts of earlier versions. A normal redeploy uploads nothing.
  - On a cold start the function downloads the parts, decompresses them into `/tmp` and checks the SHA-256 (`backend/pyrosync/remote_seed.py`). Measured on Vercel: the first answer of a new instance took 9 s on 23 December 2026 and up to 18 s before; later requests on that instance are normal.
  - DuckDB is capped at 1 GB and 2 threads online and spills larger work to `/tmp` (`PYROSYNC_DUCKDB_MEMORY`, `PYROSYNC_DUCKDB_THREADS` in `api/index.py`). Without the cap it sizes itself from the host and instances ran out of memory.
  - If the download fails, the function answers 503 and tries again after 30 seconds. Since 2.0 it no longer falls back to the smaller `deploy/pyrosync-demo.duckdb`, because that holds only MODIS and NOAA-21 and gives other numbers.
  - Each cold start reads about 153 MB from Blob, which counts against the Blob data-transfer allowance of the Vercel plan.
  - To set it up: in the Vercel dashboard open the project, then **Storage → Create → Blob**, connect it to the project, and redeploy.
  - To update it: build with `deploy/build_demo_db.py --from-db data/pyrosync.duckdb --platforms Terra,Aqua,N20,N21,SNPP --slim`, precompute `region:indonesia` (`pyrosync.aoi.ensure_members`), compress with `xz -9`, split into parts of at most 70 MB in `deploy/blob/db/`, update `deploy/blob/manifest.json` (its `prefix` carries the database checksum), commit and redeploy.
- **To update the online copy with new data:** import locally, rebuild the database parts as described above, write the ready-made files again (`cd backend && ../.venv/bin/python -m pyrosync.cli packs --out ../frontend/public/record`), run `npm run build` in `frontend`, then commit and push. If you skip the ready-made files, the pages notice that the data differ and ask the server for everything, which is slower. The opening keeps its fixed example day.
- An area that you draw or open is kept in your browser and in the function's temporary storage. After the function restarts, the page sends it again by itself, also before a download.
- Deploying makes the demo **public** at its vercel.app address.

## Attribution
Fire data: NASA FIRMS (MODIS Collection 6.1 and VIIRS 375 m active-fire products). Imagery: NASA GIBS. *We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).* Boundaries: Natural Earth (public domain). Basemap: Esri Canvas (© Esri, HERE, Garmin, © OpenStreetMap contributors).
