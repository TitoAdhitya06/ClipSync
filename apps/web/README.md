# ClipSync web

Static SPA client for ClipSync built with Nuxt 4 and Tailwind CSS.

## Features

- Opens your last used room automatically on `/`, with a header button to switch rooms.
- Real-time clipboard sync over same-origin WebSocket.
- One-click text copy with HTTP LAN fallback.
- File upload and download up to 50 MB.
- QR code modal that resolves your PC's LAN IP and `.local` hostname automatically.

## Scripts

Build the static bundle served by `apps/server`:

```bash
pnpm --filter @clipboard-lokal/web generate
```

Run the dev server with proxy to the backend on port `3001`:

```bash
pnpm --filter @clipboard-lokal/web dev
```
