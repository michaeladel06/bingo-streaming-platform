# Bingo (CineStream) - Full Technical Specification & Rebuild Blueprint

This document serves as the absolute source of truth for the entire Bingo (CineStream) project. It strictly details every technical specification, feature, database schema, design token, and logic mechanism. It is formatted hierarchically so it can be directly handed to any developer or AI (like Infinity/AntiGravity) to completely rebuild, clone, or port the application to a modern framework (like React/Next.js) without losing a single feature.

---

## 1. Project Overview & Architecture Philosophy
- **Name:** Bingo (Stylized in UI as CineStream heavily)
- **Architecture:** Client-side rendered Vanilla HTML/JS/CSS architecture. Lightweight, utilizing independent JavaScript files for component logic. State is mostly cached in memory or `sessionStorage`/`localStorage`.
- **Primary Goal:** To serve as a high-end, responsive Netflix/Hulu clone supporting Movies and TV Series with deep social interaction (friends, chat, and media sharing).

## 2. Technology Stack & External API Integrations
- **Core Languages:** HTML5, CSS3, JavaScript (ES6+). No heavy reactive frameworks.
- **Backend & Auth:** [Supabase SDK v2](https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2). Used for PostgreSQL database pooling, real-time channels, and authentication.
- **Movie API:** A custom external REST API is utilized to fetch global top-rated movies, trending paginated browses, and iframe playback payloads.
- **TV Series API:** [TVMaze Public API](https://www.tvmaze.com/api) is used strictly for fetching TV Series metadata, series search, and retrieving nested seasons/episodes schemas recursively over REST.
- **Avatars:** [Dicebear Bottts API](https://api.dicebear.com/7.x/bottts-neutral) for generating dynamic, animated robotic avatars based on profile seeds.

## 3. Database Schema (Supabase PostgreSQL)
When rebuilding the application, ensure these strict data tables exist exactly:

### `profiles`
The master record of all users (Both registered and Guest/Anonymous).
- `id` (uuid, primary key) - References the underlying Supabase Auth user.
- `first_name` (text) - The user's visible display name.
- `avatar_url` (text) - The URL linking to the user's customized Bottts/Avatar.
- `friend_code` (text, UNIQUE) - A 6-character, alphanumeric string (e.g. "7YXZ9A") strictly generated on first load to allow unique user discovery.
- `watch_time_minutes` (int) - The total accumulated minutes the user has spent watching content, synced every 60 seconds.
- `watchlist` (jsonb) - Array of objects storing saved media `{id, type, targetUrl, image, title}`.
- `movie_notes` (jsonb) - Dictionary object storing user's personal notebook entries attached to specific movie IDs `{"movie_id": "Text note..."}`.
- `updated_at` (timestamp) - Tracking last user activity for sorting.

### `app_statistics`
Global site-wide metric tracking.
- `id` (int, primary key) - Usually only row #1 is used.
- `downloads` (int) - Official count of application installs.
- `total_watch_hours` (int) - Global aggregation of every user's watch time.

### `friends`
Handles the social network edge connections.
- `id` (uuid, primary key)
- `user_id` (uuid) - The profile initiating the request.
- `friend_id` (uuid) - The target profile.
- `status` (text) - `pending` | `accepted`

### `chat_messages`
Stores the decentralized, cross-user DMs.
- `id` (uuid, primary key)
- `sender_id` (uuid) - Sender profile.
- `receiver_id` (uuid) - Recipient profile.
- `content` (text) - The message payload.
- `created_at` (timestamp) - Arrival time for sorting.
- `deleted_by` (jsonb) - Array tracking which user IDs have strictly executed a "Clear Chat" local deletion `['sender_id']`. If both IDs are in the array, the message can be garbage collected.

---

## 4. Component & Page Hierarchy
If being rebuilt within a UI framework (e.g., React, Next.js), separate these into modular components:

- **`index.html` (Browse / Home)** - Displays unified top hero carousels, dynamically injects TVMaze + Movie results in a shuffled grid, handles `sessionStorage` caching to preserve pagination scroll depths.
- **`movie.html` / `series.html` (Player & Details)** - Fetches specific ID data. Uses a Glassmorphism background overlay (Backdrop). Loads the corresponding media player in an iFrame shield logic modal to prevent AD-clicks (via `adshield.js`). 
- **`search.html` (Search Grid view)** - Takes URL Query variables and parses the backend to spit out a full-screen grid grid. Uses Filter bar logic.
- **`settings.html` (Account & Profile)** - Houses username changing capabilities, the Avatar selector (dynamically randomizing the Dicebear UI payload), and displays the user’s un-editable `friend_code` so they can copy-to-clipboard.
- **`watchlist.html`** - Direct translation from the `profiles.watchlist` JSONB array to a grid.
- **`admin.html` (Admin Center)** - A restricted analytical dashboard that validates the user's email against a hardcoded `ADMIN_EMAIL` security gate. Provides live SQL-backed statistics.
- **Sidebars & Navbar** - Responsive. Desktop renders an 84px to 260px collapsible state. Mobile renders as a drawer overlay utilizing z-index layers to blanket the screen.

---

## 5. UI / UX Design Specifications
The look and feel is vital. Any rebuild must adhere to these design requirements:
- **Theme Variables System:** The root CSS contains a deep palette of variables transitioning seamlessly utilizing `[data-theme="dark"]` and `[data-theme="light"]`.
  - **Dark Mode:** Deep grey-blues (`#0f172a`, `#1e293b`), neon highlights.
  - **Light Mode:** High contrast whites/steels, deep shadow definitions to lift cards off the background.
- **Typography:** Uses Google Fonts `Inter` (Body & Readability) and `Outfit` (Bold, rounded cinematic headers).
- **Glassmorphism:** Overlays and dropdowns must universally utilize `backdrop-filter: blur(12px) saturate(180%)` supported by semi-transparent rgba borders to emulate high-end glass.
- **Skeleton Loaders:** Reused heavily. Gray flashing animations mimicking target structure geometries before the API resolves to avoid layout popping constraints.

---

## 6. Subsystem Feature Deep-Dives

### A) The Instant Search Engine (`search-engine.js`)
If rebuilding, you must port this exact search algorithm:
1. **Triggers immediately** on the very first character stroke (no requirement to press Enter).
2. **Debounce Optimization:** A 300ms idle constraint prevents spamming to the network API.
3. **AbortController Implementation:** If the user types a new character while an API request is already searching for the old exact string, the old active request is programmatically killed to prevent data race-conditions and glitching dropdown results.
4. **Zero-latency Memory Cache:** The application saves each fetched query locally in a dictionary `cache[query]`. Deleting a letter fetches from memory in < 1 millisecond.
5. **Seamless Dropdown Filters (Critical UX):** 
   - `All` / `Movies` / `Series` UI tabs are placed directly inside the search dropdown box.
   - To achieve seamless transitions without flickering, the tabs DOM structure is explicitly *persistent*. Clicking them does not destroy or `innerHTML` the parent wrapper; it merely swaps a `.active` CSS subclass and filters the child-node array.
6. **Unified Promise Sourcing:** The algorithm concurrently bundles `.match` logic directly from the TVMaze API and the internal Movie Database, merges them temporarily, and ranks results dynamically by `(b.rating - a.rating)`.

### B) The Social System Orchestration
1. **Friend Codes:** Because display names can have duplicates, the system generates a mathematically unique 6-character string (`generateFriendCode()`). 
2. **Finding Friends:** The sidebar search box allows a user to paste an exact 6-character code, forcing an indexed lookup to that unique column.
3. **Soft-Delete Chat Strategy:** In the Direct Message window between users, executing "Clear Chat" takes the exact target messages and pushes the executor's UI payload ID to the `deleted_by` JSON schema object. The query to fetch messages utilizes `.not('deleted_by', 'cs', '["your-uuid"]')`. Thus, one person clearing their inbox does not permanently destroy their friend's history view. 

### C) Media Consumption & Player Suite
1. **Ad Shield Integration (`adshield.js`):** Because external movie iFrames occasionally embed predatory ads, an invisible absolute `<div>` layer intercepts initial pointer interactions or closes intrusive target `_blank` popups via a listener. 
2. **Share to Friend Modal:** An icon sitting natively beside "Watchlist" inside the details page that pulls up an active list of connected friends. Selecting one directly shunts a pre-written URL and custom String to their Supabase `chat_messages` inbox.
3. **TV Series Modal Traversal:** Since a TV Series has varying dimensional counts of episodes, the UI dynamically arrays a horizontal scrolling track of `Seasons (1...N)`, clicking one triggers a secondary horizontal snap-scroll flexbox array of `Episodes (1...Y)`.

### D) The Admin Analytical Dashboard
1. **Security Gate:** Utilizes a standard Supabase `getUser()` call but maintains a client-side email whitelist check (`elking.ma33@gmail.com`).
2. **Postgres RPC Aggregation:** To bypass Row Level Security (RLS) and efficiently count millions of records without payload bloat, the dashboard calls a custom SQL Function `get_admin_dashboard_stats()`.
3. **Live User Table:** Renders a list of recent registrations sorted by `updated_at`, including a calculated Watch Time column derived from the profile's `watch_time_minutes`.
4. **Calculated Metrics:** Automatically converts raw database minutes into human-readable "Hours and Minutes" formats (e.g., 142 mins -> 2h 22m).

---

## 7. Migration Preparation
If porting this stack:
1. Initialize your new database and manually execute `.sql` to match the exact schemas and Column types listed in Section 3. 
2. Carry over the specific `<link>` relationships in `index.html` (e.g. `Inter` and `Outfit`). 
3. Re-implement the `Promise` networking architecture exactly as found within `search-engine.js` maintaining caching logic to guarantee identical user experience.
