# BreatheWise AI

**Challenge:** Hack2Skill PromptWars Virtual Challenge 06 — Urban Air Quality Assistant

BreatheWise AI is a responsive, GenAI-assisted web application that turns hyperlocal outdoor air quality telemetry, household sensitivities, home ventilation context, and daily routines into clear, personalized, non-medical exposure mitigation and low-emission guidance across mobile, tablet, and desktop screens.

> **Core Product Principle:** *Ask less, understand better, recommend better.*  
> All three pillars — **P1** (Outdoor Telemetry, Location & Low-Emission Daily Routines), **P2** (Sensorless Indoor Air Quality Guidance), and **P3** (Hybrid Sustainability & Transparent CO2 Impact Estimates) — run with strict server-side credential isolation, safety guardrails, and deterministic rule-based fallback whenever external AI/data providers degrade.

---

## 1. Chosen Vertical

**Urban Air Quality, Environmental Health & Sustainable Daily Mobility (Consumer Clean-Air Guidance — India Context)**

Severe urban pollution and winter smog impact every household differently depending on local station AQI, commute mode, home ventilation/cooking practices, and member-level sensitivities (children `< 12 yrs`, older adults, asthma/sensitive airways, cardiac sensitivity, seasonal allergies, or pregnancy care). Generic "AQI = 250, stay inside" alerts fail families because they ignore household constraints and practical trade-offs. BreatheWise AI translates Indian NAQI station readings into realistic, safe, action-oriented daily decisions.

---

## 2. Approach & Core Logic

### Why Hybrid Deterministic + Guardrailed GenAI (Two-Stage Architecture)
Pure LLM prompts risk hallucinating pollutant readings, inventing medical advice, or returning inconsistent formatting. Pure static checklists feel rigid across diverse Indian households. BreatheWise AI combines both:

1. **Verified Telemetry & Strict Input Provenance:**
   - Only user-confirmed or user-modified onboarding fields (`user_confirmed` / `user_modified`) are forwarded to recommendation engines (`default_untouched` and `skipped` steps are excluded via `fieldProvenance`).
   - Outdoor AQI is calculated server-side using official Indian NAQI sub-index formulas from CPCB (`data.gov.in`) observations, optionally enriched with verified government stations from OpenAQ v3 (`VERIFIED_GOVT_PROVIDERS` only).
2. **Deterministic Rule Baseline First:**
   - Dedicated rule engines for P1, P2, and P3 compute safe, severity-tiered guidance independent of Gemini and React.
   - Domain separation is strictly enforced: **P1/P2 address personal/household exposure reduction**, while **P3 addresses tailpipe/energy emission reduction**. Walking or cycling is never recommended during poor AQI or sensitive-member conflicts.
3. **Coordinated Two-Stage AI Synthesis (With Fail-Closed Guardrails):**
   - **Stage 1 (`POST /api/recommendations/generate`):** Runs **one** coordinated server-side Gemini call (`gemini-flash-lite-latest`, structured JSON schema) to generate tailored P1, P2, and P3 card sets together, rather than 3 uncoordinated LLM requests.
   - **Stage 2 (`POST /api/recommendations/final-plan`):** Synthesizes only the recommendations selected by the user across P1, P2, and P3 into one unified executive summary, prioritized action plan, and time-windowed daily schedule (`morning`, `commute` / `midday`, `evening`).
   - **Guardrails & Fallback (`violatesSafetyGuardrails`):** Medical diagnoses, prescription/dosage claims, raw GPS coordinates, or ungrounded CO2 claims are rejected; invalid/unsafe AI output falls back seamlessly to deterministic rules.

---

## 3. How the Solution Works (End-to-End Flow)

1. **Guided 6-Step Onboarding (`/onboarding/*`):**
   - **Welcome (`/onboarding/welcome`):** Introduces the privacy-safe, non-medical scope.
   - **Location & Outdoor AQI (`/onboarding/location`):** Supports explicit browser **GPS** (enriched cleanly via Mappls reverse-geocode) or **Manual City Search** (GeoNames reference coordinates + optional Mappls autosuggest). Distinguishes GPS `PRECISE` vs manual `CITY` granularity and displays station distance, dominant pollutant, freshness (`FRESH` / `STALE` / `UNAVAILABLE`), and honest NAQI status.
   - **Household (`/onboarding/household`):** Individual member cards (name/role, age group, member-specific sensitivities with `"Pregnancy Care"` automatically excluded/sanitized for `child` `< 12 yrs`, plus pets/allergens).
   - **Home Context (`/onboarding/home`):** Home type, rooms/layout, ventilation habits, kitchen fuel/exhaust, cleaning habits (e.g., dry sweeping vs wet mopping), and purifier/AC context.
   - **Adaptive Lifestyle & Routine (`/onboarding/routine`):** Captures adaptive fields based on selected lifestyle categories (`Office Worker`, `Remote Worker`, `Student`, `Homemaker`, `Retired`, `Outdoor Activities`), commute mode, distance, and return windows without redundant questions.
   - **Review (`/onboarding/review`):** Displays confirmed vs skipped/default summary before generation.
