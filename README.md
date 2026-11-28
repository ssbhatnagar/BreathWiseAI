# BreatheWise AI

**Challenge:** Hack2Skill PromptWars Virtual Challenge 06 — Urban Air Quality Assistant.

BreatheWise AI is a responsive, GenAI-powered web application designed to help families and communities navigate urban air pollution and severe winter smog across mobile, tablet, and desktop devices.

> **Current Status:** Core product pillars **P1** (Outdoor Telemetry, Location, Deterministic Daily Routines, Optional Gemini Personalization), **P2** (Sensorless Indoor Air Quality Guidance), and **P3** (Hybrid Sustainability & Transparent Impact Estimates) are implemented with server-side credential isolation and strict deterministic fallback.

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

---

## P3 Hybrid Sustainability — Architecture & Impact Methodology

### 1. Architecture & Integration Boundaries

- **Shared Contracts & Validation:** [routine.ts](src/shared/types/routine.ts) defines `DailySustainabilityGuidanceResponse`, `SustainabilityRecommendation`, `SustainabilityImpactEstimate`, and optional `SustainabilityInput`; [routine.validator.ts](src/shared/validators/routine.validator.ts) validates optional `commuteDistanceKm` (`0–200`), `isRoundTrip`, and `carpoolOccupants` (`2–6`), excluding unconfirmed defaults and skipped onboarding steps.
- **Deterministic Engine:** [sustainability.service.ts](src/backend/services/sustainability.service.ts) generates and ranks sustainability guidance independently of React and Gemini across five categories:
  1. `public_transport` — Metro / Rail and intracity bus alternatives (preferring enclosed transit during elevated AQI).
  2. `carpool` — Workplace/shared ride recommendations for vehicle commuters.
  3. `trip_consolidation` — Batching household errands to reduce separate road trips.
  4. `sustainable_home` — Energy-aware household habits integrated with the Home Profile while strictly keeping air-quality safety above power saving.
  5. `lifestyle` — Low-waste daily habits, allowing active walking/cycling errands **only** when outdoor AQI is `GOOD` or `SATISFACTORY` without household sensitivity conflicts.
- **Optional Gemini Personalization:** [gemini-routine.service.ts](src/backend/services/gemini-routine.service.ts) attaches deterministic P3 context without raw GPS coordinates and validates optional `sustainabilitySummary` / `sustainabilityCategoryNotes` against strict CO2 claim guards, failing closed to deterministic P3 output whenever Gemini is unconfigured, times out, or produces ungrounded claims.
- **Frontend UI:** [SustainabilitySection.tsx](src/frontend/components/routine/SustainabilitySection.tsx) inside [DailyPlanView.tsx](src/frontend/components/routine/DailyPlanView.tsx) presents recommendations, an in-memory session checklist (no `localStorage`/`sessionStorage`), and an optional trip-distance estimator.

### 2. Emission Factors, Formula & Evidence Audit

Where a user confirms a **`Private Car / Cab`** commute and optionally enters a positive trip distance (`km`), `calculateTransportImpactEstimate` computes operational fuel-combustion (`tank-to-wheel`) `CO2` scenario differences using strictly verified India GHG Program Version 1.0 (2015) primary benchmarks ([India-Specific Road Transport Emission Factors PDF](https://shaktifoundation.in/wp-content/uploads/2017/06/WRI-2015-India-Specific-Road-Transport-Emission-Factors.pdf)):

| Mode | Published Factor | Exact Unit & Gas Boundary | Primary Source, Page / Table & Scope |
|---|---|---|---|
| `Private Car / Cab` | `0.140` | `kg CO2 / vehicle-km` (operational TTW `CO2`) | India GHG Program Road Factors (2015), Summary p. 9 & Table 5.3.1 Row 5, p. 28 — Petrol Hatchback `<1400 CC` with 8% CRRI real-driving uplift (`0.130` base). Assumes `1` rider per car unless divided across confirmed carpool riders. |
| `Public Bus / Transit` | `0.015161` | `kg CO2 / pax-km` (operational TTW `CO2`) | India GHG Program Road Factors (2015), Summary p. 10 & Sections 5.4 / 5.4.1, pp. 29–30 — Weighted State Road Transport Utility (SRTU) intracity average (excludes BRTS & intercity; never divided by occupancy). |
| `Two-Wheeler / Scooter` | Removed (qualitative only) | `N/A` (varies `0.0319–0.0597 kg CO2/vehicle-km` by CC) | Table 5.1.1, p. 24 spans `<100 CC` to `<500 CC`; no synthetic blended midpoint is assumed because onboarding does not collect engine CC. |
| `Metro / Rail` | Removed (qualitative only) | `N/A` (not covered in WRI 2015; boundary mismatch) | [India GHG Program Rail Factors (2015)](https://indiaghgp.org/sites/default/files/Rail%20Transport%20Emission.pdf), p. 8 explicitly excludes Mass Rapid Transit Systems (MRTS) from mainline rail (`0.007976 kg CO2/pax-km` suburban Indian Railways). |
| `Walking` / `Cycling` | `0` | `kg CO2 / vehicle-km` (**operational only**) | Operational tank-to-wheel boundary only (zero fuel combustion); does **not** represent zero full lifecycle emissions (manufacturing, maintenance, food-energy, end-of-life excluded). |

**Formula & Boundary Discipline:**
- **Public Bus shift:** `round2(effectiveDistanceKm * (baselineVehicleFactor / 1 - busPaxFactor))` (`kg CO2`), keeping operational TTW `CO2` boundaries consistent.
- **Carpooling:** divides **only** the `vehicle-km` car factor (`0.140 / carpoolOccupants`) before subtracting from `0.140`; `divideVehicleFactorByOccupants` explicitly throws on `pax-km` factors so per-passenger factors are never double-divided.
- **Trip avoidance:** `round2(effectiveDistanceKm * baselineVehicleFactor)` (`kg CO2`), where `effectiveDistanceKm = isRoundTrip ? commuteDistanceKm * 2 : commuteDistanceKm`.

### 3. Transparency & Known Limitations

- All `CO2` figures represent **operational fuel combustion only** (`tank-to-wheel`) and are explicitly labelled **`Estimated Potential Savings — Not Measured CO2 Reduction`**. They exclude fuel upstream extraction/refining (WTT), vehicle manufacturing/disposal lifecycle emissions, non-`CO2` GHGs, and real-world traffic conditions.
- **No fabricated defaults:** Missing or zero distance, missing/skipped commute mode, `Two-Wheeler / Scooter`, `Metro / Rail`, missing emission-factor table entries, or already-low-emission commutes omit numeric `kg CO2` calculations and display qualitative guidance instead.
- **No persistent storage or live routing:** Session checklists stay strictly in React memory (`resets on reload`); the app does not estimate real-time routes, traffic delays, ETAs, or purifier electricity kWh savings.
- **Environment variables:** P3 requires no additional environment variables or external paid APIs (`GEMINI_API_KEY` remains optional with deterministic fallback).
