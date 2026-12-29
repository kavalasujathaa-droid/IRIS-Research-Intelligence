# IRIS — Emerald Luxe Frontend

Standalone React/Vite frontend for the existing IRIS FastAPI project. The archive contains only the frontend source, generated eagle logo, test files and dependency lockfile. No backend, database, credentials or demo data are shipped.

## Windows installation
Stop the old frontend server with Ctrl+C. Keep the existing backend and data directories unchanged.

1. In PowerShell, go to `D:\pojects\iris`.
2. Rename your old `frontend` directory to a backup (e.g. `frontend_backup_20261229`).
3. Extract the ZIP into `D:\pojects\iris` so the new directory is `frontend`.
4. In the new frontend directory, run:
   ```powershell
   npm.cmd ci
   npm.cmd test
   npm.cmd run build
   npm.cmd run dev
   ```
5. In a separate PowerShell terminal from the project root, start your **existing** backend if not already running:
   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload
   ```
6. Visit http://127.0.0.1:5173 and click **Connect**. Enter your existing IRIS_API_TOKEN from the root .env file privately. Never use or expose the Gemini or Neo4j passwords in the frontend.

## Features
- Overview: animated WebGL decorative sculpture, live document and returned graph counts.
- Library: TXT/PDF/DOCX upload, extracted chunk preview, batched graph creation, vector indexing and confirmed deletion.
- Graph: real 3D spheres, edges, orbit/zoom/reset, search, entity/relationship display edits and source references.
- Research: actual backend answers, citations, evidence status, source excerpts.
- History: backend conversation history, search, expand answer and source navigation.
- Settings: session access and live FastAPI, SQLite and Neo4j health. Model field describes the configured setup, not a live configuration endpoint.

## Integration notes
- Vite development and preview proxy /api to http://127.0.0.1:8000. No backend edits or CORS changes are required for this local workflow.
- The bearer token is held only in JS memory and is cleared on disconnect or reload.
- Graph counts describe the returned view, not the entire database. One graph or indexing batch is requested per action; the Continue button indicates more work when returned by the backend.
- No live database or credentials were available in the build environment. The API contract follows your successful terminal logs. Run the actual frontend against your backend before deployment.
- The 3D chunk is lazily loaded. Vite may warn that this chunk exceeds 500 KB uncompressed; production compilation is successful. WebGL must be enabled for 3D, and the graph inspector remains available if WebGL fails.
- This is a functional implementation inspired by the approved visual mockup, not a pixel-identical still image.
- The system font stack falls back to Segoe UI if Inter is not installed. Headings use Georgia.
- A static public deployment needs a production same-origin /api reverse proxy or equivalent deployment architecture. Local Vite proxy is not production hosting.

## Verification
The release was built with Vite 8.4.6, React 19.3.1, Lucide 1.96.0 and Three.js 0.180.0. Run `npm.cmd test` for six isolated API contract tests. Desktop/mobile browser checks use intercepted fixture API responses only; these fixtures are not bundled in the production application. The preview images are screenshots of those browser tests, not live user data.
