# 🚀 Running the Full LeetCode Clone Project

> Run these steps **in order**, every time you want to start the project from scratch.
> Open **separate Command Prompt windows** where indicated.

---

## ✅ Prerequisites (one-time setup — skip if already done)

Make sure these are installed on your machine:

- [Node.js](https://nodejs.org) (v18 or higher) → check with: `node -v`
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) → check with: `docker -v`
- npm → check with: `npm -v`

---

## STEP 1 — Install all dependencies

Open **one** Command Prompt, navigate to the project root and install everything:

```cmd
cd "d:\Leetcode clone"
npm install
```

> [!NOTE]
> This installs dependencies for all apps and packages at once (monorepo workspaces).

---

## STEP 2 — Start Docker (Postgres + Redis)

Make sure **Docker Desktop is open and running**, then:

```cmd
cd "d:\Leetcode clone"
docker-compose up -d
```

Verify containers are running:

```cmd
docker ps
```

You should see two containers: `leetcode_postgres` and `leetcode_redis`.

> [!IMPORTANT]
> Always start Docker **before** running the database or backend. If Docker is not running, the API and judge-worker will crash.

---

## STEP 3 — Setup the Database (Prisma)

```cmd
cd "d:\Leetcode clone\packages\database"
npm run migrate:deploy
npm run generate
```

- `migrate:deploy` → applies all SQL migrations to Postgres
- `generate` → generates the Prisma client used by the API

> [!TIP]
> If this is your **very first time** running the project and there are no migrations yet, use `npm run migrate:dev` instead of `migrate:deploy`.

---

## STEP 4 — (Optional) Seed the Database

If you want sample data (problems, users, etc.):

```cmd
cd "d:\Leetcode clone\packages\database"
npm run seed
```

---

## STEP 5 — Start the Backend (API)

Open a **new Command Prompt window**:

```cmd
cd "d:\Leetcode clone\apps\api"
npm run dev
```

The API will start at → **http://localhost:3001** (or whichever port is configured)

---

## STEP 6 — Start the Judge Worker

Open another **new Command Prompt window**:

```cmd
cd "d:\Leetcode clone\apps\judge-worker"
npm run dev
```

The judge worker listens on Redis queues via BullMQ and processes code submissions.

---

## STEP 7 — Start the Frontend (Web)

Open another **new Command Prompt window**:

```cmd
cd "d:\Leetcode clone\apps\web"
npm run dev
```

The frontend will start at → **http://localhost:3000**

---

## 🎉 Everything is Running!

Open your browser and go to: **http://localhost:3000**

| Service | URL |
|---------|-----|
| Frontend (Next.js) | http://localhost:3000 |
| Backend API | http://localhost:3001 |
| Postgres DB | localhost:5432 |
| Redis | localhost:6379 |

---

## 🛑 Stopping Everything

To stop the Node.js processes, press `Ctrl + C` in each Command Prompt window.

To stop Docker containers:

```cmd
cd "d:\Leetcode clone"
docker-compose down
```

To stop Docker AND wipe the database (fresh start):

```cmd
docker-compose down -v
```

---

## ⚡ Quick Shortcut — Start All Node Apps at Once

Instead of Steps 5, 6, 7 separately, you can run all three from the root:

```cmd
cd "d:\Leetcode clone"
npm run dev
```

This uses `concurrently` to run API + Web + Judge Worker in one terminal.

> [!WARNING]
> You still need to complete Steps 1–3 first (Docker + migrations). This shortcut only starts the Node apps.

---

## 🔁 Everyday Workflow (after first-time setup)

```
1. Open Docker Desktop
2. cd "d:\Leetcode clone" && docker-compose up -d
3. cd "d:\Leetcode clone" && npm run dev
4. Open http://localhost:3000
```