2. **Coordinated Generation Progress Screen (`/onboarding/completion`):**
   - Read-only progress screen that initializes safely after client Redux hydration and executes a single Stage 1 request covering P1, P2, and P3 before routing to recommendations.
3. **Unified P1 / P2 / P3 Workspace (`/recommendations` & `/recommendations/p1|p2|p3`):**
   - Presents P1, P2, and P3 cards side-by-side/tabbed on one unified screen so users can review why each card fits, drop irrelevant items, and select actions for their final plan.
4. **Unified Final Report (`/daily-plan`):**
   - Synthesizes selected actions via Stage 2 into a printable/trackable personal report with daily status tracking (`Planned` / `Completed`), custom action notes, and priority ordering.

---

## 4. Three Product Pillars — Implementation & Testing

### Pillar P1 — Outdoor Telemetry, Location & Low-Emission Daily Routines
- **What it does:** Resolves GPS or Indian city reference coordinates, retrieves CPCB (`data.gov.in`) and verified government OpenAQ v3 observations, selects the nearest eligible station, computes Indian NAQI severity (`GOOD` through `SEVERE` + `UNAVAILABLE`), and recommends exposure-safe commute timing, mask/route precautions, and low-emission transport options.
- **Core modules:**
  - Providers: `cpcb.provider.ts`, `openaq.provider.ts`, `geonames.provider.ts`, `mappls.provider.ts`, `mappls-autosuggest.provider.ts`, `gemini.provider.ts`
  - Services & Routes: `air-quality.service.ts`, `aqi-calculator.service.ts`, `station-selector.service.ts`, `p1-routine.service.ts`, `routine-rules.service.ts`, `routine-context.service.ts`, `daily-routine.service.ts`, `gemini-routine.service.ts` -> `/api/air-quality/outdoor`, `/api/location/*`, `/api/recommendations/daily-routine`
- **Testing performed:**
  - **Unit (`tests/unit/`):** `p1a.air-quality-service.test.ts`, `p1a.aqi-calculator.test.ts`, `p1a.cpcb-provider.test.ts`, `p1a.freshness.test.ts`, `p1a.station-selector.test.ts`, `hybrid.dual-source.test.ts`, `hybrid.openaq-provider.test.ts`, `b2.gps-acquisition.test.tsx`, `b3.mappls-reverse-geocode.test.ts`, `b4.city-search-ui.test.tsx`, `b4.mappls-autosuggest.test.ts`, `b5.geonames-geocoding.test.ts`, `b5.manual-location-ui.test.tsx`, `b6.location-onboarding-ui.test.tsx`, `b6.location-orchestration.test.tsx`, `b6.outdoor-air-quality-hook.test.tsx`, `p1.adaptive-onboarding-ui.test.tsx`, `p1.daily-plan-p1-views.test.tsx`, `p1.low-emission-routines.test.ts`, `p1c.*` (context, rules, validator, client, UI, safety matrix), `p1d.*` (Gemini provider, prompt/response validation, preference matrix, security).
  - **Integration (`tests/integration/`):** `b3.reverse-geocode.integration.test.ts`, `b6.outdoor-air-quality.route.test.ts`, `p1a.cpcb-air-quality.integration.test.ts`, `p1.low-emission-daily-routine.route.test.ts`, `p1c.daily-routine.route.test.ts`, `p1d.daily-routine-ai.route.test.ts`.
  - **E2E specs (`tests/e2e/`):** `b6.onboarding-location.spec.ts`, `p1.low-emission-routines.spec.ts`, `p1c.daily-routine.spec.ts`, `p1d.daily-routine-ai.spec.ts`.

---

