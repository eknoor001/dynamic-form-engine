# Dynamic Form Engine

A versioned, multi-step form engine built with **MongoDB, Express, React and Node.js** (TypeScript throughout).

Forms are data, not code. An admin designs a form as steps → sections → fields and publishes it as a new version. Users always fill in the latest published version, with progress autosaved as a draft. When a form changes, open drafts move to the new version without losing data. Submissions are immutable and always shown with the version they were submitted against.

> **Status:** Phase 3 of 9 (backend foundation: models and authentication) complete. Features land phase by phase; see [Roadmap](#roadmap).
> The design rationale lives in [DESIGN.md](DESIGN.md) (draft; finalised in Phase 9).

## Tech stack

| Layer    | Choice                                                                      |
| -------- | --------------------------------------------------------------------------- |
| Monorepo | npm workspaces: `shared`, `server`, `client`                                |
| Frontend | React 19, Vite, React Router, TanStack Query, React Hook Form, Mantine UI   |
| Backend  | Node.js 22, Express 5, Mongoose, Zod, pino                                  |
| Database | MongoDB 8 (single-node replica set, needed for transactions)                |
| Shared   | Form schema types, field registry, validation builder, migration engine     |
| Testing  | Vitest, Supertest, mongodb-memory-server, React Testing Library, Playwright |
| Tooling  | TypeScript, ESLint, Prettier, Husky + lint-staged, GitHub Actions, Docker   |

## Repository layout

```
.
├─ shared/   # Code used by both client and server (schema types, validation, draft migration)
├─ server/   # Express REST API  (/api/v1)
├─ client/   # React single-page app (admin builder + user form renderer)
├─ docker-compose.yml
└─ .github/workflows/ci.yml
```

## Getting started

### Prerequisites

- Node.js **22.12+** (see `.nvmrc`)
- Docker Desktop (for MongoDB, or for running the whole stack)

### Option A: run everything in Docker

```bash
docker compose up --build
```

| Service | URL                                              |
| ------- | ------------------------------------------------ |
| Web app | http://localhost:3000 (override with `WEB_PORT`) |
| API     | http://localhost:4000/api/v1/health              |
| MongoDB | mongodb://localhost:27017                        |

### Option B: local development (hot reload)

```bash
npm install
cp server/.env.example server/.env
npm run dev:db        # starts MongoDB (replica set) in Docker
npm run dev           # shared (watch) + API on :4000 + web on :5173
```

Open http://localhost:5173. Vite proxies `/api` to the API, so the browser sees a single origin, just as it does in production.

### Demo accounts

With `SEED_ON_START=true` (the default in Docker Compose and in `server/.env.example`), the API creates an **admin** and a **normal user** account on startup if they don't exist yet. Their emails and passwords are the `SEED_*` values in [`server/.env.example`](server/.env.example) and [`docker-compose.yml`](docker-compose.yml). They are demo values for local use only. Anyone can also register a new normal-user account.

## API

All endpoints are under `/api/v1` and return JSON. Errors look like `{ "error": { "code", "message", "details?" } }`.

| Method | Path             | Access        | Purpose                                             |
| ------ | ---------------- | ------------- | --------------------------------------------------- |
| GET    | `/health`        | public        | API and database status                             |
| POST   | `/auth/register` | public        | Create a normal-user account and sign in            |
| POST   | `/auth/login`    | public        | Sign in; sets `httpOnly` access and refresh cookies |
| POST   | `/auth/refresh`  | refresh token | Rotate the refresh token and get a new access token |
| POST   | `/auth/logout`   | any           | End the session and clear cookies                   |
| GET    | `/auth/me`       | signed in     | The current user                                    |

Form, draft, submission and upload endpoints arrive in Phases 4 and 5.

## Scripts (run from the repo root)

| Script                   | What it does                                      |
| ------------------------ | ------------------------------------------------- |
| `npm run dev`            | Watch-build `shared`, run API and web dev servers |
| `npm run dev:db`         | Start MongoDB in Docker                           |
| `npm run build`          | Production build of all packages                  |
| `npm test`               | Run all unit and integration tests                |
| `npm run typecheck`      | Type-check all packages                           |
| `npm run lint`           | ESLint                                            |
| `npm run format`         | Prettier (write)                                  |
| `npm run seed -w server` | Create the demo accounts (if missing)             |

A pre-commit hook runs ESLint and Prettier on staged files. CI runs format check, lint, typecheck, tests and build on every push and pull request.

Server tests run against a real in-memory MongoDB replica set ([mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server)). The first run downloads a MongoDB binary (about 800 MB) and caches it.

## Roadmap

1. ✅ Project setup and architecture
2. ✅ Shared core: form schema, field registry, validation builder, draft migration engine
3. ✅ Backend foundation: models, authentication, roles, seed data
4. Template APIs: admin draft editing, transactional publish, version history
5. User APIs: drafts with migration and autosave, submissions, file uploads
6. Frontend: user form renderer and submissions
7. Frontend: admin form builder
8. End-to-end testing and hardening
9. Final DESIGN.md and README
