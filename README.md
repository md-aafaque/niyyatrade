# NiyyaTrade — Trade with Intention. Invest with Ethics.

> A compliance-aware paper-trading platform. Simulate real portfolios with real market data, and have every trade evaluated against pluggable, explainable ethical frameworks (Halal AAOIFI, ESG, BDS) or one you build yourself.

[![Live demo](https://img.shields.io/badge/live%20demo-niyyatrade.vercel.app-22c55e)](https://niyyatrade.vercel.app)
[![Frontend](https://img.shields.io/badge/frontend-Next.js%2016-black)](./frontend)
[![Backend](https://img.shields.io/badge/backend-NestJS%2011-red)](./backend)
[![Database](https://img.shields.io/badge/database-PostgreSQL%2016-blue)](./docker-compose.yml)
[![Cache](https://img.shields.io/badge/cache-Redis%207-red)](./docker-compose.yml)
[![TypeScript](https://img.shields.io/badge/language-TypeScript%205-3178c6)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/license-all%20rights%20reserved-lightgrey)](#22-disclaimer--license)

**Live demo: [niyyatrade.vercel.app](https://niyyatrade.vercel.app).** No sign-up needed to look around.

**Try it in two minutes**

1. Look up a ticker as a guest (`AAPL`, `RELIANCE`, `MO`) and read its verdict under each framework, rule by rule.
2. Create a free account for $100,000 of virtual cash, then trade: market orders while the exchange is open, limit orders at any time.
3. Open **Compliance → Create Custom**, build your own framework, preview it on any ticker, and save it to screen your portfolio.

> The API runs on a free host that sleeps when idle, so the first visit after a quiet spell takes 30–60 seconds; the site shows a "Waking the server" banner meanwhile.

| Explainable verdicts, side by side | Portfolio with compliance health |
|---|---|
| ![AAPL under ESG, AAOIFI and BDS: AAOIFI reports insufficient data rather than guessing](docs/screenshots/asset-compliance.jpg) | ![Portfolio with positions, P&L and a compliance gauge](docs/screenshots/portfolio.jpg) |
| **Build your own framework** | **Landing page** |
| ![Custom framework builder previewing MO](docs/screenshots/framework-builder.jpg) | ![Landing page with ticker lookup](docs/screenshots/landing.jpg) |

---

## Table of Contents

- [Start here — pick your lens](#start-here--pick-your-lens)
- [1. What is NiyyaTrade?](#1-what-is-niyyatrade)
- [2. Why it matters](#2-why-it-matters)
- [3. Feature tour](#3-feature-tour)
- [4. Core IP I — Compliance Framework Engine](#4-core-ip-i--compliance-framework-engine)
- [5. Core IP II — Paper-Trading Engine](#5-core-ip-ii--paper-trading-engine)
- [6. Market-Data System](#6-market-data-system)
- [7. Architecture](#7-architecture)
- [8. Tech stack](#8-tech-stack)
- [9. Database design](#9-database-design)
- [10. API reference](#10-api-reference)
- [11. Frontend tour](#11-frontend-tour)
- [12. Security, observability & performance](#12-security-observability--performance)
- [13. Getting started](#13-getting-started)
- [14. Development workflows](#14-development-workflows)
- [15. Deployment](#15-deployment)
- [16. Product & business model](#16-product--business-model)
- [17. For recruiters](#17-for-recruiters)
- [18. For founders](#18-for-founders)
- [19. Documentation index](#19-documentation-index)
- [20. Roadmap](#20-roadmap)
- [21. Contributing](#21-contributing)
- [22. Disclaimer & license](#22-disclaimer--license)

---

## Start here — pick your lens

| If you are a… | Read this first | What you'll see |
|---|---|---|
| **Recruiter / hiring manager** | [§17 For recruiters](#17-for-recruiters) → [§4 Compliance Engine](#4-core-ip-i--compliance-framework-engine) → [§7 Architecture](#7-architecture) | System design, fintech correctness, modern React, and 32 design docs. |
| **Founder / investor** | [§2 Why it matters](#2-why-it-matters) → [§16 Product & business model](#16-product--business-model) → [§18 For founders](#18-for-founders) | Underserved $4.5T Islamic-finance market, defensible plugin moat, freemium + B2B API economics at an estimated ~$0.035/user/mo. |
| **Developer** | [§7 Architecture](#7-architecture) → [§13 Getting started](#13-getting-started) → [§9 Database design](#9-database-design) → [§10 API reference](#10-api-reference) | Modular NestJS monolith, Next.js 16 App Router, Prisma 7 + Postgres, Redis caching, Zod anti-corruption layer. |

**The 10-minute test:** search a stock → switch frameworks → read a rule-by-rule compliance explanation → place a paper trade → watch the portfolio update. If the Compliance Engine isn't the most memorable part, this README failed.

---

## 1. What is NiyyaTrade?

Most paper-trading simulators teach mechanics: click buy, watch a number go up. NiyyaTrade teaches **thinking**.

Every investing action flows through a **Compliance Framework Engine** — a pluggable, compiler-style pipeline that evaluates a stock against real investment frameworks, does the math at runtime, and explains itself in plain English:

> **Carnival (CCL) under AAOIFI: Non-compliant.** *"Total debt of $24.3B divided by market capitalization of $38.7B equals 62.7%. This is at or above the 33% threshold."* (the engine's output on live data, 31 December 2026)

### Positioning

| Dimension | Typical simulators | NiyyaTrade |
|---|---|---|
| Trade execution | Place order → see result | Place order → evaluate against framework → explain decision → execute → show reasoning |
| Education | Separate "Learn" tab with articles | Embedded, contextual, decision-specific — you can't trade without learning |
| Compliance | None, or a boolean `is_halal` flag | Multi-framework, configurable, explainable, fully audited |
| Frameworks | None | Pluggable engine — add ESG, Value, or Custom without touching engine, API, or UI |
| Transparency | "Trade rejected" | Each rule's threshold, actual value and plain-English explanation, data coverage, audit trail |

### What it is / is not

- **Is:** a virtual investing OS — simulation + financial analysis + embedded education + pluggable evaluation + transparent decisions.
- **Is not:** a broker (no real money, no order routing, no license), a crypto exchange, a day-trading terminal, or a religious website. The platform is secular technology; Halal is one flagship framework among many.

---

## 2. Why it matters

1. **Underserved market.** ~$4.5T in global Islamic-finance assets, plus a large ESG-conscious investor base, with no simulator offering transparent, explainable Shariah screening. Word-of-mouth potential is high.
2. **Commodity trap avoided.** Virtual orders, charts, and portfolio tables are table stakes. The moat is the **"why" layer**: rule-by-rule explanations with audit trails.
3. **Trust is the product.** In ethics-driven investing, a false "Compliant" verdict is worse than a crash. The engine fails closed to `INSUFFICIENT_DATA` rather than guessing (see §4).
4. **Architecture compounds.** JSONB-driven rule configs, framework-agnostic UI contracts, and bounded contexts mean new frameworks (ESG, Dividend, Value, Custom) ship as data + 2–3 classes, not rewrites.

Design influences (studied, never cloned): TradingView (density), Zerodha Kite (simplicity), Groww (onboarding), Robinhood (delight), Linear (keyboard-first Cmd+K), Stripe (tables), Vercel (dark mode craft).

---

## 3. Feature tour

### Compliance & frameworks
- **4 frameworks out of the box:** `Standard` (no filters), `ESG` (fossil-fuel and aerospace & defense industry screens, a tobacco/alcohol company list, and two disclosed criteria that have no data source yet), `Halal AAOIFI` (industry screen, debt and interest-income ratios), and `BDS Divestment` (company list).
- **Custom frameworks:** users build their own from the same rule plugins (industry screen, debt ratio, interest income, excluded companies), set thresholds, preview the verdict on any ticker, and save it; it is private to them and screens every asset page and their portfolio.
- **Per-asset evaluation** with verdicts `COMPLIANT` / `NON_COMPLIANT` / `INSUFFICIENT_DATA`, per-rule pass/fail with the actual value and threshold, plain-English explanations, and data coverage.
- **Framework switching** with instant re-evaluation; **user overrides** for thresholds (e.g., a 30% debt limit instead of 33.33%).
- **Compliance history:** every evaluation by a signed-in user is persisted as a `ComplianceAudit` (the framework, the verdict, each rule's result with its actual value, and the time).
- **Portfolio compliance score** aggregated across positions.

### Paper trading
- **$100,000 virtual cash** on signup (`availableCashCents` as `BIGINT` cents).
- **Market + limit orders** with `PENDING → EXECUTED / FAILED / CANCELLED` lifecycle: market orders fill while the exchange is open, limit orders are accepted any time and filled by a 2.5 s order watcher during market hours, expiring after 7 days.
- **Fractional shares** via `DECIMAL(15,6)` + `decimal.js` — no floating-point dust.
- **ACID ledger:** volume-weighted average cost basis, immutable `Transaction` rows, reconstructable history for statements/tax later.
- **Short-sell guard** for Halal mode; cross-currency trades with FX conversion (no balance corruption).

### Market data & portfolio
- **Real-time-ish quotes + candles + search** across NASDAQ, NYSE, NSE, BSE, LSE and more (a 10,800-ticker universe), with `ExchangeBadge` and `MarketStatusBadge` (Open / Closed / Pre / After-hours).
- **Multi-currency portfolios** (USD base + user currency) via daily `FxDailyRate` snapshots with stale-cache fallback. Company figures are shown in the trading currency: statements reported in another one (Infosys in USD, Shell in USD, TSMC in TWD) are converted at the day's rate.
- **Watchlists** with a compliance badge per selected framework (one batch request), asset pages with `AssetHeader`, `KeyStats`, TradingView Lightweight Charts, `ComplianceCard` + `RuleAccordion`. Each data section has its own error boundary, so one failing widget doesn't blank the page.
- **Dashboard:** total value, buying power and daily change, a positions table with each position's return, top holdings, and the compliance score.

### UX & platform
- **Keyboard-first:** Cmd+K command palette (Linear-style), route prefetching, optimistic updates.
- **Responsive, dark-mode-ready,** skeleton screens while data loads, empty/error states designed, not afterthoughts.
- **Auth:** email/password; a JWT in an httpOnly cookie, renewed through `POST /auth/refresh` and revoked through `tokenVersion`; password reset via Resend; Google OAuth button scaffolded (backend strategy pending — see Roadmap).
- **SEO + a11y:** sitemap/robots/OG tags, semantic HTML, Radix/shadcn primitives.

---

## 4. Core IP I — Compliance Framework Engine

> Full spec: [`docs/14-compliance-engine.md`](./docs/14-compliance-engine.md)

The engine works like a **compiler**:

```mermaid
sequenceDiagram
    participant API as ComplianceController
    participant Core as EngineCore
    participant DB as Postgres (Frameworks)
    participant MD as MarketDataModule
    participant R1 as SectorRuleEvaluator
    participant R2 as FinancialRatioRuleEvaluator
    API->>Core: Evaluate("AAPL", userId)
    Core->>DB: Fetch Framework + User Overrides
    DB-->>Core: JSON config (e.g. Debt < 33.33%)
    Core->>MD: Get Fundamentals("AAPL")
    MD-->>Core: {sector, totalDebt, marketCap...}
    Core->>R1: Execute(config, fundamentals)
    R1-->>Core: RuleResult {passed, explanation}
    Core->>R2: Execute(config, fundamentals)
    R2-->>Core: RuleResult {passed, explanation}
    Core->>API: EvaluationReport (standard contract)
```

### Key design decisions

| Principle | How it's enforced |
|---|---|
| **Pluggable** | Every rule plugin implements `IRuleEvaluator { canEvaluate(rule), evaluate(fundamentals, rule) }` and is registered through DI; the engine picks the plugin that accepts each rule in the framework's JSON. A new framework that reuses existing rule types is one DB row (users build them in the UI); a new rule type is one plugin class. Zero changes to engine, API, or frontend. |
| **Configuration over code** | Thresholds and lists live in `Framework.defaultRules` (JSONB); per-user `FrameworkOverride.customThresholds` (JSONB) replaces thresholds rule by rule. Tunable without deploys; cached reports are keyed by the framework's `updatedAt`, so a rule change is never served stale. |
| **Explainable** | Backend generates interpolated strings at runtime (`"Total debt $X ÷ $Y = Z%, vs. limit W%"`). Frontend stays dumb — renders the contract. Updating copy needs no frontend deploy. |
| **Auditable** | Every evaluation by a signed-in user writes `ComplianceAudit { verdict, rules JSON, evaluatedAt }`, for built-in and custom frameworks alike. Users can review full history. |
| **Fails closed** | Missing upstream fields map to `null`, **never `0`**. A rule that can't run reports `dataAvailable: false`, and any such check makes the overall verdict `INSUFFICIENT_DATA` ("treat as unverified, not compliant"), unless another rule already failed on real data. Criteria with no data source yet are disclosed but don't decide the verdict. No false Halal passes. |

### AAOIFI Halal defaults (MVP)

| Rule ID | Check | Formula | Default |
|---|---|---|---|
| `sector_screen` | Business-activity screen | provider's sector **or** industry ∈ excluded list | Financials (banks, insurance, capital markets), brewers, wineries & distilleries, gambling, resorts & casinos, tobacco, aerospace & defense, adult entertainment |
| `debt_to_equity` | Leverage screen | `totalDebt / marketCap`, both in the trading currency (current market cap as a proxy for the 12-month average; total assets only when market cap is unknown) | < 33.33% |
| `interest_income` | Purity of income | `interestIncome / totalRevenue` | < 5% |

Examples (live data, December 2026): **MSFT** `COMPLIANT`; **MO** `NON_COMPLIANT` (Tobacco industry); **JPM** `NON_COMPLIANT` (Financials); **AAPL** `INSUFFICIENT_DATA`: industry and debt (under 2% of market cap) pass, but the provider has no interest-income figure, so the engine refuses to call it compliant.

### Why recruiters care

Domain mastery (AAOIFI + compiler pipelines + factory patterns), design for trust (`INSUFFICIENT_DATA`), and scalable architecture (Halal, ESG, BDS and user-built frameworks all run on the same engine, untouched).

---

## 5. Core IP II — Paper-Trading Engine

> Full spec: [`docs/15-paper-trading-engine.md`](./docs/15-paper-trading-engine.md)

Strictly isolated bounded context — it knows **quantities, prices, cash**. It knows nothing about `is_halal`. The UI warns; the engine executes math.

### Execution pipeline (`POST /portfolio/orders`)

1. **Validate:** qty > 0, ticker exists, buying power (`qty × price ≤ available_cash_cents`), ownership on sells (`position.qty ≥ order.qty`).
2. **Market-hours check:** market orders execute only while the exchange is open (otherwise they're rejected with a hint to place a limit order). Limit orders are accepted any time and stay `PENDING` (7-day expiry); an order watcher polls Postgres every 2.5 s under a single-runner Redis lock and fills them at the market price once the limit is reached during market hours.
3. **Execute inside one Postgres transaction:**
   - `SELECT … FOR UPDATE` lock the `Portfolio` row
   - Fetch exact quote (**before** the lock where possible — never hold DB locks during network I/O)
   - `total = qty × price` → update cash → upsert `Position` → insert immutable `Transaction` → mark `Order EXECUTED` with price + timestamp

### Concurrency — the double-spend

Two simultaneous $1,000 buys on $1,000 cash: without locking both read $1,000 and both succeed → –$1,000 cash. Mitigation: **pessimistic row-level locking**. Thread 2 blocks at `FOR UPDATE` until Thread 1 commits, then re-reads $0 and fails cleanly. Chose pessimistic over optimistic because in ledgers, correctness beats retry-loop complexity.

### Precision — no floating-point money

- Currency: `BIGINT` cents everywhere (`$100.50` → `10050`). `0.1 + 0.2 !== 0.3` in IEEE 754 — unacceptable in ledgers.
- Quantities: `DECIMAL(15,6)` + `decimal.js` for all math; `Math.floor` to integer cents on totals.
- Cost basis: `NewAvg = ((OldQty × OldAvg) + (NewQty × ExecPrice)) / (OldQty + NewQty)`. Sells don't change average price.
- PnL: unrealized computed read-only (position avg vs. live quote); realized implicit in cash deltas; full history reconstructable from `transactions`.

---

## 6. Market-Data System

> Full spec: [`docs/16-market-data-system.md`](./docs/16-market-data-system.md)

### Multi-provider with graceful degradation

```
Yahoo Finance 2 (primary) → FMP (fallback) → Upstox (Indian equities NSE/BSE) → Mock (development only)
```

- **`MultiMarketDataProvider`** fans out search intelligently (Indian tickers prefer Upstox path), dedupes, normalizes to one DTO.
- **Anti-Corruption Layer:** every upstream payload validated by **Zod** before touching the domain. Schema changes upstream → a logged validation error (answered from the last good copy where there is one), not silent mis-evaluation.
- **Redis caching:** quotes for 3 s, candles for 60 s, fundamentals for 24 h (10 min when incomplete), search for an hour.
- **Request coalescing:** concurrent requests for the same data share one upstream call; on the local stack, 20 simultaneous chart requests made one Yahoo call.
- **Last good copy:** when the provider fails, fundamentals (kept 7 days) and chart history (kept a day) are served from their last good copy, so verdicts and charts survive an outage. Quotes never are: a trade must not execute on an old price.
- **Timeouts:** 10 s fetch guards; cache invalidation uses `SCAN` (never `KEYS`).
- **Production without paid keys:** with no FMP key or Upstox token the API runs on Yahoo alone; a missing fallback fails over instead of ever serving mock prices.
- **FX service:** `FxDailyRate { date, base USD, rates JSON, source }` snapshots, refreshed on demand when the stored one is from an earlier day (a sleeping free instance misses the midnight cron), with all 166 rates kept and an offline fallback.

Supported: NASDAQ / NYSE / NSE / BSE / LSE + more via Yahoo; NSE/BSE fallback via Upstox (an extended Upstox token lasts one year).

---

## 7. Architecture

### System overview

```mermaid
flowchart TB
    subgraph FE[Frontend - Next.js 16]
      Pages --> Query[TanStack Query] --> APIClient[Axios API client]
      Pages --> UIStore[Zustand UI store]
    end
    subgraph BE[Backend - NestJS Modular Monolith]
      Controllers --> Services --> Prisma
      Compliance[Compliance Engine] -.-> MarketData
      Trading[Trading Engine] -.-> MarketData
      Trading --> RedisQ[(Redis: cache, rate limits, watcher lock)]
    end
    APIClient -->|JWT cookie| Controllers
    Prisma --> PG[(PostgreSQL 16)]
    MarketData --> Yahoo[Yahoo Finance 2]
    MarketData --> FMP[FMP]
    MarketData --> Upstox[Upstox]
    BE --> Sentry[Sentry + Pino logs]
    FE --> Sentry
```

**Why a modular monolith, not microservices?** A 1–3 person team can't run 4 services + K8s. NestJS modules + DI enforce bounded-context isolation in code, with clean extraction paths (e.g., lift Compliance into Go/Rust later if CPU-bound). Optimizes for startup speed + low infra cost without painting into a corner.

### Bounded contexts (DDD)

| Context | Owns | Never imports |
|---|---|---|
| User Identity | `User`, credentials, JWT, password reset, settings | Trading internals |
| Virtual Trading | `Portfolio`, `Position`, `Order`, `Transaction` | Halal/ESG logic |
| Compliance Engine | `Framework`, `FrameworkOverride`, `ComplianceAudit`, evaluators | Portfolio math |
| Market Data (+ FX) | Quotes, candles, fundamentals, FX rates, provider adapters | User/trading tables |

The `Portfolio` is deliberately **agnostic**: just `Positions`. Compliance happens at runtime, not storage — one decision enabling the whole multi-framework roadmap.

### Backend modules (`backend/src/modules/`)

| Module | Responsibility |
|---|---|
| `auth` | Register/login/refresh, JWT strategy with `tokenVersion` revocation, guards |
| `identity` | `/auth/me`, profile, password change, currency switching (with portfolio wipe) |
| `trading` | The portfolio dashboard, orders, positions, transactions, `OrderWatcherService`, ledger math |
| `compliance` | Engine core, rule plugins, overrides, audits, custom-framework CRUD + preview |
| `market-data` | Providers (Yahoo/FMP/Upstox/Multi/Mock), Zod ACL, Redis cache, request coalescing, last-good copies |
| `fx` | Daily FX cron, conversion utilities |
| `watchlist` / `history` / `asset` | Watchlist CRUD and its compliance batch, order and compliance history, universe search and sector backfill |
| `health` | `/health`, `/health/live`, `/health/ready` for Render/K8s |
| `mail` | Resend transactional email (password reset) |
| `prisma` / `redis` / `shared` | DI clients, interceptors, filters, middleware, utils |

Cross-cutting: `Helmet`, global `ValidationPipe`, Throttler rate limits (Redis-backed), an `X-Request-ID` on every request (the caller's own if it is safe, otherwise a new UUID) that is echoed in the response and written to the request log and error responses, and Swagger at `/docs` outside production.

### Frontend architecture

- **Server and client components:** the landing, asset, privacy and terms pages are Server Components. The asset page's interactive parts (chart, order book, order ticket) are client components, each loaded as its own chunk with `next/dynamic`. The signed-in pages (portfolio, markets, watchlist, history, settings) are client components, since everything on them is live data.
- **State split:** TanStack Query v5 = server state (portfolio, quotes, compliance — caching, deduping, background refetch, invalidation on logout); Zustand = client state only (the session, the selected frameworks, the server-wake flag). Redux explicitly rejected.
- **Independent sections:** on the asset page, the chart, key statistics, compliance report, order book and order ticket each fetch their own data and sit in their own error boundary (`SectionBoundary`), so a slow or failing section doesn't hold up or blank the rest.
- **Polling that backs off:** live data polls every 15 s (candles every 60 s), stops while the market is closed or the order book is off screen, and slows to once a minute while the API is failing (`lib/polling.ts`).
- **Imperative safety:** Lightweight Charts is created once in a `useEffect` and held in refs; the cleanup unsubscribes its handlers, removes the resize listener and calls `chart.remove()`, so switching assets doesn't leak canvases.
- **Security headers and route guard** via `proxy.ts` (Next 16's name for middleware); Sentry is wired through a tunnel route so client events survive ad-blockers (it reports only when a DSN is set).

---

## 8. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | **Next.js 16.2.10** (App Router), **React 19.2.4** | RSC, SSR/SEO, file routing, prefetching |
| UI | **Tailwind CSS v4**, **shadcn/ui + Radix**, **Lucide**, **Sonner** | Token consistency, accessible primitives, premium craft |
| Data fetching | **TanStack Query v5**, **Axios**, **Zustand 5** | Cache/dedupe/refetch vs. minimal UI store |
| Charts | **TradingView Lightweight Charts 5** | Industry standard, light, themeable |
| Backend | **NestJS 11**, **TypeScript 5.7** | Modules + DI ideal for DDD monolith; end-to-end types |
| ORM / DB | **Prisma 7.8**, **PostgreSQL 16** | Type-safe access, migrations, ACID ledgers + JSONB configs |
| Cache / Jobs | **Redis 7**, **ioredis**, Postgres-polling order watcher | Quote and compliance cache, rate-limit counters, single-runner watcher lock |
| Market data | **yahoo-finance2 v4**, FMP, Upstox | Primary + fallback + India coverage |
| Auth | JWT in an httpOnly cookie (sliding renewal, `tokenVersion` revocation), **bcryptjs**, passport-jwt | Stateless + instantly revocable on password change/reset |
| Validation | **Zod 4**, class-validator/transformer | Runtime safety at system boundaries |
| Observability | **Sentry 10.68** (FE+BE, reports when a DSN is set), **Pino** structured logs, health checks | Full error/log/health triad |
| Mail | **Resend** | Password-reset delivery |
| Math | **decimal.js** | Exact financial arithmetic |
| Testing | Jest 30 (BE), Playwright (FE e2e) | Unit + e2e |
| Infra | Docker Compose, Render (BE), Neon (Postgres), Vercel (FE), GitHub Actions CI | Free tiers that don't expire |

---

## 9. Database design

> Full spec: [`docs/10-database-design.md`](./docs/10-database-design.md)

```mermaid
erDiagram
    User ||--o| Portfolio : has
    User ||--o{ Watchlist : owns
    User ||--o{ ComplianceAudit : runs
    User ||--o{ FrameworkOverride : customizes
    Portfolio ||--o{ Position : holds
    Portfolio ||--o{ Order : places
    Portfolio ||--o{ Transaction : settles
    Order ||--o| Transaction : produces
    Asset ||--o{ Position : listed_in
    Asset ||--o{ Order : traded_as
    Framework ||--o{ ComplianceAudit : evaluated_by
    Framework ||--o{ FrameworkOverride : tuned_by
    Watchlist ||--o{ WatchlistItem : contains
    Asset ||--o{ WatchlistItem : watched_in
```

Highlights:

- **Money as `BIGINT` cents** (`availableCashCents`, `targetPriceCents`, `executedPriceCents`, `pricePerShareCents`, `totalAmountCents`); **qty as `DECIMAL(15,6)`**; UUID PKs.
- **User-owned frameworks:** `Framework.ownerId` (null = built-in) lets custom frameworks reuse the engine, audits and overrides.
- **Hybrid relational + JSONB:** strict tables for ledgers (ACID), flexible `Framework.defaultRules` / `FrameworkOverride.customThresholds` / `ComplianceAudit.rules` / `FxDailyRate.rates` JSON for extensibility.
- **Enums:** `OrderSide {BUY, SELL}`, `OrderStatus {PENDING, EXECUTED, FAILED, CANCELLED}`, `TransactionType {BUY, SELL, DIVIDEND}` (dividends reserved — see Roadmap).
- **Indexes** on `(portfolioId, status)`, `(portfolioId, createdAt)`, `(userId, evaluatedAt)`, `(sector, exchange)` etc. for dashboard/search speed.
- Cash default `10000000` cents = $100,000 on signup.

---

## 10. API reference

Swagger/OpenAPI at **`/docs`** when the backend runs outside production (production doesn't serve it). Base path **`/api/v1`**.

| Domain | Method & path | Purpose |
|---|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | Create session, rotate JWT |
| Auth | `POST /auth/forgot-password`, `POST /auth/reset-password` | Resend-based reset (bumps `tokenVersion`, revoking all sessions) |
| Identity | `GET /users/me`, `PUT /users/me/profile`, `PUT /users/me/password`, `PUT/DELETE /users/me/frameworks/active`, `GET/PUT /users/me/framework-prefs` | Profile, currency (wipes portfolio), password, active framework, threshold overrides |
| Market | `GET /market-data/search?q=`, `GET /market-data/quotes?tickers=`, `GET /market-data/:ticker/quote`, `/fundamentals`, `/candles?resolution=`, `/depth` | Search, batch + single quotes with marketStatus, fundamentals, OHLC |
| Assets | `GET /assets/search`, `POST /assets/enrich` (admin token) | Universe search with sector/exchange filters; sector backfill |
| Compliance | `GET /compliance`, `GET /compliance/evaluate?ticker=&frameworkId=` | List frameworks (built-ins + your own), evaluate |
| Custom frameworks | `GET/POST /frameworks/custom`, `PUT/DELETE /frameworks/custom/:id`, `POST /frameworks/custom/preview` | Build, edit, delete, preview unsaved rules |
| Trading | `GET /portfolio`, `POST /portfolio/orders`, `DELETE /portfolio/orders/:id`, `POST /portfolio/reset` | Dashboard, place/cancel orders, reset to the starting balance |
| History | `GET /history/orders`, `GET /history/compliance` | Order history, compliance audit trail |
| Watchlist | `GET /watchlist`, `GET /watchlist/compliance?frameworks=…`, `POST /watchlist`, `DELETE /watchlist/:ticker` | Watchlist with tickers; every ticker's verdict under up to 5 frameworks in one call |
| FX | `GET /fx/latest` | Daily snapshot for conversion |
| Health | `GET /health`, `GET /health/live`, `GET /health/ready` | Render probes + deploy checks |

Conventions: JWT in an httpOnly cookie (a Bearer header also works), standardized error envelope (no internal leaks), throttling per route, `X-Request-ID` echoed for traceability, pagination on lists.

---

## 11. Frontend tour

```
frontend/src/
├── app/
│   ├── page.tsx                  # Landing (hero, frameworks, CTA)
│   ├── (app)/                    # App shell: Sidebar + TopNav + Cmd+K (guests can browse)
│   │   ├── portfolio/            # DashboardSummary + PortfolioTable + compliance gauge
│   │   ├── assets/[ticker]/      # AssetHeader + chart + framework tabs + OrderTicket
│   │   ├── markets/              # Screener table with ExchangeBadge + MarketStatusBadge
│   │   ├── watchlist/            # WatchlistTable
│   │   ├── frameworks/           # Framework cards, rules + overrides, custom framework builder
│   │   ├── history/              # Orders + compliance audit trail
│   │   └── settings/             # Profile, framework, currency, password
│   ├── (auth)/login, register, forgot-password, reset-password/
│   ├── privacy/ terms/           # Static legal
│   └── sitemap.ts robots.ts opengraph-image.tsx
├── components/
│   ├── asset/ charts/ compliance/ framework/
│   ├── layout/ market/ portfolio/ trading/ auth/ ui/
├── lib/
│   ├── services/  # Axios client + typed API shapes
│   ├── hooks/     # React Query hooks (keys in query-keys.ts: quoteKeys, searchKeys, portfolioKeys…)
│   ├── polling.ts # How often live data polls, and the back-off after a failure
│   └── utils.ts   # Currency/number formatters, FX helpers
├── providers/     # QueryClient provider
└── proxy.ts       # Security headers + route guard (Next 16 "proxy", formerly middleware)
```

Routes render framework-agnostically: `ComplianceCard` + `RuleAccordion` consume the standard `EvaluationReport` — no `if (halal)` branches in UI.

---

## 12. Security, observability & performance

**Security** ([`docs/17-security.md`](./docs/17-security.md)): bcrypt hashing, JWT + `tokenVersion` instant revocation, resource-ownership checks on every portfolio/order/watchlist row, 409-vs-enumeration tradeoff documented, Helmet + security headers, throttling, Zod at boundaries, `null`-not-`0` data hygiene, no secrets in repo (see `.env.example`).

**Observability** ([`docs/18-observability.md`](./docs/18-observability.md)): Pino JSON logs; an `X-Request-ID` on every response, request log line and error response; `/health`, `/health/live` and `/health/ready` probes; Sentry on frontend and backend, which reports only when a DSN is set (the live demo has none). The alerting in doc 18 (page someone when the API is down, post to Slack for a stale-data fallback) is designed, not set up.

**Performance targets** (design goals, not measured in CI): nav <100ms perceived (prefetch), search <200ms to first result (debounce + cache), trade <300ms to confirm (optimistic), compliance <500ms (Redis), dashboard <400ms (indexed reads + pagination). Built toward them: route prefetching, debounced search, optimistic orders and watchlist edits, Redis caching with request coalescing, paginated lists, code-split heavy components and polling that backs off.

---

## 13. Getting started

### Prerequisites

- **Node.js ≥ 22**, **Docker** (Postgres + Redis), **npm**
- Optional: FMP key (fallback data), Upstox token (India), Sentry DSN, Resend key (password reset)

### Option A — Docker Compose (recommended)

```bash
# 1. Clone
git clone https://github.com/md-aafaque/niyyatrade.git
cd niyyatrade

# 2. Start infra (Postgres 16 + Redis 7)
docker compose up -d

# 3. Backend
cd backend
cp .env.example .env
# Set DATABASE_URL=postgresql://niyyatrade:niyyatrade_dev@localhost:5432/niyyatrade
# Set REDIS_URL=redis://localhost:6379  +  JWT_SECRET (32+ chars)  +  FRONTEND_URL=http://localhost:3000
npm install
npx prisma generate
npx prisma migrate deploy   # apply the migrations
npm run prisma:seed         # the 4 built-in frameworks
npm run start:dev   # → http://localhost:4000/api/v1  ·  docs at /docs
                    # the 10,800-ticker universe loads in the background on first boot

# 4. Frontend (new terminal)
cd ../frontend
cp .env.example .env.local
# Set NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
npm install
npm run dev         # → http://localhost:3000
```

`docker-compose.yml` ships `postgres_data` + `redis_data` volumes and healthchecks (`pg_isready`, `redis-cli ping`) — no manual DB setup.

### Option B — Manual infra

```bash
docker run -d --name niyyatrade-postgres -e POSTGRES_USER=niyyatrade -e POSTGRES_PASSWORD=niyyatrade_dev -e POSTGRES_DB=niyyatrade -p 5432:5432 postgres:16-alpine
docker run -d --name niyyatrade-redis -p 6379:6379 redis:7-alpine
```

### Environment variables

**Backend (`backend/.env`):**

| Var | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string (Neon: the pooled one) |
| `DATABASE_URL_UNPOOLED` | Neon | Direct connection string, used by `prisma migrate` |
| `REDIS_URL` | Yes | Redis connection string |
| `JWT_SECRET` | Yes | Signing secret: 16+ chars locally, 32+ in production |
| `JWT_EXPIRES_IN` | No | Default `7d` |
| `FRONTEND_URL` | Yes | CORS origin (must match Vercel URL in prod) |
| `PORT` | No | Default `4000` |
| `FMP_API_KEY` | No | Fallback market-data provider |
| `UPSTOX_ACCESS_TOKEN` | No | NSE/BSE fallback (an extended token lasts one year) |
| `ADMIN_TOKEN` | No | Enables `POST /assets/enrich` (send it as `X-Admin-Token`) |
| `RESEND_API_KEY` / `MAIL_FROM` | No | Password-reset emails |
| `SENTRY_DSN` | No | Error tracking |
| `LOG_LEVEL` | No | Pino level, default `info` |

**Frontend (`frontend/.env.local`):**

| Var | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes | e.g. `http://localhost:4000/api/v1` |
| `NEXT_PUBLIC_SITE_URL` | No | Canonical URL for sitemap/OG |
| `NEXT_PUBLIC_SENTRY_DSN` | No | Frontend error tracking |

> Never commit `.env` / `.env.local`. Rotate `JWT_SECRET` if ever exposed.

---

## 14. Development workflows

```bash
# Backend (from backend/)
npm run start:dev     # watch mode
npm run build && npm run start:prod
npm test              # Jest unit (each rule plugin: pass, fail, missing data; the ratio rules also exactly at the limit)
npm run test:e2e      # Supertest API (needs Postgres + Redis running)
npm run lint          # ESLint + Prettier
npx prisma studio     # DB browser
npx prisma migrate dev --name <change>
npm run prisma:seed   # Frameworks (Standard, ESG, AAOIFI, BDS); idempotent, syncs rule changes

# Frontend (from frontend/)
npm run dev
npm run build && npm start
npm run lint
npm run e2e           # Playwright against localhost:3000 (E2E_BASE_URL=<url> for a deployed site)
npm run e2e:ui        # Playwright UI
```

**Rules of the road:** no `any` (strict TS), no framework-specific branches in trading engine or UI, no external HTTP inside DB transactions, missing financial data = `null`, explanations generated backend-side, every PR updates the affected doc + tradeoff table.

---

## 15. Deployment

> Full guide: [`DEPLOYMENT.md`](./DEPLOYMENT.md)

| Piece | Where | Config |
|---|---|---|
| Backend | **Render** free web service `niyyatrade` (https://niyyatrade.onrender.com); fresh setups use the Blueprint [`backend/render.yaml`](./backend/render.yaml) | Build installs, compiles, runs `prisma migrate deploy` and the seed · Start: `node dist/main` |
| Database | **Neon** Free (AWS Singapore) | Pooled `DATABASE_URL` for the app, direct `DATABASE_URL_UNPOOLED` for migrations |
| Cache | Render Key Value (free, private network) | `REDIS_URL` wired by the Blueprint |
| Frontend | **Vercel**, root `frontend` | Env: `NEXT_PUBLIC_API_URL=https://<render-url>/api/v1`, `NEXT_PUBLIC_SITE_URL`, optional Sentry DSN · Ensure backend `FRONTEND_URL` matches Vercel URL for CORS |

**Post-deploy checklist:** `GET /api/v1/health` → register/login → search → compliance evaluate → buy/sell → with a DSN set, a Sentry event arrives. (`/docs` is not served in production.)

---

## 16. Product & business model

> Full spec: [`docs/21-monetization.md`](./docs/21-monetization.md)

**Freemium + B2B API.** Core compliance evaluation (the IP + the "aha!") is **free forever**. Revenue comes from workflow, not verdicts:

| Tier | Audience | Price (target) | What pays |
|---|---|---|---|
| **Free** | Everyone | $0 | Full evaluations + explanations, paper trading, watchlists — the growth engine |
| **Premium** | Power users | $9–15/mo | Purification calculator, custom thresholds, portfolio analytics, alerts, priority data |
| **B2B API** | Brokerages, fintechs, institutions | Usage-metered | Compliance-as-an-API, institutional frameworks, white-label education |
| **Marketplace** (later) | Community | Rev-share | Shared/custom frameworks |

**Unit economics (estimate):** ~$0.035/free-user/mo (cached delayed data + lazy evaluation saves >80% vs. nightly batch of 10k tickers). 10k free users ≈ $350/mo ≈ ~40 premium subs. **Trust Firewall:** no pay-to-play ratings, no data selling, no in-engine ads — monetization can never influence a verdict.

---

## 17. For recruiters

### Competency matrix

| Competency | Proof |
|---|---|
| System design | Plugin Compliance Engine (§4), modular monolith (§7) |
| DDD | Bounded contexts, aggregates, value objects (`docs/09-domain-models.md`) |
| Database engineering | BIGINT cents, JSONB hybrid, pessimistic locking (§5, §9) |
| API design | REST contracts, error envelopes, throttling (§10, `docs/13-api-design.md`) |
| Frontend architecture | Server/client split, Query/Zustand split, sections with their own error boundaries (§7, §11, `docs/12-frontend-architecture.md`) |
| Resilience | Request coalescing, last-good copies, polling that backs off (§6, §7) |
| Security | OWASP mitigations, ownership auth, revocation (§12, `docs/17-security.md`) |
| Observability / SRE | Request IDs, Pino, health probes, Sentry wiring (§12, `docs/18-observability.md`) |
| Product management | Personas, MVP scoping, PLG monetization (§16, `docs/03-user-personas.md`, `19`, `21`) |
| UX / design systems | Progressive disclosure, dark tokens, a11y (`docs/06-design-system.md`, `08`) |
| Fintech domain | AAOIFI math, market-hours simulation (§4, §5) |

### Interview talking points

- **System design:** *"Same endpoint evaluates Islamic law, ESG, or custom rules with zero branching — plugin architecture + JSONB configs + standard output contract. New framework = a data row, and users can build one in the UI."*
- **Backend:** *"Pessimistic `SELECT FOR UPDATE` for ledgers — a corrupted balance costs more than a lock wait. And I fetch market price before opening the transaction to never hold locks during network I/O."*
- **Frontend:** *"Every section of the asset page fetches on its own and has its own error boundary, so a failing order book can't blank the compliance report. Lightweight Charts lives in refs with a strict cleanup, so switching assets doesn't leak canvases."*
- **Resilience:** *"A free API in front of a rate-limited data source: pages poll every 15 s and back off to once a minute when calls fail; on the server, concurrent requests share one Yahoo call, and fundamentals fall back to their last good copy. Prices never do, because a trade must not execute on an old price."*
- **Product:** *"Anti-personas (no day traders) justified 15-min delayed data over real-time licensing — thousands saved, target users unaffected."*
- **Trust:** *"Missing data → `null` → `INSUFFICIENT_DATA`, never a guessed pass. In ethics-fintech, reliability means protecting users from acting on bad data."*

### Where to look in a code review

1. `backend/src/modules/compliance/` — `IRuleEvaluator`, factory, explanation templates, null-handling tests.
2. `backend/src/modules/trading/` — transaction boundaries, `FOR UPDATE`, decimal math, market-hours queue.
3. `backend/src/modules/market-data/` — Zod ACL and multi-provider fallback (`providers/`); Redis caching, request coalescing and last-good copies (`market-data.service.ts`).
4. `backend/prisma/schema.prisma` — BIGINT/DECIMAL discipline, JSONB configs, index strategy.
5. `frontend/src/app/(app)/assets/[ticker]/` + `components/compliance/` + `components/frameworks/framework-builder.tsx` — dumb UI over a smart contract.
6. `docs/` — 32 docs with explicit Tradeoffs/Risks in each; start at `22-recruiter-highlights.md`.

---

## 18. For founders

- **Moat:** explainable, auditable, user-tunable compliance engine with switching costs (your custom thresholds live here). Competitors sell data; NiyyaTrade sells reasoning.
- **Expansion paths:** ESG/Dividend/Value/Custom/Community/Institutional frameworks without re-architecture; Compliance-as-an-API; classroom white-label; purification + tax reporting; alerts; mobile.
- **Cost control:** lazy evaluation + Redis (not nightly batch), delayed data (not real-time licenses), monolith (not microservice ops), generous-but-cheap free tier funding itself via premium conversion.
- **Risk posture:** educational-use labeling (not financial advice), versioned rules, last-good copies + multi-provider resilience, secrets hygiene, health-gated deploys.

---

## 19. Documentation index

32 living docs in [`docs/`](./docs/) — the engineering record. Every doc carries Tradeoffs + Risks.

| # | Doc | Covers |
|---|---|---|
| 00 | Product Foundation | Vision, principles, non-goals, stack, success criteria |
| 01 | Market Opportunity | TAM/SAM/SOM, Islamic + ESG sizing |
| 02 | Competitive Analysis | Simulator landscape, differentiation |
| 03–05 | Personas, Journeys, IA | Users, flows, navigation |
| 06–08 | Design System, Pages, Components | Tokens, inventory, library |
| 09–10 | Domain Models, Database | DDD, schema, indexes |
| 11–13 | Backend, Frontend, API | Modules, RSC/Query, contracts |
| 14–16 | Compliance, Trading, Market Data | The three engines |
| 17–18 | Security, Observability | Threats, tracing, alerting |
| 19–21 | MVP, Roadmap, Monetization | Scope, phases, pricing |
| 22 | Recruiter Highlights | Competency map + talking points |
| 23–25 | Phases, Tasks, Naming, Checklist | Execution + launch gates |
| — | AI Instructions, Readiness Review, Audits | Agent rules, pre-impl review, audit log |

Plus [`DEPLOYMENT.md`](./DEPLOYMENT.md), [`AUDIT.md`](./AUDIT.md) (internal), `backend/README.md`, `frontend/README.md`.

---

## 20. Roadmap

**Shipped:** auth + JWT revocation + password reset, 4 frameworks with threshold overrides, **custom framework builder** (build, preview, save, screen), fail-closed `INSUFFICIENT_DATA` verdicts, paper trading (market/limit, fractional, FX-safe, market-hours gating), multi-provider market data with a no-keys production mode, request coalescing and last-good copies, polling that backs off on failures, watchlists with compliance badges, section-level error boundaries, dashboard, Cmd+K, Pino + health checks (Sentry when a DSN is set), free-tier deploys (Render + Neon + Vercel) with a cold-start banner, SEO/OG, CI (lint, unit, API e2e) + Playwright e2e.

**Next:** Google OAuth backend strategy, dividend/corporate-action cron (`DIVIDEND` txn type reserved), exchange holiday calendar, functional price alerts, OpenAPI codegen to kill FE type duplication, Playwright in CI.

**Later:** refresh/silent renewal polish, email verification, volume series on charts, sharing custom frameworks, purification calculator, B2B API, mobile.

---

## 21. Contributing

Portfolio project — not accepting external PRs at this time. For contributors: branch from `master`, keep modules within their bounded context, add Jest coverage for every evaluator path (pass/fail/edge/null), run lint + tests, and update the relevant `docs/` page including its Tradeoffs table.

---

## 22. Disclaimer & license

**Educational use only — not financial, investment, or religious advice.** Compliance evaluations are computed from third-party data that may be delayed, incomplete, or restated. Always verify with primary filings and consult a qualified advisor/scholar before making real investment decisions.

**License:** All rights reserved. The source is public so it can be read and reviewed; no open-source licence is granted.

---

*Built with intention. If you read this far — star the repo, open an issue, or walk the 10-minute test above. The engine remembers why.*