### Pillar P2 — Sensorless Indoor Air Quality Guidance
- **What it does:** Delivers actionable indoor mitigation without requiring smart air monitors—tailoring cross-ventilation vs sealed-window schedules against outdoor AQI, cooking fume exhaust, wet-mopping dust control, purifier/AC mode adjustments, and vulnerability alerts for children, seniors, asthma/cardiac conditions, or pregnancy care.
- **Core modules:**
  - Services & UI: `indoor-guidance.service.ts`, `pillar-bundle.service.ts` (`p2Recommendations`), `FinalPlanWorkspace.tsx`, `/recommendations/p2`, `/api/recommendations/generate`
- **Testing performed:**
  - **Unit (`tests/unit/`):** `p2.indoor-guidance.test.ts`, `p2.indoor-ui.test.tsx`, plus cross-pillar & defect coverage in `revised.branch-boost-backend.test.ts`, `revised.branch-boost-onboarding-ui.test.tsx` (verifying `child < 12` `"Pregnancy Care"` filtering), `revised.branch-boost-recommendations-ui.test.tsx`, `revised.mvp-scenarios-and-defects.test.tsx`, `revised.coverage-completion.test.tsx`, `revised.validator-and-services-branches.test.ts`.
  - **Integration (`tests/integration/`):** `p2.daily-routine-indoor.route.test.ts`, `recommendations.bundle-and-final.route.test.ts`.
  - **E2E spec (`tests/e2e/`):** `p2.indoor-guidance.spec.ts`.

---

### Pillar P3 — Hybrid Sustainability & Transparent CO2 Impact Methodology
- **What it does:** Recommends practical, non-preachy emissions-reduction habits across five categories (`public_transport`, `carpool`, `trip_consolidation`, `sustainable_home`, `lifestyle`) and calculates transparent operational `kg CO2` comparisons where verified emission factors exist—never compromising respiratory safety for carbon savings.
- **Core modules:**
  - Services & UI: `sustainability.service.ts`, `SustainabilitySection.tsx`, `pillar-bundle.service.ts` (`p3Recommendations`), `/recommendations/p3`, `/api/recommendations/generate`, `/api/recommendations/final-plan`
- **Testing performed:**
  - **Unit (`tests/unit/`):** `p3.sustainability.test.ts` (formula bounds, carpool division guardrails, missing factor handling), `p3.sustainability-ui.test.tsx`, plus Stage 1/Stage 2 & telemetry checks in `revised.branch-boost-backend.test.ts` and `revised.branch-boost-recommendations-ui.test.tsx`.
  - **Integration (`tests/integration/`):** `p3.daily-routine-sustainability.route.test.ts`, `recommendations.bundle-and-final.route.test.ts`.
  - **E2E spec (`tests/e2e/`):** `p3.sustainability.spec.ts`.

