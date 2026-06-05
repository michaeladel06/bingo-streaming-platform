# API Audit Report: Movie-App & Bingo-App

This document identifies all external and internal APIs used across the website (`movie-app`) and the mobile application (`bingo_app`).

## 1. Primary Content APIs

### **YTS / YIFY (Movies)**
Used for movie metadata, torrent links, and search results.
- **Provider**: YTS API (v2)
- **Base URL (Mirrors)**: 
  - `https://yts.mx/api/v2/` (Primary)
  - `https://movies-api.accel.li/api/v2/` (Mobile Fallback)
- **Usage Locations**:
  - **Website (Server-side Proxy)**: `api/index.js` handles `/browse`, `/search`, `/suggestions`, and `/details`.
  - **Mobile App**: `Detail.jsx` (Directly calls `movies-api.accel.li` for movie details).
- **Endpoints**:
  - `list_movies.json`: Fetching movie lists and search results.
  - `movie_details.json`: Fetching specific movie info and torrents.
  - `movie_suggestions.json`: Recommendations.

### **TVMaze (Series)**
Used for TV show metadata, episodes, and cast.
- **Provider**: TVMaze API
- **Base URL**: `https://api.tvmaze.com/`
- **Usage Locations**:
  - **Website**: `search-engine.js`, `index.js`, `series.js` (Browser-side calls).
  - **Mobile App**: `Detail.jsx` (Browser-side calls).
- **Endpoints**:
  - `/search/shows?q={query}`: Searching for series.
  - `/shows/{id}`: Detailed show info.
  - `/shows/{id}/episodes`: Episode listing.
  - `/lookup/shows?imdb={id}`: IMDB cross-referencing.

### **TMDb (Enrichment)**
Used to enrich metadata with full cast lists and director information.
- **Provider**: The Movie Database (TMDb)
- **API Key**: `0009fc071d648f0bdda45873071814bb`
- **Usage Locations**:
  - **Website**: `api/index.js` (Internal enrichment logic not exposed to client).
- **Endpoints**:
  - `/movie/{imdb_id}`: Direct IMDB lookup.
  - `/search/movie`: Search by title for fallback.

---

## 2. Infrastructure & Real-time APIs

### **Supabase (Backend-as-a-Service)**
Used for authentication, profiling, social features, and analytics.
- **Usage Locations**:
  - **Website**: `auth.js`, `friends.js`, `admin.js`, `movie.js` (Watchlist/Sync).
  - **Mobile App**: `supabaseClient.js`, `Detail.jsx`.
- **Functions**:
  - `auth.getUser()`, `auth.signInAnonymously()`: Identity management.
  - `from('watchlist')`: User saved lists.
  - `from('friendships')`, `from('messages')`, `from('profiles')`: Social networking.
  - `rpc('increment_watch_time')`, `rpc('get_admin_dashboard_stats')`: Backend logic & Reporting.

---

## 3. Streaming & Video Delivery

### **VidSrc (Embeds)**
Primary video streaming provider via iframe embedding.
- **Base URL**: `https://vidsrc.me/embed/`
- **Usage Locations**:
  - **Website**: `movie.js` (Line 358), `series.js` (Line 536).
  - **Mobile App**: `Detail.jsx` (Line 374).
- **Structure**:
  - Movies: `.../movie/{imdb_id}`
  - TV: `.../tv/{imdb_id}/{season}/{episode}`

### **YouTube (Trailers)**
- **Base URL**: `https://www.youtube.com/embed/`
- **Usage Locations**:
  - **Website**: `movie.js`, `series.js`.
- **Structure**: `.../embed/{yt_trailer_code}`

---

## 4. Internal API Layer (Website Proxy)

The `movie-app` hosts an Express-based proxy layer in `api/index.js` which simplifies external API calls for the front-end.

| Endpoint | Target API | Purpose |
| :--- | :--- | :--- |
| `/browse` | YTS | Aggregated genre filtering and sorting. |
| `/search` | YTS | Movie search with criteria. |
| `/suggestions` | YTS | Search-as-you-type autocomplete. |
| `/details` | YTS + TMDb | Merged movie data with enriched cast/crew. |

## 5. Consistency Check

| Feature | Website Status | Mobile Status | Sync Verification |
| :--- | :--- | :--- | :--- |
| **Movie Metadata** | Proxied (Express) | Direct (Accel.li) | **Inconsistent**. Mobile lacks TMDb enrichment. |
| **Series Metadata** | TVMaze (Direct) | TVMaze (Direct) | **Consistent**. |
| **Authentication** | Supabase | Supabase | **Consistent**. |
| **Watchlist** | Supabase | Supabase | **Consistent**. |
| **Video Player** | VidSrc (Iframe) | VidSrc (Iframe) | **Consistent**. |

> [!TIP]
> To ensure "perfect alignment", the Mobile App should eventually move to calling the Website's internal proxy endpoints (`/details`, etc.) instead of calling YTS mirrors directly. This will gain the TMDb enrichment logic current present only on the web.
