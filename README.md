# ClipSync

Real-time clipboard and file sharing across devices on a local network.

ClipSync runs as a single Bun process with no Docker, no Redis, and no database files. It serves the static web interface, WebSocket sync, and temporary file transfers on one port, keeping each room's history in memory for 24 hours.

## Features

- Single-process Bun server in `--smol` mode, staying under 30 MB RAM at idle.
- Unified port for static SPA hosting, HTTP file transfer, and WebSocket sync.
- Ephemeral room storage capped at 50 entries per room with automatic 24-hour expiration.
- Direct file uploads and downloads up to 50 MB via drag-and-drop, file picker, or global `Ctrl+V` paste.
- Automatic disk cleanup of expired uploaded files on startup and every hour.
- Dark command workspace with collapsible room sidebar, saved room list, explicit `+ New room` and `Switch room` dialogs, `All / Text / Files` filters, instant search, one-click copy, and LAN QR device pairing.
- Silent Windows background auto-start with `Open ClipSync`, `Start ClipSync`, and `Stop ClipSync` Start Menu shortcuts.

## Repository structure

```text
clipboard-lokal/
├── apps/
│   ├── server/
│   │   ├── src/
│   │   │   ├── index.ts              # Unified Bun HTTP, static SPA, WebSocket, upload, and cleanup server
│   │   │   └── store.ts              # In-memory room store capped at 50 entries with 24-hour TTL
│   │   └── test/                     # WebSocket, upload, path safety, and TTL expiration tests
│   └── web/                          # Nuxt 4 static SPA frontend with Tailwind CSS v4
├── packages/
│   └── shared/                       # Shared TypeScript WebSocket message and entry types
├── scripts/
│   ├── start.mjs                     # Foreground server launcher
│   ├── autostart-install.ps1         # Register Windows Startup, Start Menu shortcuts, and launch server
│   ├── autostart-uninstall.ps1       # Stop server and remove Startup and Start Menu entries
│   ├── bg-start.ps1                  # Start server silently in the background
│   ├── bg-stop.ps1                   # Stop background server without removing auto-start
│   ├── open-clipsync.ps1             # Start server if stopped and open http://localhost:3000
│   └── status.ps1                    # Show running status, PID, Working Set RAM, and LAN URLs
└── DESIGN.md                         # UI design system contract for the web workspace
```

## Prerequisites

- Node.js >= 20
- pnpm >= 9
- Bun >= 1.1

## Quick start

1. Install dependencies:
   ```bash
   pnpm install
   ```

2. Build the static frontend:
   ```bash
   pnpm build
   ```

3. Run in the foreground:
   ```bash
   pnpm start
   ```

   Open `http://localhost:3000` on your PC, then open **Device pairing** in the sidebar to scan the QR code from your phone on the same Wi-Fi network.

## Windows background auto-start

Install silent background auto-start on login and add `Open ClipSync`, `Start ClipSync`, and `Stop ClipSync` to the Windows Start Menu:

```bash
pnpm autostart:install
```

Manage the background server manually without changing auto-start:

```bash
pnpm bg:start
pnpm bg:stop
pnpm open
pnpm status
```

Press the Windows key and run `Open ClipSync` to open `http://localhost:3000` in your default browser. If the background server is stopped, `Open ClipSync` starts it automatically first.

Stop the server and remove both Startup registration and Start Menu shortcuts:

```bash
pnpm autostart:uninstall
```

## Local development

Run the Bun backend on port `3001` alongside the Nuxt dev server on port `3000`:

```bash
WS_PORT=3001 pnpm dev
```

Run server tests:

```bash
pnpm test
```

## Environment variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | Unified HTTP, static SPA, and WebSocket port |
| `UPLOAD_DIR` | `apps/server/uploads` | Temporary disk path for uploaded files |
| `PUBLIC_DIR` | `apps/web/.output/public` | Path to generated static frontend files |

## HTTP and WebSocket endpoints

- `GET /`: Serves the static web application and redirects to the last active room or `home`.
- `GET /health`: Health check returning HTTP 200.
- `GET /ip`: Returns active local IPv4 address and machine hostname as JSON.
- `POST /upload`: Handles multipart form uploads with `roomId` and `file`.
- `GET /files/:roomId/:filename`: Streams uploaded files for download.
- `WS /ws`: Real-time clipboard sync using JSON payloads from `@clipboard-lokal/shared`.
