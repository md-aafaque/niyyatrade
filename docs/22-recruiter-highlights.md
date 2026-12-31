# 22 — Recruiter Highlights

> **Document Status:** Living Document · v1.0
> **Last Updated:** 2027-01-01
> **Owner:** Project Lead
> **Audience:** Recruiters, Hiring Managers, Engineering Directors, CTOs
> **Depends On:** All preceding documents (`00` through `21`)

---

## Table of Contents

1. [Purpose](#1-purpose)
2. [Goals](#2-goals)
3. [Scope](#3-scope)
4. [Executive Summary (The Elevator Pitch)](#4-executive-summary-the-elevator-pitch)
5. [Demonstrated Competencies Matrix](#5-demonstrated-competencies-matrix)
6. [Highlight 1: The Compliance Framework Engine (System Design)](#6-highlight-1-the-compliance-framework-engine-system-design)
7. [Highlight 2: The Modular Monolith (Architecture)](#7-highlight-2-the-modular-monolith-architecture)
8. [Highlight 3: Financial Precision & Concurrency (Backend Rigor)](#8-highlight-3-financial-precision--concurrency-backend-rigor)
9. [Highlight 4: The Frontend Architecture (Modern React)](#9-highlight-4-the-frontend-architecture-modern-react)
10. [Highlight 5: Product-Led Growth Strategy (Business Acumen)](#10-highlight-5-product-led-growth-strategy-business-acumen)
11. [Highlight 6: Defensive Infrastructure (Production Readiness)](#11-highlight-6-defensive-infrastructure-production-readiness)
12. [Highlight 7: Domain-Driven Design & Data Modeling](#12-highlight-7-domain-driven-design--data-modeling)
13. [Highlight 8: Documentation as Engineering Artifact](#13-highlight-8-documentation-as-engineering-artifact)
14. [Technical Stack Summary](#14-technical-stack-summary)
15. [Key Talking Points (Interview Ready)](#15-key-talking-points-interview-ready)
16. [Document Cross-References](#16-document-cross-references)

---

## 1. Purpose

This document consolidates the engineering and product leadership skills demonstrated across the entire HalalTrade documentation suite. It is written for non-technical recruiters and technical hiring managers alike.

Each section maps a specific engineering discipline to the exact document where it is proven, enabling a recruiter to quickly assess depth-of-knowledge and a hiring manager to drill into the technical specifics.

---

## 2. Goals

| # | Goal | Measure |
|---|---|---|
| RH-1 | Prove Full-Stack Mastery | Demonstrate expertise from Postgres schema design to React Server Components. |
| RH-2 | Prove Architectural Maturity | Demonstrate the ability to make pragmatic, defensible tradeoffs. |
| RH-3 | Prove Product Thinking | Demonstrate the ability to align every technical decision to a user need and a business KPI. |
| RH-4 | Provide Interview Preparation Material | Supply ready-made talking points for system design and behavioral interviews. |

---

## 3. Scope

### 3.1 In Scope
- Mapping of demonstrated competencies to specific project artifacts.
- Curated deep-dives into the 8 most impressive engineering decisions.
- Interview-ready talking points.

### 3.2 Out of Scope
- Rehashing the full content of each document (links are provided for drill-down).

---

## 4. Executive Summary (The Elevator Pitch)

> "I designed and documented a production-grade, compliance-aware investing platform from the ground up—spanning 25 interconnected technical documents covering product strategy, system architecture, database design, API contracts, security, observability, and monetization. The core innovation is a **Pluggable Compliance Framework Engine** that evaluates stocks against dynamically configurable rule sets (Islamic Finance, ESG) and generates human-readable explanations, enabling the same React component to render Halal screening and ESG scoring without a single line of conditional code."

---

## 5. Demonstrated Competencies Matrix

| Competency | Where It's Proven |
|---|---|
| **System Design** | The Compliance Plugin Architecture (`14`), Modular Monolith (`11`) |
| **Domain-Driven Design (DDD)** | Bounded Contexts, Aggregates, Value Objects (`09`) |
| **Database Engineering** | BIGINT currency storage, JSONB flexibility, Pessimistic Locking (`10`, `15`) |
| **API Design** | RESTful contracts, Standard Error Envelopes, Rate Limiting (`13`) |
| **Frontend Architecture** | RSC vs Client Components, TanStack Query caching, sections with their own error boundaries, polling that backs off (`12`) |
| **Security Engineering** | OWASP mitigation, HttpOnly sessions, Resource Ownership auth (`17`) |
| **Observability / SRE** | Request IDs, Structured JSON Logging, health probes, request coalescing and last-good fallbacks (`16`, `18`) |
| **Product Management** | User Personas, MVP scoping, PLG Monetization (`03`, `19`, `21`) |
| **UX / Design Systems** | Progressive Disclosure, Dark Mode Tokens, Accessibility (`06`, `08`) |
| **Fintech Domain Knowledge** | AAOIFI screening, Market Hours simulation (`14`, `15`) |

---

## 6. Highlight 1: The Compliance Framework Engine (System Design)

**Reference:** [14-compliance-engine.md](./14-compliance-engine.md)

### The Problem
Build a system that can evaluate a stock against Islamic Finance rules today, ESG rules tomorrow, and a user's completely custom rule set the day after—without rewriting the core engine.

### The Solution
A compiler-style pipeline with a pluggable `IRuleEvaluator` interface. The engine:
1. Loads rule configurations from a PostgreSQL JSONB column (not hardcoded logic).
2. Dynamically instantiates the correct Rule Evaluator classes via Dependency Injection.
3. Passes sanitized financial data through each evaluator.
4. Compiles the results into a standardized `EvaluationReport` output contract.
5. Generates human-readable explanation strings on the backend, keeping the frontend "dumb."

### Why This Impresses
- **Extensibility:** Launching an ESG framework requires writing ~3 new TypeScript classes and inserting 1 database row. The core engine, the API, and the frontend component require zero changes.
- **Separation of Concerns:** The engine handles the *what* (math and logic). The database handles the *configuration* (thresholds). The frontend handles the *presentation* (rendering the standardized JSON).

---

## 7. Highlight 2: The Modular Monolith (Architecture)

**Reference:** [11-backend-architecture.md](./11-backend-architecture.md)

### The Decision
Rejected the trendy Microservices architecture in favor of a **NestJS Modular Monolith**.

### Why This Was the Right Call
- A 1-3 person team cannot maintain 4 separate microservices, 4 CI/CD pipelines, and a Kubernetes cluster.
- NestJS's module system and Dependency Injection enforce strict bounded context isolation *at the code level*, providing the clean separation of microservices without the network overhead.
- The architecture is designed for future extraction: if the Compliance Engine becomes CPU-bound, it can be cleanly extracted into a standalone Go/Rust service because it already communicates via strict interfaces.

### The Tradeoff Articulation
"I chose a Modular Monolith because it optimizes for the constraints of a startup—speed, low infrastructure cost, and a small team—while preserving the ability to scale to microservices when (and only when) the business justifies the DevOps overhead."

---

## 8. Highlight 3: Financial Precision & Concurrency (Backend Rigor)

**Reference:** [15-paper-trading-engine.md](./15-paper-trading-engine.md), [10-database-design.md](./10-database-design.md)

### Financial Precision
- **The Rule:** All currency values are stored as `BIGINT` representing cents. `$100.50` is stored as `10050`.
- **Why:** JavaScript's `Number` type is IEEE 754 floating point. `0.1 + 0.2 === 0.30000000000000004`. In a financial ledger, this causes compounding rounding errors that eventually make portfolios unbalanceable.
- **The Depth:** Fractional share quantities use `DECIMAL(15,6)` for exact precision. All math operations use the `decimal.js` library.

### Concurrency Control
- **The Threat:** A user fires two simultaneous "Buy $1,000" requests. Without locking, both threads read $1,000 available, both deduct $1,000, and the user ends up with $2,000 of stock and -$1,000 cash.
- **The Solution:** PostgreSQL `SELECT ... FOR UPDATE` pessimistic row-level locking inside an ACID transaction. Thread 2 blocks until Thread 1 commits.
- **The Nuance:** External API calls (fetching market price) happen *before* the transaction begins, not inside it, to avoid holding the database lock while waiting on network I/O.

---

## 9. Highlight 4: The Frontend Architecture (Modern React)

**Reference:** [12-frontend-architecture.md](./12-frontend-architecture.md), [08-component-library.md](./08-component-library.md)

### Key Demonstrations
- **Server vs. Client State Separation:** Server data (Portfolio, Compliance Reports) is managed exclusively by TanStack Query. Client state (the session, the selected frameworks) uses Zustand. Redux is explicitly rejected.
- **React Server Components (RSC):** The landing and asset pages are Server Components; the asset page's interactive parts (chart, order book, order ticket) are client components loaded as separate chunks with `next/dynamic`. The signed-in pages, which are all live data, are client components.
- **Independent Sections:** On the Asset Detail page, the chart, key statistics, compliance report, order book and order ticket each fetch their own data and sit in their own error boundary, so a slow or failing section never holds up or blanks the rest.
- **Imperative Library Safety:** TradingView Lightweight Charts is created once inside `useEffect`, held in refs, and rigorously cleaned up on unmount (handlers unsubscribed, `chart.remove()`) to prevent memory leaks.

---

## 10. Highlight 5: Product-Led Growth Strategy (Business Acumen)

**Reference:** [21-monetization.md](./21-monetization.md), [03-user-personas.md](./03-user-personas.md)

### Key Demonstrations
- **"Core is Free, Workflow is Paid":** The compliance evaluation (the core IP) is free forever. Revenue comes from power-user workflow tools (Purification Calculator, Custom Thresholds, Portfolio Analytics). This mirrors the Figma/Slack/Notion playbook.
- **Unit Economics Modeling:** Calculated the cost to serve a free user at ~$0.035/month, proving the free tier is sustainable. 10,000 free users cost $350/month—covered by ~40 premium subscribers.
- **Trust Firewall:** Explicitly banned revenue models that could compromise the integrity of compliance evaluations (no pay-to-play, no data selling, no in-engine ads).
- **Anti-Personas:** Explicitly defined who the platform is *not* for (Day Traders, Crypto Speculators) to prevent scope creep.

---

## 11. Highlight 6: Defensive Infrastructure (Production Readiness)

**Reference:** [16-market-data-system.md](./16-market-data-system.md), [18-observability.md](./18-observability.md), [17-security.md](./17-security.md)

### Key Demonstrations
- **Anti-Corruption Layer (ACL):** Every external financial API response is validated through a Zod schema before it touches the internal domain. Missing data is mapped to `null`, never `0`, preventing false compliance passes.
- **Last Good Copy:** If the upstream data vendor fails, fundamentals (kept 7 days) and chart history (kept a day) are served from their last good copy, so the user sees last week's accurate balance sheet instead of today's 500 error. Quotes never are: a trade must not execute on an old price.
- **Thundering Herd Protection:** Request coalescing makes concurrent requests for the same data share one external API call; on the local stack, 20 simultaneous chart requests made one Yahoo call.
- **Request IDs:** Every request gets an `X-Request-ID` (the caller's own if it is safe, otherwise a new UUID), echoed in the response and written to the request log and error responses, so one search finds a request's log lines.
- **Alert Fatigue Prevention (designed, not set up yet):** In the design (doc 18), critical alerts (API down, DB saturated) page someone, and non-critical degradations (a single stale-data fallback) go to a Slack channel for next-day review.

---

## 12. Highlight 7: Domain-Driven Design & Data Modeling

**Reference:** [09-domain-models.md](./09-domain-models.md), [10-database-design.md](./10-database-design.md)

### Key Demonstrations
- **Four Bounded Contexts:** User Identity, Virtual Trading, Compliance Engine, and Market Data. Each context communicates only via defined interfaces or events, never via direct imports.
- **The "Agnosticism" Rule:** The `Portfolio` entity has zero knowledge of "Halal" or "ESG." It is simply a collection of `Positions`. Compliance evaluation happens at runtime, not at storage time. This single decision enables the entire multi-framework roadmap.
- **JSONB + Relational Hybrid:** Strict relational schemas for financial ledgers (ACID required), flexible JSONB for compliance rule configurations (extensibility required). This demonstrates the ability to pick the right tool within a single database engine.

---

## 13. Highlight 8: Documentation as Engineering Artifact

### The Meta-Skill
This project contains **32 interconnected documents** spanning product strategy, UX design, system architecture, database design, API contracts, security, observability, and monetization.

### Why This Matters
- **Communication:** Engineers are expected to explain complex ideas in writing to stakeholders who may never read the code. This documentation suite is that practice at scale.
- **Decision Records:** Every document contains an explicit "Tradeoffs" section that records *why* a decision was made, not just *what* was decided. This is invaluable for future engineers joining the team.
- **Cross-Functional Thinking:** The documentation demonstrates the ability to wear multiple hats simultaneously: CTO, Product Manager, UX Lead, Backend Architect, and Frontend Engineer—a critical skill for startup environments.

---

## 14. Technical Stack Summary

| Layer | Technology | Key Justification |
|---|---|---|
| **Frontend Framework** | Next.js (App Router) | Server Components, SSR for SEO, File-system routing |
| **UI Primitives** | Shadcn UI / Radix UI | Full control over styling; premium aesthetic |
| **Styling** | Tailwind CSS | Token-enforced consistency; zero runtime overhead |
| **Client State** | Zustand | Minimal, un-opinionated; the session and the selected frameworks |
| **Server State** | TanStack Query v5 | Caching, deduping, background refetch, cache invalidation |
| **Charting** | TradingView Lightweight Charts | Industry standard; lightweight and themeable |
| **Backend Framework** | NestJS (TypeScript) | Strict DI, Module boundaries; ideal for Modular Monolith |
| **ORM** | Prisma | Type-safe DB access; excellent JSONB support |
| **Database** | PostgreSQL | ACID for ledgers; JSONB for framework configs |
| **Cache & Jobs** | Redis + a Postgres-polling order watcher | Quote and evaluation caching, rate limits, a single-runner lock for the watcher |
| **Auth** | JWT (passport-jwt) in an HttpOnly cookie, bcryptjs | Instant revocation through `tokenVersion`; Google OAuth not built yet |
| **Validation** | Zod | Runtime type safety; Anti-Corruption Layer backbone |
| **Monitoring** | Sentry (when a DSN is set) + Pino + health probes | Errors, logs and health; no metrics yet |

---

## 15. Key Talking Points (Interview Ready)

### System Design Interviews
> "The most interesting design challenge was the Compliance Engine. I needed a system where the same API endpoint could evaluate a stock against Islamic law, ESG criteria, or a user's completely custom rule set—without any conditional branching in the core engine. I solved this with a Plugin architecture backed by database-driven JSONB configurations and a standardized output contract. Launching a new framework requires zero code changes to the engine, the API, or the React frontend."

### Behavioral / Leadership Interviews
> "I explicitly defined Anti-Personas—users we are *not* building for. By saying 'no' to Day Traders early, I justified using 15-minute delayed data instead of real-time streaming, saving thousands of dollars in exchange licensing while perfectly serving our actual target users."

### Frontend Interviews
> "The Asset Detail page is the most complex view. Every section fetches its own data in parallel and has its own error boundary, so a failing order book can't blank the compliance report. The chart is created once and held in refs, so React re-renders never destroy and recreate the canvas, and its cleanup removes it on unmount, avoiding a common memory leak in financial dashboards."

### Backend Interviews
> "I chose Pessimistic Locking (`SELECT FOR UPDATE`) over Optimistic Locking for the Paper Trading engine because, in a financial context, the cost of a failed race condition (corrupted balance) vastly outweighs the minor performance penalty of row-level locking. I also made a deliberate choice to fetch the market price *before* starting the DB transaction to avoid holding locks during external API calls."

### Product / Strategy Interviews
> "The monetization model follows a Trust Firewall principle: compliance evaluations are free forever. We monetize the *workflow* tools built around them. This ensures the core ethical output is never perceived as being influenced by revenue—critical for a platform serving users who are making decisions based on their religious beliefs."

---

## 16. Document Cross-References

| Document | Primary Competency Demonstrated |
|---|---|
| [00-product-foundation.md](./00-product-foundation.md) | Product Vision & Principles |
| [01-market-opportunity.md](./01-market-opportunity.md) | Market Sizing (TAM/SAM/SOM) |
| [02-competitive-analysis.md](./02-competitive-analysis.md) | Competitive Strategy |
| [03-user-personas.md](./03-user-personas.md) | User Research & Empathy |
| [04-user-journeys.md](./04-user-journeys.md) | UX Flow Design |
| [05-information-architecture.md](./05-information-architecture.md) | IA & Navigation Design |
| [06-design-system.md](./06-design-system.md) | Visual Design Systems |
| [07-page-inventory.md](./07-page-inventory.md) | Scope Management |
| [08-component-library.md](./08-component-library.md) | React Component Architecture |
| [09-domain-models.md](./09-domain-models.md) | Domain-Driven Design |
| [10-database-design.md](./10-database-design.md) | Database Engineering |
| [11-backend-architecture.md](./11-backend-architecture.md) | Backend System Architecture |
| [12-frontend-architecture.md](./12-frontend-architecture.md) | Modern Frontend Architecture |
| [13-api-design.md](./13-api-design.md) | API Contract Design |
| [14-compliance-engine.md](./14-compliance-engine.md) | Core System Design (IP) |
| [15-paper-trading-engine.md](./15-paper-trading-engine.md) | Fintech Backend Rigor |
| [16-market-data-system.md](./16-market-data-system.md) | Defensive Programming |
| [17-security.md](./17-security.md) | Security Engineering |
| [18-observability.md](./18-observability.md) | SRE / Production Readiness |
| [19-mvp-definition.md](./19-mvp-definition.md) | Ruthless Prioritization |
| [20-future-roadmap.md](./20-future-roadmap.md) | Strategic Product Vision |
| [21-monetization.md](./21-monetization.md) | Business Model Design |

---

> **End of Document**
>
> This document is the starting point for any recruiter or hiring manager evaluating this project. For maximum impact, pair this document with a live walkthrough of the codebase.