#### Emission Factors, Formula & Evidence Audit (P3)
Where a user confirms a **`Private Car / Cab`** commute and optionally enters a positive trip distance (`km`), `calculateTransportImpactEstimate` computes operational fuel-combustion (`tank-to-wheel`) `CO2` scenario differences using strictly verified India GHG Program Version 1.0 (2015) primary benchmarks ([India-Specific Road Transport Emission Factors PDF](https://shaktifoundation.in/wp-content/uploads/2017/06/WRI-2015-India-Specific-Road-Transport-Emission-Factors.pdf)):

| Mode | Published Factor | Exact Unit & Gas Boundary | Primary Source, Page / Table & Scope |
|---|---|---|---|
| `Private Car / Cab` | `0.140` | `kg CO2 / vehicle-km` (operational TTW `CO2`) | India GHG Program Road Factors (2015), Summary p. 9 & Table 5.3.1 Row 5, p. 28 — Petrol Hatchback `<1400 CC` with 8% CRRI real-driving uplift (`0.130` base). Assumes `1` rider per car unless divided across confirmed carpool riders. |
| `Public Bus / Transit` | `0.015161` | `kg CO2 / pax-km` (operational TTW `CO2`) | India GHG Program Road Factors (2015), Summary p. 10 & Sections 5.4 / 5.4.1, pp. 29–30 — Weighted State Road Transport Utility (SRTU) intracity average (excludes BRTS & intercity; never divided by occupancy). |
| `Two-Wheeler / Scooter` | Removed (qualitative only) | `N/A` (varies `0.0319–0.0597 kg CO2/vehicle-km` by CC) | Table 5.1.1, p. 24 spans `<100 CC` to `<500 CC`; no synthetic blended midpoint is assumed because onboarding does not collect engine CC. |
| `Metro / Rail` | Removed (qualitative only) | `N/A` (not covered in WRI 2015; boundary mismatch) | [India GHG Program Rail Factors (2015)](https://indiaghgp.org/sites/default/files/Rail%20Transport%20Emission.pdf), p. 8 explicitly excludes Mass Rapid Transit Systems (MRTS) from mainline rail (`0.007976 kg CO2/pax-km` suburban Indian Railways). |
| `Walking` / `Cycling` | `0` | `kg CO2 / vehicle-km` (**operational only**) | Operational tank-to-wheel boundary only (zero fuel combustion); does **not** represent zero full lifecycle emissions (manufacturing, maintenance, food-energy, end-of-life excluded). |

- **Formula & Boundary Discipline:**
  - **Public Bus shift:** `round2(effectiveDistanceKm * (baselineVehicleFactor / 1 - busPaxFactor))` (`kg CO2`), keeping operational TTW `CO2` boundaries consistent.
  - **Carpooling:** divides **only** the `vehicle-km` car factor (`0.140 / carpoolOccupants`) before subtracting from `0.140`; `divideVehicleFactorByOccupants` throws explicitly on `pax-km` factors so per-passenger factors are never double-divided.
  - **Trip avoidance:** `round2(effectiveDistanceKm * baselineVehicleFactor)` (`kg CO2`), where `effectiveDistanceKm = isRoundTrip ? commuteDistanceKm * 2 : commuteDistanceKm`.

---

## 5. Cross-Cutting Verification & Quality Metrics

Verified on commit `714ed07` across the full unit, integration, static analysis, and build pipeline:

- **Jest Unit & Integration (`npm run test:coverage -- --runInBand`):** **72 / 72 suites passed**, **533 / 533 tests passed**
  - **Statements:** `98.95%` | **Branches:** `95.11%` | **Functions:** `98.43%` | **Lines:** `98.95%` (meets the configured `95%` global threshold across all four metrics in `jest.config.ts`)
- **Cross-Cutting Test Suites:** `foundation.ui.test.tsx`, `health.route.test.ts`, `phase6.security-verification.test.ts`, `security.credentials.test.ts`, `boundaries.test.tsx`, `phase6.cache-and-providers.test.ts`, `phase6.quality-and-perf.test.tsx`, `slice2.*`, `layout.test.tsx`, `page.test.tsx`, `ui.*`, plus `9` Playwright E2E/responsive specs under `tests/e2e/` (`smoke.spec.ts`, `phase6.a11y-and-responsive.spec.ts`, `slice2.onboarding-seven-screens.spec.ts`, and pillar specs).
- **ESLint (`npm run lint`) & TypeScript (`npm run typecheck`):** `0` errors, `0` warnings.
- **Production Build (`npm run build`):** Next.js `16.4.6` (Turbopack) compiled cleanly across all `22` App Router routes.
- **SonarCloud Quality Gate:** **PASS** (`97.4%` coverage on new code, `0.3%` duplication, `0` security hotspots).

---

## 6. Key Assumptions Made

1. **No Indoor Hardware Sensors:** Users are assumed not to own indoor PM2.5 monitors; P2 never fabricates numeric indoor AQI values and stays guidance-based.
2. **Non-Medical Scope:** All air-quality and sensitivity recommendations (including asthma, cardiac, allergy, child `< 12`, and pregnancy profiles) are preventive lifestyle guidance only, never medical diagnoses or prescriptions.
3. **Strict Operational TTW CO2 Boundary:** Numeric CO2 savings represent operational tailpipe fuel combustion (`kg CO2`) only (`Estimated Potential Savings — Not Measured CO2 Reduction`), excluding upstream fuel production (WTT), vehicle manufacturing, traffic congestion, and purifier kWh savings.
4. **Zero Synthetic Defaults:** Unconfirmed defaults, skipped onboarding steps, missing commute distances, or unmodeled vehicle categories (e.g., two-wheeler CC class, MRTS metro factors) are omitted from backend calculations and numeric CO2 estimation.
5. **Station Proximity vs Street Hyperlocal Microclimate:** Manual city search resolves to GeoNames city reference points rather than street-level GPS, and both paths reflect the nearest eligible CPCB/government station observation rather than micro-street sensors.
6. **Client-Side Session Persistence & Stateless APIs:** User onboarding, selections, and daily plan status live in client Redux + browser storage without requiring user accounts or a server database, while provider calls use bounded in-memory TTL caches server-side.
7. **Indian Hosting Region for `api.data.gov.in`:** Because NIC's `data.gov.in` gateway restricts or resets connections from US cloud IP ranges (such as Vercel default `iad1`), serverless deployment should configure Function Region **`bom1` (Mumbai, India)**. Optional `OPENAQ_API_KEY` supplements CPCB using verified government stations only.

---

## 7. Tech Stack & Project Structure

| Layer | Technology |
|---|---|
| Application | Next.js `16.4.6` (App Router, Turbopack) |
| Frontend & State | React `19`, TypeScript, Redux Toolkit |
| Styling | CSS Custom Properties + CSS Modules (Atmospheric Obsidian) |
| Icons | `lucide-react` |
| Backend | Next.js Route Handlers + server-side services, providers & validators |
| Unit & Integration Testing | Jest + React Testing Library (`72` suites, `533` tests) |
| End-to-End & Responsive Testing | Playwright (`9` specs across `320px`–`1440px`) |
| Code Quality | ESLint + TypeScript strict mode + SonarCloud LCOV coverage |

```text
src/
  app/
    api/
      air-quality/outdoor/route.ts
      health/route.ts
      location/{autosuggest,manual-geocode,reverse-geocode}/route.ts
      recommendations/{daily-routine,final-plan,generate}/route.ts
    daily-plan/page.tsx
    onboarding/{welcome,location,household,home,routine,review,completion}/page.tsx
    recommendations/{page.tsx,p1/page.tsx,p2/page.tsx,p3/page.tsx}
  backend/
    providers/      # CPCB, OpenAQ v3, GeoNames, Mappls, Gemini (server-only)
    services/       # Air quality, NAQI, P1/P2/P3 engines, Stage 1 & Stage 2 synthesis
    validators/     # Strict server-only env & payload validation
    utils/          # Bounded TTL cache & API response wrappers
  frontend/
    components/     # Onboarding, location telemetry, unified workspaces, final report
    services/       # Client API wrappers & session context
    store/          # Redux Toolkit slices, hydration guards & persistence
  shared/
    constants/      # App constants & enums
    types/          # Shared API, location & routine contracts
    validators/     # Cross-boundary request & schema validators
tests/
  unit/             # L0 unit & component tests
  integration/      # L1 route & integration tests
  e2e/              # Playwright E2E, a11y & responsive viewport specs
```

---

## 8. Getting Started & Environment Configuration

### Prerequisites
- Node.js `20+` (configured/tested on `26.x`; Vercel LTS `22.x`/`24.x` also supported)
- npm `10+`

### Environment Variables (Server-Only — Never `NEXT_PUBLIC_*`)
Copy `.env.example` to `.env.local` for local development or configure in Vercel **Project Settings → Environment Variables**:

| Variable | Requirement | Purpose |
|---|---|---|
| `DATA_GOV_IN_API_KEY` | **Required for live AQI** | Primary CPCB (`api.data.gov.in`) outdoor observations |
| `GEONAMES_USERNAME` | **Required for city search** | GeoNames manual Indian city coordinate lookup |
| `GEMINI_API_KEY` *(or `GEMINI_KEY`)* | Optional (fallback built-in) | Coordinated Stage 1 & Stage 2 Gemini personalization |
| `MAPPLS_REST_KEY` | Optional (degrades cleanly) | GPS reverse-geocoding & city autosuggest |
| `OPENAQ_API_KEY` | Optional (CPCB-only fallback) | Hybrid OpenAQ v3 verified government station readings |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-flash-lite-latest` |
| `APP_NAME` | Optional | Defaults to `BreatheWise AI` |

> **Vercel Deployment Note:** Set **Project Settings → Functions → Function Regions** to **Mumbai, India (`bom1`)** and redeploy so server requests to `api.data.gov.in` do not route through US regions (`iad1`).

### Commands

```bash
npm install
npm run dev          # Start local dev server at http://localhost:3000
npm run lint         # ESLint checks
npm run typecheck    # TypeScript strict checks (tsc --noEmit)
npm run test:coverage -- --runInBand  # Full Jest suite + LCOV coverage (95% threshold)
npm run build        # Production Next.js build
npm run start        # Run production server
npm run test:e2e     # Playwright E2E & responsive checks
```
