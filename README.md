# Bingo Streaming Platform (CineStream)

Multi-platform movie and TV streaming ecosystem with mobile, desktop, web landing, admin dashboard, streaming server, and Supabase backend.

## Repository Structure

```text
.
├── mobile/      # Vite + React + Capacitor Android / Electron client
├── pc/          # Desktop client (Vite + React + Electron)
├── admin/       # Admin dashboard (Vite + React + Supabase)
├── server/      # Local torrent streaming server (Express + WebTorrent)
├── landing/     # Marketing / landing page assets
├── supabase/    # Supabase configuration and SQL setup
└── FEATURES.md  # Detailed technical specification
```

## Getting Started

Install dependencies inside the module you want to run:

```bash
# Streaming server
cd server && npm install && npm start

# Admin dashboard
cd admin && npm install && npm run dev

# Mobile client (web dev server)
cd mobile && npm install && npm run dev

# Desktop client (Electron dev mode)
cd pc && npm install && npm run electron:dev
```

## Additional Documentation

- `FEATURES.md` — Full technical specification
- `DESIGN.md` — Design system & tokens
- `CHAT_SYSTEM.md` — Social/chat system architecture
- `api_audit.md` — API review notes
