# BreatheWise AI

**Challenge:** Hack2Skill PromptWars Virtual Challenge 06 — Urban Air Quality Assistant.

BreatheWise AI is a responsive, GenAI-powered web application designed to help families and communities navigate urban air pollution and severe winter smog across mobile, tablet, and desktop devices.

> **Current Status:** Shared **Foundation (`F1`–`F6`)** complete. Product pillars (`P1`, `P2`, `P3`), onboarding flows, external AQI providers, AI providers, database persistence, and authentication are intentionally deferred to upcoming approved phases.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Application | Next.js (App Router, Turbopack) |
| Frontend | React + TypeScript |
| Styling | Native CSS Custom Properties + CSS Modules (Atmospheric Obsidian) |
| Icons | `lucide-react` |
| Backend | Next.js Route Handlers + server-side services/validators |
| Unit & Integration Testing | Jest + React Testing Library |
| End-to-End & Responsive Testing | Playwright (`320px`–`1440px` matrix) |
| Code Quality | ESLint + TypeScript strict mode + SonarQube-ready `lcov` coverage |

---

## Project Structure

```text
src/
  app/
    layout.tsx
    page.tsx
    globals.css
    loading.tsx
    error.tsx
    global-error.tsx
    not-found.tsx
    api/
      health/
        route.ts
  frontend/
    components/
      layout/
      ui/
    styles/
      tokens.css
    hooks/
  backend/
    services/
    validators/
    utils/
    providers/
    repositories/
    types/
  shared/
    constants/
    types/
    utils/
tests/
  unit/
  integration/
  e2e/
public/
  assets/
```

### Architectural Rules

- **Strict separation:** Backend code under `src/backend/` must never be imported into client components.
- **Server-side configuration:** Keep server-only environment variables and future secrets strictly on the server (`src/backend/validators/env.ts`).
- **Offline-safe font strategy:** Uses system geometric sans and tabular monospace CSS font tokens (`--font-sans`, `--font-mono`) with zero external font network dependencies.

---

## Getting Started

### Prerequisites

- Node.js 20+ (tested on Node.js 26)
- npm 10+

### Installation

1. Install dependencies:

   ```bash
   npm install
   ```

2. (Optional) Copy `.env.example` to `.env.local` if you want to override server-only configuration:

   ```bash
   cp .env.example .env.local
   ```

3. (Optional, for Playwright browser tests) Install Playwright Chromium:

   ```bash
   npx playwright install chromium
   ```

### Running Locally

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

Verify the health-check endpoint:

```bash
curl http://localhost:3000/api/health
```

Expected response (`200 OK`):

```json
{
  "ok": true,
  "data": {
    "status": "ok",
    "service": "BreatheWise AI",
    "timestamp": "2026-11-25T20:15:00.000Z"
  }
}
```

### Production Build

```bash
npm run build
npm run start
```

---

## Quality & Testing Scripts

| Command | Description |
|---|---|
| `npm run lint` | Run ESLint checks |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run Jest unit (L0) and integration (L1) tests |
| `npm run test:coverage` | Run Jest with coverage report (95%+ line target, outputs `coverage/lcov.info` for SonarQube) |
| `npm run test:e2e` | Run Playwright E2E, accessibility, and responsive viewport tests |
