# Dynamic Form Engine

A versioned, multi-step form engine built with **MongoDB, Express, React and Node.js** (TypeScript throughout).

Forms are data, not code. An admin designs a form as steps → sections → fields and publishes it as a new version. Users always fill in the latest published version, with progress autosaved as a draft. When a form changes, open drafts move to the new version without losing data. Submissions are immutable and always shown with the version they were submitted against.

> **Status:** Phase 4 of 9 (admin form APIs: drafts, publishing, versions) complete. Features land phase by phase; see [Roadmap](#roadmap).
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

If the database has no forms yet, it also creates and publishes a sample **Supplier onboarding** form (3 steps, every field type) as version 1.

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

**Admin: form templates** (admin role required; `:id` is the form id)

| Method | Path                                | Purpose                                                         |
| ------ | ----------------------------------- | --------------------------------------------------------------- |
| GET    | `/admin/forms`                      | List forms (`?includeArchived=true` to include archived ones)   |
| POST   | `/admin/forms`                      | Create a form (`title`, `description`) with an empty draft      |
| GET    | `/admin/forms/:id`                  | Form, its draft, and its published version history              |
| PATCH  | `/admin/forms/:id`                  | Change title or description                                     |
| POST   | `/admin/forms/:id/archive`          | Hide the form from users (`/unarchive` to undo)                 |
| GET    | `/admin/forms/:id/draft`            | The working draft                                               |
| PUT    | `/admin/forms/:id/draft`            | Save the whole tree: `{ definition, revision }`                 |
| POST   | `/admin/forms/:id/draft/discard`    | Reset the draft to the latest published version: `{ revision }` |
| POST   | `/admin/forms/:id/publish`          | Publish the draft as the next version: `{ revision }`           |
| GET    | `/admin/forms/:id/versions`         | Published versions, newest first                                |
| GET    | `/admin/forms/:id/versions/:number` | One published version, in full                                  |

`revision` is the draft's optimistic-lock counter: a save or publish based on an outdated revision gets `409 REVISION_CONFLICT`. Publishing an incomplete form gets `422 NOT_PUBLISHABLE` with a list of problems; publishing without changes gets `409 NOTHING_TO_PUBLISH`.

Draft, submission and upload endpoints for users arrive in Phase 5.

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
4. ✅ Template APIs: admin draft editing, transactional publish, version history
5. User APIs: drafts with migration and autosave, submissions, file uploads
6. Frontend: user form renderer and submissions
7. Frontend: admin form builder
8. End-to-end testing and hardening
9. Final DESIGN.md and README
