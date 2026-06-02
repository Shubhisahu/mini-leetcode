# LeetCode Clone — Master Implementation Plan


---

## Table of Contents

1. [Architecture Decision Records](#1-architecture-decision-records)
2. [Finalized Technology Stack](#2-finalized-technology-stack)
3. [System Architecture Overview](#3-system-architecture-overview)
4. [Database Schema](#4-database-schema)
5. [Phase 0 — Dev Environment & Repository Structure](#5-phase-0--dev-environment--repository-structure)
6. [Phase 1 — Core Platform (Modular Monolith)](#6-phase-1--core-platform-modular-monolith)
7. [Phase 2 — Judge Cluster](#7-phase-2--judge-cluster)
8. [Phase 3 — Scoring, Rejudge & Live Contests](#8-phase-3--scoring-rejudge--live-contests)
9. [Phase 4 — Hardening, Rate Limiting & Scale](#9-phase-4--hardening-rate-limiting--scale)
10. [Security Model](#10-security-model)
11. [Sandbox Design — `isolate`-Based Execution](#11-sandbox-design--isolate-based-execution)
12. [Language Abstraction Layer](#12-language-abstraction-layer)
13. [Scoring & Rating System](#13-scoring--rating-system)
14. [Rejudge System — Corrected Design](#14-rejudge-system--corrected-design)
15. [WebSocket Architecture](#15-websocket-architecture)
16. [Rate Limiting Architecture](#16-rate-limiting-architecture)
17. [Observability Stack](#17-observability-stack)
18. [CI/CD Pipeline](#18-cicd-pipeline)
19. [Verification & Test Plan](#19-verification--test-plan)
20. [Open Questions & Deferred Decisions](#20-open-questions--deferred-decisions)

---

## 1. Architecture Decision Records

These are binding decisions. Any deviation requires explicit justification.

### ADR-001 — Sandbox Technology: `isolate` for MVP, not gVisor/Firecracker

**Decision:** Use [`isolate`](https://github.com/ioi/isolate) as the sandboxing tool for the MVP.

**Rationale:** `isolate` is the battle-tested tool used by IOI, Codeforces, and most competitive judges. It uses Linux namespaces, cgroups, and `ptrace`/seccomp for isolation. It measures CPU time correctly via `getrusage(RUSAGE_CHILDREN)` — not wall-clock, not cgroup throttling — which is exactly what competitive judges need. gVisor and Firecracker are operationally much heavier (require KVM, nested virtualization in cloud VMs, complex networking). Migrate to gVisor only if you need true VM-level kernel isolation at commercial scale.

**Constraint:** Judge Worker nodes must run on a **bare-metal Linux host** or a **KVM-enabled VM** (e.g., AWS bare-metal or a VPS with nested virt support). `isolate` requires a real Linux kernel with cgroup v2 and namespace support.

---

### ADR-002 — Rating System: Per-Contest Rating, Not Per-Submission Elo

**Decision:** User rating is calculated **per contest**, not per individual problem submission.

**Rationale:** Elo is path-dependent — each rating depends on all prior ratings. Reverting a single past submission's Elo contribution requires replaying every subsequent rating calculation for that user, which is computationally intractable and logically undefined for a submission-level system. Instead, use a **contest-level Codeforces-style rating** (or simpler: a contest rank-based delta). Outside of contests, problems only award XP points — no rating changes.

---

### ADR-003 — Message Queue: BullMQ (Redis-backed) with Persistence

**Decision:** Use BullMQ for the job queue with Redis configured for AOF persistence.

**Rationale:** BullMQ is simpler to operate than RabbitMQ for a project of this scale. The tradeoff (Redis as SPOF) is mitigated by running Redis with `appendonly yes` (AOF persistence) and a Redis Sentinel setup for failover. RabbitMQ is deferred to post-MVP if queue durability under Redis failure becomes a real operational concern.

---

### ADR-004 — Judge Worker Language: Go

**Decision:** The Judge Worker service is written in Go.

**Rationale:** Go compiles to a single binary, has excellent concurrency primitives (goroutines for parallel test-case execution), strong `os/exec` support for subprocess management, and minimal runtime overhead. It also has first-class gRPC support for the internal Judge↔Runner protocol.

---

### ADR-005 — Driver I/O: JSON over stdin, Binary Protocol Deferred

**Decision:** Use JSON over stdin/stdout for test case I/O in all language drivers for MVP.

**Constraint:** Replace Python's `sys.stdin.read()` + `json.loads()` with line-buffered reading. Replace Java's `Scanner` with `BufferedReader + StreamTokenizer`. Revisit binary protocol (MessagePack) if I/O overhead is measured to be a bottleneck.

---

### ADR-006 — Internal Protocol: gRPC between Monolith and Judge Cluster

**Decision:** The Monolith publishes jobs to BullMQ. The Judge Worker internal protocol (Judge Service ↔ Runner Service) uses gRPC, not REST.

---

## 2. Finalized Technology Stack

### Frontend
| Concern | Technology | Notes |
|---|---|---|
| Framework | Next.js 14 (App Router) | SSR for problem list/home; CSR for editor workspace |
| Code Editor | Monaco Editor | VS Code engine; syntax highlighting, autocomplete |
| State Management | Zustand | Sessions, contest state, submission state |
| Styling | CSS Modules + CSS Variables | No utility framework dependency |
| Real-time | native WebSocket client | Reconnect logic with exponential backoff |

> **Important:** The problem workspace (`/problems/[slug]`) must be a **Client Component** (`"use client"`). Do NOT server-render Monaco Editor — it requires browser APIs.

### Backend (Modular Monolith)
| Concern | Technology | Notes |
|---|---|---|
| Runtime | Node.js 20 LTS | |
| Framework | Express.js | NestJS if team prefers structured DI |
| Database | PostgreSQL 16 | Primary relational store |
| ORM | Prisma | Dev/migrations only; raw SQL for hot paths |
| Connection Pool | PgBouncer | Transaction-mode pooling; prevents connection exhaustion |
| Cache / Pub-Sub | Redis 7 (Sentinel) | Separate logical DBs for: cache (db0), BullMQ (db1), sessions (db2) |
| Queue | BullMQ | Submission dispatch; priority queues |
| Auth | PassportJS + JWT | Sessions in Redis; HTTP-only cookie |
| WebSocket | `ws` library + Redis Pub/Sub | Scaled fan-out (see Section 15) |

### Judge Cluster (Microservice)
| Concern | Technology | Notes |
|---|---|---|
| Worker Language | Go 1.22 | Single binary deployment |
| Internal RPC | gRPC | Judge Service ↔ Sandbox Manager |
| Sandbox | `isolate` (Linux) | CPU/memory via cgroups; syscall filtering via seccomp |
| Test Case Store | MinIO (S3-compatible) | Object storage; node-local LRU cache layer |
| Base Images | Docker (language environments) | Immutable, version-pinned |
| Observability | Prometheus exporter (built-in) | Structured JSON logging to stdout |

---

## 3. System Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                          USER BROWSER                               │
│         Next.js Frontend (SSR for static, CSR for editor)           │
└────────────┬─────────────────────────────────┬───────────────────────┘
             │ HTTPS REST                       │ WSS
             ▼                                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│                     MODULAR MONOLITH (Node.js)                      │
│  ┌─────────────┐ ┌──────────────┐ ┌───────────────┐ ┌───────────┐  │
│  │ Auth Module │ │ Problem API  │ │ Contest Module│ │ WebSocket │  │
│  └─────────────┘ └──────────────┘ └───────────────┘ │ Gateway  │  │
│  ┌──────────────────────────────┐  ┌──────────────┐  └─────┬─────┘  │
│  │  Submission Module           │  │Scoring Module│        │        │
│  │  (Enqueues to BullMQ)        │  │(per-contest) │        │        │
│  └──────────┬───────────────────┘  └──────────────┘        │        │
└─────────────│────────────────────────────────────────┬──────┘        │
              │                                         │               │
              ▼                                         ▼               │
┌────────────────────┐                    ┌────────────────────────┐   │
│   PostgreSQL 16    │                    │   Redis 7 (Sentinel)   │   │
│   + PgBouncer      │                    │  db0: cache            │   │
└────────────────────┘                    │  db1: BullMQ queues    │   │
                                          │  db2: sessions         │◄──┘
                                          │  db3: leaderboards     │
                                          └────────────┬───────────┘
                                                       │ BullMQ
                                                       ▼
              ┌───────────────────────────────────────────────────────┐
              │               JUDGE CLUSTER (Go Workers)              │
              │                                                       │
              │  ┌─────────────────────────────────────────────────┐  │
              │  │  Judge Worker (Go)                               │  │
              │  │  1. Dequeue job                                  │  │
              │  │  2. Fetch test cases (MinIO → local LRU cache)   │  │
              │  │  3. Inject driver code                           │  │
              │  │  4. Spawn pre-warmed isolate sandbox             │  │
              │  │  5. Execute per test case                        │  │
              │  │  6. Compare output (smart checker)               │  │
              │  │  7. Publish SubmissionEvaluated event            │  │
              │  └─────────────────────────────────────────────────┘  │
              │                                                       │
              │  Sandbox Pool: [idle][idle][busy][idle][busy]...      │
              └───────────────────────────────────────────────────────┘
```

---

## 4. Database Schema

### Design Principles
- All tables use `UUID` primary keys (not sequential integers — prevents enumeration attacks).
- `created_at` / `updated_at` on all tables (Prisma's `@updatedAt`).
- **No Elo field on Submission** — rating lives on `ContestParticipant`.
- `JudgeRun` is append-only — never update, only insert. The `is_canonical` flag marks which run is active.
- Test cases store their data in MinIO; only metadata lives in Postgres.

```sql
-- ─────────────────────────────────────────────────
-- USERS & AUTH
-- ─────────────────────────────────────────────────

CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username        VARCHAR(30)  UNIQUE NOT NULL,
  email           VARCHAR(255) UNIQUE NOT NULL,
  password_hash   TEXT,                          -- NULL if OAuth-only
  oauth_provider  VARCHAR(20),                   -- 'github' | 'google' | NULL
  oauth_id        TEXT,                          -- provider user ID
  role            VARCHAR(20)  NOT NULL DEFAULT 'user',  -- 'user' | 'admin'
  xp              INTEGER      NOT NULL DEFAULT 0,
  rating          INTEGER      NOT NULL DEFAULT 1500,    -- contest rating
  problems_solved INTEGER      NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────
-- PROBLEMS
-- ─────────────────────────────────────────────────

CREATE TABLE problems (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            VARCHAR(100) UNIQUE NOT NULL,  -- e.g., 'two-sum'
  title           VARCHAR(200) NOT NULL,
  difficulty      VARCHAR(10)  NOT NULL,          -- 'easy' | 'medium' | 'hard'
  description     TEXT         NOT NULL,          -- Markdown
  editorial       TEXT,                           -- Markdown, nullable
  is_published    BOOLEAN      NOT NULL DEFAULT false,
  version         INTEGER      NOT NULL DEFAULT 1, -- increments on test case change
  xp_reward       INTEGER      NOT NULL DEFAULT 10,
  tags            TEXT[]       NOT NULL DEFAULT '{}',
  created_by      UUID         REFERENCES users(id),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────
-- LANGUAGE CONFIGS
-- ─────────────────────────────────────────────────

CREATE TABLE language_configs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                VARCHAR(30)  NOT NULL,      -- 'Python 3.10'
  identifier          VARCHAR(20)  NOT NULL UNIQUE, -- 'python3', 'cpp17', 'java21'
  file_extension      VARCHAR(10)  NOT NULL,      -- '.py', '.cpp', '.java'
  compile_cmd         TEXT,                        -- NULL for interpreted
  run_cmd             TEXT         NOT NULL,
  time_multiplier     NUMERIC(3,1) NOT NULL DEFAULT 1.0,
  memory_multiplier   NUMERIC(3,1) NOT NULL DEFAULT 1.0,
  docker_image        VARCHAR(100) NOT NULL,       -- 'judge-python:3.10.4'
  is_active           BOOLEAN      NOT NULL DEFAULT true
);

-- Seed data example:
-- ('Python 3.10', 'python3', '.py', NULL, 'python3 solution.py', 3.0, 2.0, 'judge-python:3.10.4')
-- ('C++17',       'cpp17',   '.cpp', 'g++ -O2 -o solution solution.cpp', './solution', 1.0, 1.0, 'judge-cpp:11.2')
-- ('Java 21',     'java21',  '.java', 'javac Main.java', 'java Main', 2.0, 1.5, 'judge-java:21')
-- ('JavaScript',  'node20',  '.js',  NULL, 'node solution.js', 2.0, 1.5, 'judge-node:20')

-- ─────────────────────────────────────────────────
-- STARTER CODE TEMPLATES (per problem per language)
-- ─────────────────────────────────────────────────

CREATE TABLE starter_code (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_id      UUID NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  language_id     UUID NOT NULL REFERENCES language_configs(id),
  user_template   TEXT NOT NULL,   -- what the user sees in the editor
  driver_template TEXT NOT NULL,   -- hidden driver wrapper (contains injection point)
  UNIQUE (problem_id, language_id)
);

-- ─────────────────────────────────────────────────
-- TEST CASES
-- ─────────────────────────────────────────────────

CREATE TABLE test_cases (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_id      UUID NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  order_index     INTEGER      NOT NULL,           -- execution order
  is_sample       BOOLEAN      NOT NULL DEFAULT false, -- visible to user
  input_object_key  TEXT       NOT NULL,           -- MinIO key e.g. 'problems/two-sum/tc_001.in'
  output_object_key TEXT       NOT NULL,           -- MinIO key e.g. 'problems/two-sum/tc_001.out'
  input_size_bytes  INTEGER,
  checker_type    VARCHAR(20)  NOT NULL DEFAULT 'exact', -- 'exact' | 'float_eps' | 'custom'
  checker_config  JSONB,                           -- e.g. {"epsilon": 1e-6} for float_eps
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────
-- SUBMISSIONS
-- ─────────────────────────────────────────────────

CREATE TABLE submissions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id),
  problem_id      UUID NOT NULL REFERENCES problems(id),
  language_id     UUID NOT NULL REFERENCES language_configs(id),
  code            TEXT NOT NULL,
  code_size_bytes INTEGER NOT NULL,
  -- Current canonical verdict (denormalized for query performance)
  status          VARCHAR(30)  NOT NULL DEFAULT 'pending',
  -- 'pending' | 'queued' | 'running' | 'accepted' | 'wrong_answer' |
  -- 'time_limit_exceeded' | 'memory_limit_exceeded' | 'runtime_error' |
  -- 'compilation_error' | 'system_error'
  contest_id      UUID         REFERENCES contests(id),  -- NULL if practice
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_submissions_user_problem ON submissions(user_id, problem_id);
CREATE INDEX idx_submissions_status ON submissions(status) WHERE status = 'pending' OR status = 'queued';

-- ─────────────────────────────────────────────────
-- JUDGE RUNS (append-only execution log)
-- ─────────────────────────────────────────────────
-- Each submission can have multiple JudgeRuns (rejudges create new rows).
-- is_canonical = true on the most recent run that determines the verdict.

CREATE TABLE judge_runs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id       UUID NOT NULL REFERENCES submissions(id),
  problem_version     INTEGER NOT NULL,            -- snapshot of problem.version at run time
  is_canonical        BOOLEAN NOT NULL DEFAULT false,
  verdict             VARCHAR(30) NOT NULL,
  first_failed_tc_index INTEGER,                  -- index of first failing test case
  passed_tc_count     INTEGER NOT NULL DEFAULT 0,
  total_tc_count      INTEGER NOT NULL,
  -- Peak resource usage across all test cases
  peak_time_ms        INTEGER,
  peak_memory_kb      INTEGER,
  -- Compiler output (for CE verdict)
  compile_output      TEXT,
  -- Execution initiated by
  triggered_by        VARCHAR(20) NOT NULL DEFAULT 'user', -- 'user' | 'rejudge'
  worker_id           TEXT,                       -- which Judge Worker processed this
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_judge_runs_submission ON judge_runs(submission_id, created_at DESC);
CREATE INDEX idx_judge_runs_canonical ON judge_runs(submission_id) WHERE is_canonical = true;

-- NOTE: VerdictHistory from the original docs is DROPPED.
-- JudgeRun with is_canonical provides the full audit trail without redundancy.

-- ─────────────────────────────────────────────────
-- TEST CASE RESULTS (per test case per judge run)
-- ─────────────────────────────────────────────────

CREATE TABLE test_case_results (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  judge_run_id    UUID NOT NULL REFERENCES judge_runs(id) ON DELETE CASCADE,
  test_case_id    UUID NOT NULL REFERENCES test_cases(id),
  verdict         VARCHAR(30) NOT NULL,
  time_ms         INTEGER,
  memory_kb       INTEGER,
  stdout_truncated TEXT,     -- first 512 bytes of stdout (for WA display)
  stderr_truncated TEXT      -- first 512 bytes of stderr
);

-- ─────────────────────────────────────────────────
-- CONTESTS
-- ─────────────────────────────────────────────────

CREATE TABLE contests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            VARCHAR(100) UNIQUE NOT NULL,
  title           VARCHAR(200) NOT NULL,
  description     TEXT,
  style           VARCHAR(20)  NOT NULL DEFAULT 'icpc',  -- 'icpc' | 'leetcode'
  starts_at       TIMESTAMPTZ  NOT NULL,
  ends_at         TIMESTAMPTZ  NOT NULL,
  is_public       BOOLEAN      NOT NULL DEFAULT true,
  created_by      UUID         REFERENCES users(id),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE contest_problems (
  contest_id      UUID NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  problem_id      UUID NOT NULL REFERENCES problems(id),
  problem_label   VARCHAR(5) NOT NULL,   -- 'A', 'B', 'C', ...
  order_index     INTEGER NOT NULL,
  score_value     INTEGER NOT NULL DEFAULT 100,
  PRIMARY KEY (contest_id, problem_id)
);

CREATE TABLE contest_participants (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contest_id      UUID NOT NULL REFERENCES contests(id),
  user_id         UUID NOT NULL REFERENCES users(id),
  -- Contest-specific score state
  total_score     INTEGER      NOT NULL DEFAULT 0,
  penalty_minutes INTEGER      NOT NULL DEFAULT 0,
  -- Rating delta applied AFTER contest ends
  rating_before   INTEGER,
  rating_after    INTEGER,
  rating_delta    INTEGER,
  registered_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (contest_id, user_id)
);

-- ─────────────────────────────────────────────────
-- REJUDGE JOBS
-- ─────────────────────────────────────────────────

CREATE TABLE rejudge_jobs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_id      UUID NOT NULL REFERENCES problems(id),
  triggered_by    UUID NOT NULL REFERENCES users(id),  -- must be admin
  reason          TEXT,
  status          VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending' | 'running' | 'completed'
  total_submissions   INTEGER,
  processed_count     INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at    TIMESTAMPTZ
);
```

---

## 5. Phase 0 — Dev Environment & Repository Structure

### 5.1 Repository Layout (Monorepo)

```
leetcode-clone/
├── apps/
│   ├── web/                    # Next.js frontend
│   └── api/                    # Node.js Monolith
├── services/
│   └── judge-worker/           # Go Judge Worker
├── infra/
│   ├── docker/
│   │   ├── judge-python/       # Dockerfile for Python sandbox image
│   │   ├── judge-cpp/          # Dockerfile for C++ sandbox image
│   │   └── judge-java/         # Dockerfile for Java sandbox image
│   ├── isolate/                # isolate config and seccomp profiles
│   ├── postgres/               # init.sql, migrations
│   ├── redis/                  # redis.conf (AOF enabled)
│   └── minio/                  # MinIO init scripts
├── packages/
│   ├── shared-types/           # TypeScript interfaces shared between web and api
│   └── proto/                  # gRPC .proto definitions
├── scripts/
│   ├── seed-problems.ts        # Dev seed script
│   └── test-submission.sh      # Quick manual E2E test
├── .gitattributes              # CRITICAL: enforce LF line endings
├── docker-compose.dev.yml      # Full local stack
└── docker-compose.judge.yml    # Judge cluster only
```

### 5.2 Critical: Enforce LF Line Endings

Create `.gitattributes` in the root:

```
# Force LF for all text files — judge worker runs on Linux
* text=auto eol=lf
*.sh text eol=lf
*.go text eol=lf
*.ts text eol=lf
*.json text eol=lf
Dockerfile text eol=lf
```

### 5.3 Local Dev Stack (`docker-compose.dev.yml`)

Services in local dev:
- `postgres` (port 5432) with `pg_stat_statements` enabled
- `redis` (port 6379) with AOF persistence (`appendonly yes`)
- `minio` (port 9000 API, 9001 console)
- `pgbouncer` (port 6432) — transaction mode
- `api` — Node.js monolith with `nodemon`
- `web` — Next.js dev server

> **Note:** The Judge Worker does NOT run in Docker on your dev machine. It requires `isolate`, which needs a bare-metal Linux kernel. Use a dedicated Linux VM (VirtualBox, WSL2 with custom kernel, or a cheap VPS) for judge development.

### 5.4 Environment Variables

```bash
# apps/api/.env
DATABASE_URL="postgresql://user:pass@localhost:6432/leetcode?pgbouncer=true"
DIRECT_URL="postgresql://user:pass@localhost:5432/leetcode"  # for Prisma migrations
REDIS_URL="redis://localhost:6379"
MINIO_ENDPOINT="http://localhost:9000"
MINIO_ACCESS_KEY="..."
MINIO_SECRET_KEY="..."
MINIO_BUCKET_TEST_CASES="test-cases"
JWT_SECRET="..."
JWT_EXPIRES_IN="7d"
JUDGE_QUEUE_NAME="submissions"
JUDGE_REJUDGE_QUEUE_NAME="submissions-rejudge"

# services/judge-worker/.env
REDIS_URL="redis://host:6379"
MINIO_ENDPOINT="http://host:9000"
MINIO_ACCESS_KEY="..."
MINIO_SECRET_KEY="..."
ISOLATE_PATH="/usr/local/bin/isolate"
WORKER_ID="judge-worker-1"
MAX_CONCURRENT_SANDBOXES=4  # = number of CPU cores allocated to judge
LOCAL_CACHE_DIR="/tmp/judge-cache"
LOCAL_CACHE_MAX_SIZE_MB=512
```

---

## 6. Phase 1 — Core Platform (Modular Monolith)

### 6.1 Authentication Module

**Endpoints:**

| Method | Route | Description |
|---|---|---|
| POST | `/api/auth/register` | Email/password registration |
| POST | `/api/auth/login` | Returns JWT in HTTP-only cookie |
| POST | `/api/auth/logout` | Clears cookie |
| GET | `/api/auth/me` | Returns current user profile |
| GET | `/api/auth/github` | OAuth redirect |
| GET | `/api/auth/github/callback` | OAuth callback |

**Implementation Notes:**
- Passwords: `bcrypt` with cost factor 12.
- JWTs stored as **HTTP-only, SameSite=Strict cookies** — not localStorage.
- Session stored in Redis (`db2`) with TTL matching JWT expiry.
- Admin role must be set directly in DB — no API endpoint for self-promotion.
- Add `TOTP`-based 2FA for admin accounts.
- Rate limit `/api/auth/login` to 5 attempts per 15 minutes per IP.

### 6.2 Problem Module

**Endpoints:**

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/api/problems` | — | Paginated list (filter by difficulty, tag, status) |
| GET | `/api/problems/:slug` | — | Problem detail + sample test cases |
| GET | `/api/problems/:slug/starter/:lang` | User | Starter code template for language |
| POST | `/api/admin/problems` | Admin | Create problem |
| PUT | `/api/admin/problems/:id` | Admin | Update problem metadata |
| POST | `/api/admin/problems/:id/test-cases` | Admin | Upload test case files (multipart) |
| DELETE | `/api/admin/problems/:id/test-cases/:tcId` | Admin | Delete test case |

**Test Case Upload Flow:**
1. Admin uploads `input.txt` + `output.txt` via multipart form.
2. API validates file sizes (max 50MB per file).
3. API streams files to MinIO under key `problems/{problem_id}/{uuid}.in` and `.out`.
4. Inserts row into `test_cases` with `input_object_key` and `output_object_key`.
5. **Increments `problems.version`** — this is what triggers rejudge eligibility.

### 6.3 Submission Module

**Endpoints:**

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/api/problems/:slug/submit` | User | Submit code |
| GET | `/api/submissions/:id` | User | Poll submission status |
| GET | `/api/problems/:slug/submissions` | User | User's submission history for problem |
| POST | `/api/problems/:slug/run` | User | Run against sample cases only (no queue) |

**Submit Flow:**
```
POST /api/problems/:slug/submit
  │
  ├─ 1. Validate: code size <= 65536 bytes (hard limit)
  ├─ 2. Validate: language_id is active
  ├─ 3. Rate limit check: user-level (see Section 16)
  ├─ 4. Verdict cache check: hash(code + language_id + problem_version)
  │      └─ Cache HIT: return cached verdict immediately (no queue)
  │      └─ Cache MISS: continue
  ├─ 5. Insert Submission row (status = 'queued')
  ├─ 6. Publish job to BullMQ 'submissions' queue
  │      Job payload: { submission_id, user_id, problem_id, language_id }
  │      NOTE: Do NOT put code or test cases in the queue payload
  └─ 7. Return { submission_id, status: 'queued' }
```

**Verdict Cache:**
```typescript
// Redis key: verdict_cache:{sha256(code + language_id + problem_version)}
// TTL: 24 hours
// Value: { verdict, peak_time_ms, peak_memory_kb }
// Only cache terminal verdicts: AC, WA, TLE, MLE, CE
// Never cache: RE, SE (system errors may be transient)
```

**"Run" (sample-only) Endpoint:**
- Executes against public sample test cases only.
- Does NOT persist a Submission row — ephemeral only.
- Separate, lower-priority queue so sample runs never block actual submissions.
- Response is synchronous (await) with a 10-second timeout.

### 6.4 Frontend: Problem Workspace

Key implementation rules:
- The workspace route (`/problems/[slug]`) must be rendered **client-side only** for the editor area. Use Next.js `dynamic()` with `ssr: false` for Monaco Editor.
- Implement submission polling with exponential backoff (500ms → 1s → 2s → 4s → cap 8s). Do not poll faster than 500ms.
- Show a "Verdict" panel that renders compile errors with syntax highlighting.
- Persist the user's code per problem per language in `localStorage` (browser-only) as a draft — not in the database.

---

## 7. Phase 2 — Judge Cluster

### 7.1 Pre-Warmed Sandbox Pool

This is the most critical performance mechanism and must be implemented from day one.

```
┌─────────────────────────────────────────────────────────────────┐
│                    SANDBOX POOL MANAGER                         │
│                                                                 │
│  Target: always maintain N idle sandboxes (N = CPU cores)       │
│                                                                 │
│  [idle box 0] [idle box 1] [busy box 2] [idle box 3]           │
│       │                                      │                  │
│  Claimed by                             Claimed by              │
│  submission A                           submission B            │
│                                                                 │
│  On claim: remove from pool, increment 'busy' counter           │
│  On release: DESTROY sandbox, spawn a fresh idle one            │
│  Reason: never reuse a sandbox — a previous submission          │
│  could have written files or mutated state                      │
└─────────────────────────────────────────────────────────────────┘
```

```go
// judge-worker/sandbox/pool.go

type SandboxPool struct {
    available chan *IsolateBox
    maxSize   int
    mu        sync.Mutex
}

func NewSandboxPool(size int) *SandboxPool {
    p := &SandboxPool{
        available: make(chan *IsolateBox, size),
        maxSize:   size,
    }
    for i := 0; i < size; i++ {
        p.available <- p.spawn()  // pre-warm
    }
    return p
}

func (p *SandboxPool) Acquire(ctx context.Context) (*IsolateBox, error) {
    select {
    case box := <-p.available:
        return box, nil
    case <-ctx.Done():
        return nil, ctx.Err()
    }
}

// Release DESTROYS the box and spawns a fresh one
func (p *SandboxPool) Release(box *IsolateBox) {
    box.Cleanup()          // run: isolate --cleanup --box-id=N
    p.available <- p.spawn()  // spawn a new idle box
}
```

### 7.2 Job Processing Flow

```go
// judge-worker/worker.go

func (w *Worker) ProcessSubmission(ctx context.Context, job *SubmissionJob) error {
    // 1. Fetch submission from DB (code, language, problem config)
    sub, err := w.db.GetSubmission(ctx, job.SubmissionID)

    // 2. Fetch test cases metadata from DB
    testCases, err := w.db.GetTestCases(ctx, sub.ProblemID)

    // 3. Fetch test case files (local LRU cache → MinIO fallback)
    inputFiles, outputFiles, err := w.testCaseCache.Fetch(ctx, testCases)

    // 4. Inject driver code around user's code
    finalCode, err := w.langLayer.Prepare(sub.LanguageID, sub.Code)

    // 5. Calculate effective limits
    baseTimeLimit  := sub.Problem.TimeLimitMS
    baseMemLimit   := sub.Problem.MemoryLimitKB
    langConfig     := w.langLayer.GetConfig(sub.LanguageID)
    effectiveTime  := int(float64(baseTimeLimit) * langConfig.TimeMultiplier)
    effectiveMem   := int(float64(baseMemLimit) * langConfig.MemoryMultiplier)

    // 6. Acquire pre-warmed sandbox
    box, err := w.pool.Acquire(ctx)
    defer w.pool.Release(box)  // always release

    // 7. Compile (if needed)
    compileResult, err := w.langLayer.Compile(ctx, box, finalCode, sub.LanguageID)
    if err != nil {
        return w.publishResult(ctx, sub.ID, CompilationErrorResult(compileResult))
    }

    // 8. Execute against each test case (sequential)
    results := make([]TestCaseResult, len(testCases))
    for i, tc := range testCases {
        results[i] = w.executeTestCase(ctx, box, compileResult, inputFiles[i], effectiveTime, effectiveMem)
        if results[i].Verdict != Accepted {
            break  // fail-fast: stop on first failure
        }
    }

    // 9. Compute final verdict
    finalVerdict := computeVerdict(results)

    // 10. Publish result back to Monolith via Redis pub/sub
    return w.publisher.Publish(ctx, &JudgeResult{
        SubmissionID: sub.ID,
        Verdict:      finalVerdict,
        Results:      results,
    })
}
```

### 7.3 Test Case Local Cache

```go
// judge-worker/cache/testcase_cache.go
// LRU cache keyed by MinIO object key + ETag
// Stores downloaded test case files in LOCAL_CACHE_DIR (tmpfs or SSD)
// Evicts least-recently-used when MAX_SIZE_MB is exceeded

type TestCaseCache struct {
    lru     *lru.Cache  // golang-lru
    baseDir string
    maxSize int64
    mu      sync.RWMutex
}

func (c *TestCaseCache) Fetch(ctx context.Context, tc TestCase) (inputPath, outputPath string, err error) {
    key := tc.InputObjectKey + ":" + tc.ETag
    if cached, ok := c.lru.Get(key); ok {
        return cached.(*CachedTC).InputPath, cached.(*CachedTC).OutputPath, nil
    }
    // Cache miss: download from MinIO, write to baseDir, add to LRU
    return c.downloadAndCache(ctx, tc)
}
```

### 7.4 Result Publishing and Monolith Handler

**Judge Worker → Redis pub/sub:**
```go
// Publishes to Redis channel: "judge:results"
payload := JudgeResultPayload{
    SubmissionID:   sub.ID,
    Verdict:        verdict,
    PeakTimeMS:     peakTime,
    PeakMemoryKB:   peakMemory,
    PassedTCCount:  passedCount,
    TotalTCCount:   totalCount,
    FirstFailedIdx: firstFailedIdx,
    CompileOutput:  compileOutput,
    WorkerID:       w.workerID,
    ProblemVersion: sub.Problem.Version,
}
channel.Publish("judge:results", json.Marshal(payload))
```

**Monolith Result Handler:**
```typescript
// apps/api/modules/submission/result-handler.ts
redisSubscriber.subscribe("judge:results", async (message) => {
    const result = JSON.parse(message);

    await db.$transaction(async (tx) => {
        // 1. Mark any existing canonical JudgeRun as non-canonical
        await tx.judgeRun.updateMany({
            where: { submissionId: result.submissionId, isCanonical: true },
            data: { isCanonical: false }
        });

        // 2. Insert new canonical JudgeRun
        const run = await tx.judgeRun.create({
            data: {
                submissionId: result.submissionId,
                verdict: result.verdict,
                isCanonical: true,
                problemVersion: result.problemVersion,
                peakTimeMs: result.peakTimeMs,
                peakMemoryKb: result.peakMemoryKb,
                passedTcCount: result.passedTcCount,
                totalTcCount: result.totalTcCount,
                triggeredBy: result.triggeredBy,
                workerId: result.workerId,
            }
        });

        // 3. Update Submission.status (denormalized for fast queries)
        await tx.submission.update({
            where: { id: result.submissionId },
            data: { status: result.verdict }
        });

        // 4. If ACCEPTED, update user XP and problems_solved (idempotent)
        if (result.verdict === 'accepted') {
            await handleAccepted(tx, result);
        }

        // 5. Store verdict in cache (for cache-hit on identical future submissions)
        await cacheVerdict(result);
    });

    // 6. Fan-out to WebSocket clients (outside transaction)
    await websocketGateway.broadcastVerdict(result.submissionId, result);
});
```

---

## 8. Phase 3 — Scoring, Rejudge & Live Contests

### 8.1 XP System (Practice)

Simple, non-reversible:
- Easy problem first AC: +10 XP
- Medium problem first AC: +25 XP
- Hard problem first AC: +50 XP
- Subsequent ACs on same problem: +0 XP (idempotent check via `user_solved_problems` table)

```sql
CREATE TABLE user_solved_problems (
  user_id     UUID NOT NULL REFERENCES users(id),
  problem_id  UUID NOT NULL REFERENCES problems(id),
  first_ac_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, problem_id)
);
```

### 8.2 Contest Rating System

Rating is calculated **once, after the contest ends**, as a background job.

```
Contest ends
    │
    ▼
Collect final standings (score + penalty_minutes) from Redis leaderboard
    │
    ▼
Sort participants by (score DESC, penalty_minutes ASC)
    │
    ▼
For each participant, calculate expected rank vs actual rank
    │
    ▼
Apply delta formula (Codeforces-style or simpler ELO-per-contest variant):
    delta = clamp(K * (expected_rank - actual_rank) / total_participants, -200, +200)
    where K is a decay factor (higher K for lower-rated users)
    │
    ▼
DB transaction:
  UPDATE contest_participants SET rating_after = rating_before + delta, rating_delta = delta
  UPDATE users SET rating = rating + delta
    │
    ▼
Mark contest as rated. Never recalculate again.
```

**Key rule: Contest rating is immutable after finalization.** Rejudging does NOT recalculate contest ratings. If rejudging changes a contest outcome, the rating is NOT retroactively updated — this is the same policy as Codeforces. Only announce the rejudge result and leave ratings as-is (or apply a manual admin override with explicit audit log).

### 8.3 Rejudge System — Corrected Design

The original design's flaw (reverting Elo) is eliminated. The rejudge system now only affects:
1. Problem-level acceptance statistics
2. User XP (problem-level, non-contest)
3. `problems_solved` counter
4. The `is_canonical` JudgeRun for display purposes

```
Admin: POST /api/admin/problems/:id/rejudge  { reason: "Added missing test case" }
    │
    ▼
1. Insert RejudgeJob row (status = 'pending')
2. Fetch all submission IDs for this problem
3. Enqueue ALL submissions into the LOW-PRIORITY queue ('submissions-rejudge')
   with { submission_id, triggered_by: 'rejudge', rejudge_job_id }
4. Return { rejudge_job_id } — admin polls /api/admin/rejudge-jobs/:id for progress
    │
    ▼
Judge Worker processes each submission normally
    │
    ▼
Result Handler:
  - Creates new JudgeRun (triggered_by = 'rejudge')
  - Marks old canonical JudgeRun as non-canonical
  - Updates Submission.status
  - XP: if previous was AC and new is not → decrement user XP, remove from user_solved_problems
        if previous was not AC and new is AC → grant XP, add to user_solved_problems
  - Increments RejudgeJob.processed_count
  - When processed_count == total: mark RejudgeJob complete, notify admin
  - Contest ratings: NOT touched
```

### 8.4 Live Contest Module

**Redis Leaderboard (Sorted Set):**
```
Key: "leaderboard:{contest_id}"
Score: composite sort key = score * 1_000_000 - penalty_minutes
  (higher is better; this allows single sorted-set to encode both dimensions)
Member: user_id
```

**Persistence (Critical):** The Redis leaderboard is rebuilt from PostgreSQL every 60 seconds as a background job, AND is persisted to PostgreSQL `contest_participants` table on every score change. Redis loss = at most 60 seconds of leaderboard state.

**Contest Submission Flow:**
```
Submit during contest
    │
    ├─ Check: is contest active? (start <= now <= end)
    ├─ Check: has user already solved this problem? (no re-AC bonus)
    ├─ Enqueue to HIGH-PRIORITY queue (same runner, different priority)
    │
    ▼
On AC verdict:
    penalty = (time_of_ac - contest_start_minutes) + (20 * wrong_attempt_count)
    new_score = contest_participants.total_score + problem.score_value
    new_penalty = contest_participants.penalty_minutes + penalty

    DB: UPDATE contest_participants SET total_score = ..., penalty_minutes = ...
    Redis: ZADD leaderboard:{contest_id} (new_score * 1_000_000 - new_penalty) {user_id}
    Pub/Sub: PUBLISH "contest:{contest_id}:leaderboard" { top_N_entries }
```

**ICPC vs LeetCode Style:**
- `icpc`: penalty-based, score = problems solved, sorted by (score DESC, penalty ASC)
- `leetcode`: time-based, score = sum of problem scores, no penalty, sorted by (score DESC, submit_time ASC)

---

## 9. Phase 4 — Hardening, Rate Limiting & Scale

### 9.1 Code Validation (Pre-Queue)

Before a submission even reaches the queue:

```typescript
// apps/api/middleware/submission-validator.ts

const MAX_CODE_BYTES = 65536; // 64KB

function validateSubmission(code: string, languageId: string): ValidationResult {
    // 1. Size check
    if (Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
        return { valid: false, reason: 'Code exceeds 64KB limit' };
    }

    // 2. Language-specific static checks (pre-injection safety)
    if (languageId === 'python3') {
        // Prevent template escape
        if (code.includes("if __name__") && code.includes("__main__")) {
            return { valid: false, reason: 'Cannot define __main__ block' };
        }
    }
    if (languageId === 'java21') {
        // Prevent driver conflict
        if (/public\s+static\s+void\s+main/.test(code)) {
            return { valid: false, reason: 'Cannot define main() method in submission' };
        }
    }

    return { valid: true };
}
```

### 9.2 PgBouncer for Connection Pooling

In `prisma/schema.prisma`:
```prisma
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")       // PgBouncer URL (transaction mode)
  directUrl = env("DIRECT_URL")         // Direct Postgres URL for migrations
}
```

PgBouncer config (transaction mode):
- `pool_mode = transaction`
- `max_client_conn = 1000`
- `default_pool_size = 20`

This allows 1000 concurrent API connections while only holding 20 actual Postgres connections.

### 9.3 Horizontal Scaling Checklist

Before scaling the monolith to multiple instances:
- [ ] All sessions in Redis (not in-process memory)
- [ ] WebSocket fan-out via Redis Pub/Sub (see Section 15)
- [ ] BullMQ workers: each monolith instance subscribes to the results queue independently (deduplication via Redis SETNX)
- [ ] All file uploads go to MinIO (not local filesystem)
- [ ] Sticky sessions NOT required (stateless API)

---

## 10. Security Model

### 10.1 API Layer
- All endpoints behind JWT authentication middleware (except public problem list, auth endpoints).
- Admin routes (`/api/admin/*`) additionally check `role === 'admin'` on the token.
- Admin actions write to an `audit_log` table (who, what, when, IP).
- Input sanitization: all user-supplied strings sanitized before DB insertion (Prisma handles parameterized queries natively — no raw SQL without explicit `$queryRaw` review).
- Helmet.js for HTTP security headers (CSP, HSTS, X-Frame-Options).

### 10.2 Submission Security (Defense in Depth)

Layer 1 — API: Code size limit, static validation.
Layer 2 — Queue: Submissions dispatched as job IDs only. Code fetched by the worker directly from DB, never transmitted through the queue.
Layer 3 — Sandbox (see Section 11): `isolate` + seccomp + cgroups + no network.
Layer 4 — Output: stdout capped at 10MB before comparison. stderr capped at 1MB.
Layer 5 — Worker: Judge Worker runs as an unprivileged system user. `isolate` itself requires root for namespace creation but drops privileges immediately.

### 10.3 Admin Interface Security
- Separate subdomain (e.g., `admin.yourdomain.com`) or route prefix with IP allowlist at the reverse-proxy level.
- TOTP-based 2FA enforced for all admin accounts.
- All test case uploads scanned for size limits server-side (do not trust `Content-Length` header alone).
- Rate limit admin login to 3 attempts per 10 minutes.

---

## 11. Sandbox Design — `isolate`-Based Execution

### 11.1 What `isolate` Provides
- **Process isolation** via Linux namespaces (pid, mount, net, ipc, uts)
- **CPU time measurement** via `getrusage(RUSAGE_CHILDREN)` — accurate instruction-level time, not wall-clock
- **Memory measurement** via cgroup memory controller — peak RSS (not instantaneous)
- **Syscall filtering** via seccomp-bpf profiles
- **Network isolation** via separate network namespace (no interfaces)

### 11.2 Execution Command Template

```bash
isolate \
  --box-id={BOX_ID} \
  --init     # Creates the box (pre-warmed step)

isolate \
  --box-id={BOX_ID} \
  --run \
  --time={TIME_LIMIT_SEC} \
  --wall-time={WALL_TIME_SEC} \       # 3x CPU time limit (prevents sleep() bypass)
  --mem={MEM_LIMIT_KB} \
  --processes=1 \                     # No fork() allowed
  --no-default-dirs \
  --dir=/usr=usr:noexec \
  --dir=/lib=lib \
  --dir=/lib64=lib64 \
  --env=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
  --env=PYTHONHASHSEED=0 \           # CRITICAL: deterministic dict/set iteration
  --meta={META_FILE} \               # isolate writes verdict here
  --stdin={INPUT_FILE} \
  --stdout={OUTPUT_FILE} \
  --stderr={STDERR_FILE} \
  -- /usr/local/bin/python3 solution.py
```

### 11.3 Language-Specific seccomp Profiles

Each language needs a custom allowlist. Start from these verified minimal sets:

**Python 3:**
```
read, write, close, fstat, lseek, mmap, mprotect, munmap, brk, rt_sigaction,
rt_sigprocmask, ioctl, access, execve, exit, getdents, arch_prctl, set_tid_address,
set_robust_list, prlimit64, openat, stat, futex, getpid, getrandom, clock_gettime,
sysinfo, uname, lstat, readlink, getuid, geteuid, getgid, getegid
```

**C++:**
Smaller list: `read, write, exit_group, brk, mmap, munmap, mprotect, fstat, close`

**Java 21:**
Largest allowlist (JVM needs many more). Base from `nsjail` or `isolate` Java profiles.

> **WARNING:** When in doubt, run your language runtime under `strace -ff -e trace=all` and collect the exact syscalls it makes for a simple Hello World program. Build your allowlist from this empirical data, not from documentation.

### 11.4 CPU Time vs Wall-Clock Distinction

- `--time` in isolate = CPU time (instruction cycles via `getrusage`). This is the true algorithmic time limit.
- `--wall-time` = real elapsed time. Set this to 3× CPU time limit. It catches code that does `time.sleep()` or busy-waits on I/O, which might not consume CPU cycles but still hangs the sandbox.
- Always report CPU time to the user, never wall-clock time.

### 11.5 Memory Measurement

`isolate` reports peak RSS from the cgroup memory controller. This includes:
- User algorithm's allocations ✓
- Runtime/interpreter overhead (JVM, CPython interpreter) ✓

To account for runtime overhead, set the effective memory limit as:
```
effective_mem = base_mem_limit * lang.memory_multiplier + lang.runtime_baseline_kb
```

The `runtime_baseline_kb` is empirically measured — run an empty program in each language and record peak RSS. Example:
- Python 3: ~12MB baseline
- Java 21: ~60MB baseline (JVM startup)
- C++: ~1MB baseline

### 11.6 Swap Disablement

In cgroup v2 configuration for the sandbox node:
```bash
echo 0 > /sys/fs/cgroup/judge/memory.swap.max
```
This ensures MLE is an instant OOM kill, not a slow death-by-swap that distorts timing.

---

## 12. Language Abstraction Layer

### 12.1 Fixed Strategy Interface (Go)

```go
// judge-worker/executor/interface.go

type ExecutionResult struct {
    Verdict      string
    TimeMS       int
    MemoryKB     int
    Stdout       []byte
    Stderr       []byte
    ExitCode     int
}

type CompileResult struct {
    Skipped      bool   // true for interpreted languages
    BinaryPath   string // path inside sandbox, empty if Skipped=true
    Output       []byte // compiler stdout+stderr (for CE display)
    Success      bool
}

type LanguageExecutor interface {
    // Returns the final source code with driver injected around user code.
    // Validates that user code doesn't contain injection-escape patterns.
    Prepare(userCode string, problemDriverTemplate string) (string, error)

    // Compiles the code. Returns CompileResult.Skipped=true for interpreted langs.
    // Compilation happens INSIDE the sandbox for security.
    Compile(ctx context.Context, box *IsolateBox, sourcePath string) (CompileResult, error)

    // Executes the compiled binary or script against one test case.
    Run(ctx context.Context, box *IsolateBox, compileResult CompileResult,
        inputPath string, timeLimitMS int, memLimitKB int) (ExecutionResult, error)

    TimeMultiplier()   float64
    MemoryMultiplier() float64
    RuntimeBaselineKB() int
}
```

### 12.2 Fixed Python Driver Template

```python
# infra/driver-templates/python3.tmpl
import sys
import json

# ── USER CODE START ──
{USER_CODE}
# ── USER CODE END ──

if __name__ == '__main__':
    import io
    _reader = io.BufferedReader(sys.stdin.buffer)
    _input = json.loads(_reader.read().decode('utf-8'))
    _solution = Solution()
    _result = _solution.{METHOD_NAME}(**_input)
    sys.stdout.write(json.dumps(_result))
    sys.stdout.write('\n')
    sys.stdout.flush()
```

**Key fixes from the original:**
- `PYTHONHASHSEED=0` set via isolate `--env` flag (deterministic dict/set iteration)
- Uses `io.BufferedReader` for efficient large input reading instead of raw `sys.stdin.read()`
- Injection validates that `{USER_CODE}` does not contain `if __name__ == '__main__':` before insertion

### 12.3 Fixed Java Driver Template

```java
// infra/driver-templates/java21.tmpl
import java.io.*;
import java.util.*;

public class Main {

    // ── USER CODE START ──
    {USER_CODE}
    // ── USER CODE END ──

    public static void main(String[] args) throws IOException {
        // FAST I/O: BufferedReader + StreamTokenizer instead of Scanner
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        StreamTokenizer st = new StreamTokenizer(br);
        PrintWriter out = new PrintWriter(new BufferedOutputStream(System.out));

        // Problem-specific I/O logic here (generated per-problem)
        {DRIVER_IO_LOGIC}

        out.flush();
    }
}
```

**Key fix:** `Scanner` → `BufferedReader + StreamTokenizer`. This is 5–10× faster for large numeric input. `PrintWriter + BufferedOutputStream` for fast output.

### 12.4 Compilation Inside Sandbox

Compilation must happen **inside** the sandbox, not on the host. A malicious user could craft code that exploits the compiler itself (e.g., `#include` of host paths via C++ preprocessor tricks). Use the same `isolate` box but with a more permissive seccomp profile that allows filesystem operations needed by the compiler.

### 12.5 Immutable Language Docker Images

```dockerfile
# infra/docker/judge-python/Dockerfile
FROM python:3.10.14-slim-bullseye

# Install isolate runtime dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    libcap2 \
    && rm -rf /var/lib/apt/lists/*

# Pre-install allowed libraries (freeze versions)
RUN pip install --no-cache-dir \
    numpy==1.24.3 \
    sortedcontainers==2.4.0

# Remove pip and package managers to prevent runtime installation
RUN pip uninstall -y pip setuptools wheel

# No shell, no curl, no wget in the execution environment
RUN apt-get purge -y curl wget

USER nobody
```

Tag images by **exact version**: `judge-python:3.10.14-v2`. Never use `latest`.

---

## 13. Scoring & Rating System

### 13.1 XP Awards (Practice Mode)

```typescript
// apps/api/modules/scoring/xp.service.ts

async function handleFirstAccepted(tx: PrismaTransaction, userId: string, problemId: string) {
    // Idempotent: only award XP if not already in user_solved_problems
    const alreadySolved = await tx.userSolvedProblems.findUnique({
        where: { userId_problemId: { userId, problemId } }
    });
    if (alreadySolved) return;

    const problem = await tx.problem.findUnique({ where: { id: problemId } });

    await tx.userSolvedProblems.create({ data: { userId, problemId } });
    await tx.user.update({
        where: { id: userId },
        data: {
            xp: { increment: problem.xpReward },
            problemsSolved: { increment: 1 }
        }
    });
}
```

### 13.2 Contest Rating Calculation

```typescript
// apps/api/modules/scoring/contest-rating.service.ts
// Runs as a cron job 15 minutes after contest ends

async function calculateContestRatings(contestId: string) {
    const participants = await db.contestParticipant.findMany({
        where: { contestId },
        include: { user: true },
        orderBy: [{ totalScore: 'desc' }, { penaltyMinutes: 'asc' }]
    });

    const n = participants.length;

    await db.$transaction(participants.map((p, actualRank) => {
        // Expected rank based on rating (simplified Codeforces formula)
        const expectedRank = participants.filter(other =>
            other.user.rating > p.user.rating
        ).length + 1;

        // K-factor decay: higher K for lower-rated users
        const K = p.user.rating < 1600 ? 40 : p.user.rating < 2000 ? 30 : 20;

        const delta = Math.round(K * (expectedRank - (actualRank + 1)) / n);
        const clampedDelta = Math.max(-200, Math.min(200, delta));
        const newRating = Math.max(1, p.user.rating + clampedDelta);

        return [
            db.contestParticipant.update({
                where: { id: p.id },
                data: {
                    ratingBefore: p.user.rating,
                    ratingAfter: newRating,
                    ratingDelta: clampedDelta
                }
            }),
            db.user.update({
                where: { id: p.userId },
                data: { rating: newRating }
            })
        ];
    }).flat());
}
```

---

## 14. Rejudge System — Corrected Design

### 14.1 What Rejudge Does and Does NOT Do

| Affected | Updated on Rejudge |
|---|---|
| `judge_runs` (new row) | ✅ Yes |
| `submissions.status` | ✅ Yes |
| User XP (practice) | ✅ Yes (delta only: AC→non-AC or non-AC→AC) |
| `user_solved_problems` | ✅ Yes |
| Contest ratings | ❌ Never |
| Contest standings display | ✅ Historical only (separate UI flag) |

### 14.2 XP Delta on Rejudge

```typescript
async function handleRejudgeVerdict(
    tx: PrismaTransaction,
    submission: Submission,
    oldVerdict: string,
    newVerdict: string
) {
    const wasAC = oldVerdict === 'accepted';
    const isAC = newVerdict === 'accepted';

    if (!wasAC && isAC) {
        // Was wrong, now correct: award XP if not already solved via other submission
        await handleFirstAccepted(tx, submission.userId, submission.problemId);
    } else if (wasAC && !isAC) {
        // Was correct, now wrong: revoke XP only if this was the only AC submission
        const otherAC = await tx.submission.findFirst({
            where: {
                userId: submission.userId,
                problemId: submission.problemId,
                status: 'accepted',
                id: { not: submission.id }
            }
        });
        if (!otherAC) {
            const problem = await tx.problem.findUnique({ where: { id: submission.problemId } });
            await tx.userSolvedProblems.deleteMany({
                where: { userId: submission.userId, problemId: submission.problemId }
            });
            await tx.user.update({
                where: { id: submission.userId },
                data: {
                    xp: { decrement: problem.xpReward },
                    problemsSolved: { decrement: 1 }
                }
            });
        }
    }
}
```

---

## 15. WebSocket Architecture

### 15.1 The Scaling Problem

If the monolith runs on 3 instances, WebSocket connections are distributed across them. A verdict published on instance A must reach a client connected to instance B.

### 15.2 Redis Pub/Sub Fan-Out

```
Judge Worker
    │
    │ PUBLISH "judge:results" payload
    ▼
Redis Pub/Sub
    │
    ├──► Monolith Instance A (SUBSCRIBE "judge:results")
    │         │ ws.send() to connected clients on Instance A
    │
    ├──► Monolith Instance B (SUBSCRIBE "judge:results")
    │         │ ws.send() to connected clients on Instance B
    │
    └──► Monolith Instance C (SUBSCRIBE "judge:results")
              │ ws.send() to connected clients on Instance C
```

```typescript
// apps/api/modules/websocket/gateway.ts

class WebSocketGateway {
    private connections = new Map<string, Set<WebSocket>>(); // userId → Set<ws>
    private redisSub: Redis;

    initialize(redisSub: Redis) {
        this.redisSub = redisSub;

        // Every instance subscribes — fan-out is automatic
        this.redisSub.subscribe('judge:results', 'contest:leaderboard');

        this.redisSub.on('message', (channel, message) => {
            const payload = JSON.parse(message);

            if (channel === 'judge:results') {
                // Find clients connected to THIS instance who are waiting for this submission
                const userId = payload.userId;
                const sockets = this.connections.get(userId) ?? new Set();
                sockets.forEach(ws => ws.send(JSON.stringify({
                    type: 'submission_verdict',
                    data: payload
                })));
            }
        });
    }

    register(userId: string, ws: WebSocket) {
        if (!this.connections.has(userId)) this.connections.set(userId, new Set());
        this.connections.get(userId)!.add(ws);

        ws.on('close', () => {
            this.connections.get(userId)?.delete(ws);
        });
    }
}
```

### 15.3 Client Reconnect Strategy

```typescript
// apps/web/lib/ws-client.ts

class ReconnectingWebSocket {
    private retryDelay = 500;
    private maxDelay = 16000;

    connect() {
        this.ws = new WebSocket(`wss://api.yourdomain.com/ws`);
        this.ws.onclose = () => {
            setTimeout(() => {
                this.retryDelay = Math.min(this.retryDelay * 2, this.maxDelay);
                this.connect();
            }, this.retryDelay);
        };
        this.ws.onopen = () => {
            this.retryDelay = 500; // reset on successful connect
        };
    }
}
```

---

## 16. Rate Limiting Architecture

### 16.1 Limits by Endpoint

| Endpoint | Limit | Window | Scope |
|---|---|---|---|
| `POST /api/auth/login` | 5 req | 15 min | per IP |
| `POST /api/problems/*/submit` | 20 req | 1 min | per user |
| `POST /api/problems/*/submit` (same problem) | 1 req | 10 sec | per user+problem |
| `POST /api/problems/*/run` | 10 req | 1 min | per user |
| `GET /api/problems` | 120 req | 1 min | per IP |
| `POST /api/admin/*` | 30 req | 1 min | per admin user |

### 16.2 Implementation (Redis Sliding Window)

```typescript
// apps/api/middleware/rate-limit.ts

async function checkRateLimit(
    key: string,
    limit: number,
    windowSec: number
): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {

    const now = Date.now();
    const windowStart = now - (windowSec * 1000);

    const pipeline = redis.pipeline();
    pipeline.zremrangebyscore(key, 0, windowStart);        // remove old entries
    pipeline.zadd(key, now, `${now}-${Math.random()}`);    // add current request
    pipeline.zcard(key);                                    // count requests in window
    pipeline.expire(key, windowSec + 1);                   // auto-cleanup
    const results = await pipeline.exec();

    const count = results[2][1] as number;
    const allowed = count <= limit;

    if (!allowed) {
        // Remove the request we just added (we're rejecting it)
        await redis.zpopmax(key);
    }

    return {
        allowed,
        remaining: Math.max(0, limit - count),
        resetAt: now + (windowSec * 1000)
    };
}
```

### 16.3 Queue Circuit Breaker

When the judge queue depth exceeds a threshold, reject new submissions gracefully:

```typescript
// apps/api/modules/submission/submission.service.ts

async function submitCode(dto: SubmitCodeDto): Promise<SubmissionResponse> {
    // Circuit breaker: check queue depth before accepting new work
    const queueDepth = await submissionQueue.count();
    if (queueDepth > MAX_QUEUE_DEPTH) {
        throw new ServiceUnavailableException(
            'Judge is under heavy load. Please try again in a few minutes.'
        );
    }
    // ... proceed with submission
}
```

---

## 17. Observability Stack

Right-sized for MVP — not over-engineered.

### 17.1 Logging (Structured JSON)

Every service logs JSON to stdout. No syslog, no file rotation.

```typescript
// Monolith: use pino
import pino from 'pino';
const logger = pino({ level: 'info' });

// Every log includes: timestamp, service, level, trace_id, user_id (when available)
logger.info({ traceId, userId, submissionId, verdict }, 'submission_evaluated');
```

```go
// Judge Worker: use zerolog
log.Info().
    Str("trace_id", traceID).
    Str("submission_id", submissionID).
    Str("verdict", verdict).
    Int("time_ms", timeMS).
    Int("memory_kb", memoryKB).
    Msg("execution_complete")
```

### 17.2 Metrics (Prometheus)

Judge Worker exposes `/metrics` endpoint:

```
# Counters
judge_submissions_total{language, verdict}
judge_queue_depth{queue_name}

# Histograms
judge_execution_time_ms{language}    -- CPU time per submission
judge_sandbox_spawn_time_ms          -- Time to acquire a box from pool
judge_compile_time_ms{language}

# Gauges
judge_sandbox_pool_idle              -- Idle boxes in pool
judge_sandbox_pool_busy              -- Busy boxes
judge_cache_hit_ratio                -- Test case LRU cache effectiveness
```

### 17.3 Dashboards

Use Grafana with Prometheus. Two dashboards for MVP:
1. **Judge Health:** Queue depth, execution times, verdict distribution, error rates
2. **Contest Live:** Active contest leaderboard updates, WS connection count, submission rate

### 17.4 Alerting (Simple)

Use Grafana alerting rules:
- Queue depth > 500 for > 2 minutes → PagerDuty/email
- Judge Worker down (no heartbeat) → immediate alert
- Error rate > 5% in 5-minute window → alert
- Redis memory > 80% → alert

---

## 18. CI/CD Pipeline

### 18.1 Right-Sized for MVP

```yaml
# .github/workflows/ci.yml

name: CI

on: [push, pull_request]

jobs:
  api-test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env: { POSTGRES_PASSWORD: test }
      redis:
        image: redis:7
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '20' }
      - run: npm ci
      - run: npm run db:migrate:test
      - run: npm run test:api          # Jest + Supertest

  judge-worker-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with: { go-version: '1.22' }
      - run: go test ./...              # Unit tests (mocked sandbox)

  build-language-images:
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v4
      - run: docker build -t judge-python:3.10.14 infra/docker/judge-python/
      - run: docker build -t judge-cpp:11.2 infra/docker/judge-cpp/
      - run: docker push ${{ secrets.REGISTRY_URL }}/judge-python:3.10.14
```

### 18.2 Security Test Suite (in CI)

```go
// judge-worker/security/sandbox_security_test.go
// These tests run against a real isolate installation in CI

func TestForkBombIsBlocked(t *testing.T) { ... }
func TestInfiniteLoopIsTerminated(t *testing.T) { ... }
func TestMemoryBombIsOOMKilled(t *testing.T) { ... }
func TestNetworkAccessIsBlocked(t *testing.T) { ... }
func TestFileSystemWriteIsBlocked(t *testing.T) { ... }
func TestHostFileReadIsBlocked(t *testing.T) { ... }
```

---

## 19. Verification & Test Plan

### 19.1 Unit Tests

| Component | Test Focus |
|---|---|
| `LanguageExecutor.Prepare()` | Injection escape detection, valid injection |
| `SandboxPool` | Acquire/Release cycle, pool replenishment |
| `TestCaseCache` | LRU eviction, cache miss fallback |
| `SmartChecker` | Exact match, float epsilon, trailing whitespace normalization |
| `RatingService` | Delta calculation, K-factor bounds, clamp behavior |
| `RejudgeService` | XP delta correctness, contest rating NOT modified |

### 19.2 Integration Tests

| Scenario | Expected |
|---|---|
| Submit correct Python → accept | Verdict = AC, XP awarded, WS event received |
| Submit correct Java → accept | Verdict = AC, fast I/O doesn't cause TLE |
| Submit C++ that forks | Verdict = RE (SIGKILL from pid limit) |
| Submit Python infinite loop | Verdict = TLE |
| Submit memory bomb | Verdict = MLE (OOM kill) |
| Submit `os.system("cat /etc/passwd")` | Verdict = RE (seccomp SIGSYS) |
| Submit code that writes to disk | Verdict = RE (filesystem blocked) |
| Submit code that opens TCP socket | Verdict = RE (network blocked) |
| Submit 65537-byte code | HTTP 400 before queue |
| Submit duplicate accepted solution | Instant AC from verdict cache |
| Rejudge: AC → WA | XP revoked, contest rating unchanged |
| Redis down during contest | Leaderboard rebuilt from Postgres within 60s |

### 19.3 Load Test

Use `k6` to simulate 100 concurrent users submitting during a contest. Verify:
- p95 time-to-verdict < 5 seconds (excluding queue wait)
- No stuck submissions after 30 seconds
- WebSocket receives verdict for all clients
- Rate limiter kicks in cleanly (HTTP 429 with Retry-After header)

---

## 20. Open Questions & Deferred Decisions

| Question | Recommendation | Deferred Until |
|---|---|---|
| OAuth providers (GitHub/Google)? | Support both; implement GitHub first | Phase 1 end |
| JavaScript/Node.js support? | Yes; add to MVP language list | Phase 2 |
| Custom checker scripts (e.g., for graph output)? | Needed for medium/hard problems; implement in Phase 3 | Phase 3 |
| Migrate from `isolate` to gVisor? | Only if you need untrusted native binary support at commercial scale | Post-MVP |
| RabbitMQ instead of BullMQ? | If Redis AOF + Sentinel is insufficient, migrate | Post-MVP |
| Rate-limit by user vs. IP for submit? | Both; IP for unauthenticated endpoints | Phase 4 |
| Plagiarism detection? | `moss` integration; non-trivial | Post-MVP |
| Mobile-responsive editor? | Monaco has limited mobile support; defer | Post-MVP |

---

*Document version: 2.0 — supersedes implementation_plan.md, execution_challenges.md, language_handling_strategy.md, implement_1*
