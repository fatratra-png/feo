<div align="center">

<img src="./docs/readme/logo.png" alt="FEO" width="360" />

# Henoy ara.

**A free music player for Madagascar and everywhere else, built on YouTube's catalogue,<br />with an AI that composes playlists and never lets the music stop.**

[Open the web app](https://feo-swart.vercel.app) &nbsp;&nbsp;&nbsp; [Install on Android](https://github.com/fatratra-png/feo/releases/latest/download/feo.apk) &nbsp;&nbsp;&nbsp; [Run it locally](#getting-started)

<br />

<img src="./docs/readme/banner.webp" alt="FEO on desktop and mobile" width="100%" />

</div>

---

## What it does

| | |
| --- | --- |
| **Endless radio** | When the queue runs low, the AI picks what comes next from real YouTube mixes around your songs, with at most two songs per artist. If the AI is down, the mix itself takes over without a pause. |
| **A playlist from a sentence** | *"A night with friends in Tana, salegy and afro, building up."* The AI plans the genres, FEO gathers real songs for each, and the AI picks and orders 10, 20 or 30 of them. |
| **Search by description** | *"The 2010 World Cup song that goes waka waka."* The AI works out the song; FEO finds the best matching video. |
| **Mixes made for you** | The home page builds four mixes from what you finish, skip and like, and refreshes them in the background. |
| **Songs, not videos** | Films, radio dramas, sketches, full albums, concerts, shorts and hour-long compilations are filtered out. Titles and artists are cleaned of "official video", "lyrics", "ft." and friends. |
| **Your library** | Likes, editable playlists, history, a full-screen player with its queue, keyboard shortcuts, light and dark themes. |

---

## The look: a darkroom

FEO's interface is designed like a print room with the lights off.

- **A warm print-black ground**, never flat screen black, with tinted greys; the light theme is warm fibre paper.
- **Covers set square, like prints**, on hairline rules. Round shapes are kept for what you press to play.
- **Sofia Sans Extra Condensed** capitals for headings over **Figtree** for reading.
- **The logo's yellow is the only light**: it marks what you can press, never a whole section. On paper it turns deep ochre for text, so it stays readable.
- **One entrance, then stillness.** The landing's headline rises out of its lines and the hero image develops like a print. Inside the app, motion only confirms what you did. With *reduce motion* on, all of it is off.

<div align="center">
<img src="./docs/readme/mobile.webp" alt="FEO on mobile: search, now playing, AI studio" width="88%" />
<br />
<sub>The web app works on phones, and the Expo app runs natively on Android and iOS with background and lock-screen playback.<br />Screenshots predate the darkroom redesign.</sub>
</div>

---

## The AI only picks real songs

Free models invent songs. FEO never lets them: it gathers real candidates first, numbers them, and asks the model to **pick numbers**.

```
  "salegy pour une soirée"
          │
          ▼
  1. plan      the model names genres, search queries and seed songs
  2. gather    YouTube searches per genre + mixes around the seeds  →  up to 70 real songs
  3. pick      the model returns numbers from that list, in order
  4. balance   genres evened out, gaps filled from the pool, artists interleaved
```

Models answer through a chain sorted by measured latency, and anything that fails falls back to a non-AI result at once:

```
  AI_MODEL_FAST ─► AI_MODEL ─► AI_MODEL_ALT ─► AI_FALLBACK_MODEL
        │ all failed, timed out or out of quota
        ▼
  radio → the YouTube mix     playlist → the gathered pool     search → a regular search
```

| Choice | Why |
| --- | --- |
| **Picks, not names** | A model naming songs got 5 of 15 right on niche genres; picking from real candidates gets 15 of 15. |
| **Latency-aware routing** | Each model's real response time is tracked and the fastest is tried first. |
| **Reasoning off where possible** | Answers in seconds instead of a minute. Models that refuse to run without reasoning are retried with a low reasoning budget. |
| **Free models only** | OpenRouter's free tier allows 50 requests a day without credits; past that, the AI rests until the reset and every feature keeps working on its fallback. |
| **AI is optional** | Leave `LLM_API_KEY` empty and the app runs on the fallbacks alone. |

---

## Fast, despite YouTube

- **Search and mixes over plain HTTP** (YouTube's InnerTube API): one to two seconds for most searches, with yt-dlp kept as a fallback.
- **Stream URLs are remembered** in the database for their lifetime, so a song played before starts in milliseconds even after a restart, and the first songs of a search are resolved before you press play.
- **The audio proxy serves Range requests in slices** and resumes interrupted ones: seeking is instant and long songs never cut out.
- **When YouTube asks for a bot check**, yt-dlp pauses for 3 minutes and the API returns `503 YOUTUBE_BLOCKED`; clients switch to the YouTube embed at once.

---

## Getting started

### Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | ≥ 20 | Also used as yt-dlp's JavaScript runtime |
| PostgreSQL | any recent version | Local, or [Neon](https://neon.tech) |
| yt-dlp | ≥ 2026.10 **with extras** | `python3 -m pip install --user -U "yt-dlp[default]"` |

> [!IMPORTANT]
> `yt-dlp-ejs` and Node as the JavaScript runtime are **required**. Without them, YouTube cuts audio streams after about 1 MB.

### Web and API

```bash
git clone https://github.com/fatratra-png/feo.git && cd feo

cp apps/backend/.env.example apps/backend/.env    # DATABASE_URL, JWT_*, LLM_API_KEY…
npm --prefix apps/backend install
npm --prefix apps/web install

npm run dev:backend    # API → http://localhost:3001 (applies migrations on startup)
npm run dev:web        # web → http://localhost:5173
```

> [!WARNING]
> The backend loads the root `.env.local` **before** `apps/backend/.env`, and values already set are not overwritten.
> If the root file points to a hosted database, local development will use **that** database.

### Install the Android app

Every release ships a signed APK, no store involved:

```
https://github.com/fatratra-png/feo/releases/latest/download/feo.apk
```

It targets Android 7 and later (arm64 and 32-bit ARM) and talks to the hosted API. To build it yourself,
`npx expo prebuild -p android` then `./gradlew assembleRelease` with `EXPO_PUBLIC_API_URL` pointing at your API.
On iPhone, the same Expo project runs from `npx expo start`, or through EAS Build: an installable iOS build
needs an Apple developer account and a Mac (or EAS) to sign it, so no `.ipa` is published here.

### Mobile (Expo SDK 58)

```bash
cd apps/mobile
npm install
cp .env.example .env    # EXPO_PUBLIC_API_URL=http://<your-computer's-LAN-IP>:3001/api
npx expo start          # scan the QR code with Expo Go, or press w for the web preview
```

On a phone, `localhost` means the phone itself, so the API URL must point to the computer that runs the backend.

---

## Configuration

Everything lives in `apps/backend/.env`:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection (pooled on Neon) |
| `DATABASE_URL_UNPOOLED` | Direct connection used for migrations (Neon) |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Access and refresh token signing |
| `PORT`, `FRONTEND_URL` | API port, and allowed CORS origins (comma-separated) |
| `LLM_BASE_URL`, `LLM_API_KEY` | OpenRouter endpoint and key. Leave the key empty to run without AI |
| `AI_MODEL`, `AI_MODEL_FAST`, `AI_MODEL_ALT`, `AI_FALLBACK_MODEL` | The model chain |
| `AI_TIMEOUT_MS`, `AI_DAILY_LIMIT_PER_USER` | Per-call timeout and daily quota per user |
| `YTDLP_COOKIES` or `YTDLP_COOKIES_FROM_BROWSER` | Optional YouTube cookies (a `cookies.txt` file, or a browser name like `firefox`) |
| `YTDLP_COOKIES_B64` | Docker only: the same `cookies.txt`, base64-encoded. The entrypoint writes it to `/tmp` on startup — the way to add cookies on Render, whose IPs YouTube blocks |

The web app only needs `VITE_API_URL` at build time. It must not contain any secret.

---

## Keyboard shortcuts

| Key | Action | Key | Action |
| :---: | --- | :---: | --- |
| <kbd>Space</kbd> | Play / pause | <kbd>M</kbd> | Mute |
| <kbd>←</kbd> <kbd>→</kbd> | Seek 5 s | <kbd>S</kbd> | Shuffle |
| <kbd>Shift</kbd> + <kbd>←</kbd> <kbd>→</kbd> | Previous / next song | <kbd>L</kbd> | Repeat mode |
| <kbd>↑</kbd> <kbd>↓</kbd> | Volume | <kbd>/</kbd> | Search |
| <kbd>Esc</kbd> | Close the full-screen player | <kbd>Ctrl</kbd> + <kbd>K</kbd> | Search |

---

## Deployment

<table align="center">
  <tr>
    <td align="center" width="33%"><img src="https://cdn.simpleicons.org/vercel/f8d02e" width="30" height="30" alt="Vercel" /><br /><b>Web on Vercel</b><br /><sub>Root <code>apps/web</code>, Vite preset, SPA fallback in <code>vercel.json</code></sub></td>
    <td align="center" width="33%"><img src="https://cdn.simpleicons.org/render/f8d02e" width="30" height="30" alt="Render" /><br /><b>API on Render</b><br /><sub>Docker + <code>render.yaml</code> Blueprint, health check on <code>/api/health</code></sub></td>
    <td align="center" width="33%"><img src="https://cdn.simpleicons.org/postgresql/f8d02e" width="30" height="30" alt="PostgreSQL" /><br /><b>Database on Neon</b><br /><sub>Pooled URL for queries, direct URL for migrations</sub></td>
  </tr>
</table>

The API must be a **long-running Node service**, not a serverless function: it runs yt-dlp and streams audio
with Range requests. The full guide is in [`DEPLOYMENT.md`](DEPLOYMENT.md) (in French).

---

## Architecture

```
feo/
├── apps/
│   ├── backend/            Express · PostgreSQL · zod
│   │   └── src/
│   │       ├── routes.ts           every endpoint, including the sliced, Range-aware audio proxy
│   │       ├── services/
│   │       │   ├── innertube.ts    YouTube search and mixes over plain HTTP
│   │       │   ├── youtube.ts      songs-only filter, stream URLs (yt-dlp), caches, best match
│   │       │   ├── ai.ts           radio, prompt playlists, smart search, home mixes, all picked from real songs
│   │       │   ├── llm.ts          model chain with latency-based routing
│   │       │   ├── library.ts      likes, plays, taste profile
│   │       │   ├── playlists.ts    playlist CRUD
│   │       │   └── auth.ts         JWT access and refresh tokens
│   │       └── migrate.ts          migrations applied on startup
│   ├── web/                React 19 · Vite · Tailwind v4 · Zustand · TanStack Query
│   │   └── src/
│   │       ├── stores/player.ts            queue, shuffle, repeat, radio
│   │       └── components/player/          AudioEngine, PlayerBar, NowPlaying
│   └── mobile/             Expo SDK 58 · React Native · React Navigation · expo-audio
│       └── src/theme/tokens.ts     same design tokens as the web
└── packages/shared/        shared types, constants and utilities
```

---

## Tests

```bash
npm test                                 # backend (Mocha + Chai) then web (Vitest)
npm --prefix apps/web run test:watch
npm --prefix apps/backend run typecheck
```

The backend tests cover title and artist clean-up, JSON extraction from model output, latency-based model ordering,
the AI's picks from numbered candidates, best-match selection (which rejects covers and compilations), artist diversity
and Range parsing. The web tests cover the player store and the embed fallback. End-to-end tests run in Cypress.
See [`TESTING.md`](TESTING.md).

---

<div align="center">

<img src="./docs/readme/logo.png" alt="" width="140" />

<sub><b>Henoy ara.</b> Press play, the AI keeps the music going.</sub>

</div>
