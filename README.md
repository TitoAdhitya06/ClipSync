# ClipSync

Real-time clipboard and file sharing across devices on a local network.

ClipSync runs as a single lightweight Bun process with no Docker, no Redis, and no database files. It serves the static web interface, WebSocket sync, and temporary file transfers on one port, and keeps each room's history in memory for 24 hours.

## Features

- Single-process Bun server using `--smol` mode, staying under 30 MB RAM at idle.
- Real-time text sync over WebSocket on the same port as the web UI.
- Direct file uploads and downloads up to 50 MB.
- Ephemeral storage capped at 50 entries per room with automatic 24-hour expiration.
- Automatic disk cleanup of expired uploaded files on startup and every hour.
- Automatic redirect to your last used room, one-click text copy, and LAN QR code sharing.
- Silent Windows background auto-start via Startup script.

## Repository structure

```text
clipboard-lokal/
├── apps/
│   ├── server/          # Bun HTTP, WebSocket, static SPA host, and in-memory TTL store
│   └── web/             # Nuxt 4 static SPA frontend with Tailwind CSS
├── packages/
│   └── shared/          # Shared TypeScript message types
└── scripts/
    ├── start.mjs                # Foreground launcher
    ├── autostart-install.ps1    # Register and start hidden Windows background server
    ├── autostart-uninstall.ps1  # Stop background server and remove Startup entry
    └── status.ps1               # Check running state, RAM usage, and LAN URLs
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

2. Build the static frontend once:
   ```bash
   pnpm build
   ```

3. Run in the foreground:
   ```bash
   pnpm start
   ```

   Open `http://localhost:3000` on your PC, or scan the QR code in the header from your phone on the same Wi-Fi.

## Windows background auto-start

To keep ClipSync running silently in the background every time you log in to Windows, and register `Open ClipSync`, `Start ClipSync`, and `Stop ClipSync` shortcuts in the Start Menu:

```bash
pnpm autostart:install
```

Start, stop, or open ClipSync manually without changing auto-start:

```bash
pnpm bg:start
pnpm bg:stop
pnpm open
```

You can also press the Windows key and run `Open ClipSync`, `Start ClipSync`, or `Stop ClipSync` directly from the Start Menu. `Open ClipSync` starts the server automatically if it is stopped and opens `http://localhost:3000`.

Check status, RAM usage, and LAN addresses:

```bash
pnpm status
```

Stop the background process and remove both auto-start and Start Menu shortcuts:

```bash
pnpm autostart:uninstall
```

## Local development

Start the Bun backend on port `3001` and Nuxt dev server with proxy on port `3000`:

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

- `GET /`: Serves the static web application.
- `GET /health`: Health check returning HTTP 200.
- `GET /ip`: Returns active local IPv4 address and machine hostname as JSON.
- `POST /upload`: Handles multipart form uploads with `roomId` and `file`.
- `GET /files/:roomId/:filename`: Streams uploaded files for download.
- `WS /ws`: Real-time clipboard sync using JSON payloads from `@clipboard-lokal/shared`.

## License

MIT
