# Dynamic Form Engine

A versioned, multi-step form engine built with **MongoDB, Express, React and Node.js** (TypeScript throughout).

Forms are data, not code. An admin designs a form as steps → sections → fields and publishes it as a new version. Users always fill in the latest published version, with progress autosaved as a draft. When a form changes, open drafts move to the new version without losing data. Submissions are immutable and always shown with the version they were submitted against.

> **Status:** Phase 8 of 9 complete: all features are built and covered by unit, integration, browser end-to-end and accessibility tests. Final documentation polish comes next. Features land phase by phase; see [Roadmap](#roadmap).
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

| Service | URL                                                    |
| ------- | ------------------------------------------------------ |
| Web app | http://localhost:3000 (override with `WEB_PORT`)       |
| API     | http://localhost:4000/api/v1/health                    |
| MongoDB | mongodb://localhost:27018 (override with `MONGO_PORT`) |

Data (MongoDB and uploaded files) is kept in Docker volumes between runs. To start again from a clean database with just the demo accounts and the sample form:

```bash
docker compose down -v && docker compose up --build
```

### Option B: local development (hot reload)

```bash
npm install
cp server/.env.example server/.env
npm run dev:db        # starts MongoDB (replica set) in Docker, on localhost:27018
npm run dev           # shared (watch) + API on :4000 + web on :5173
```

Open http://localhost:5173. Vite proxies `/api` to the API, so the browser sees a single origin, just as it does in production.

### Demo accounts

With `SEED_ON_START=true` (the default in Docker Compose and in `server/.env.example`), the API creates an **admin** and a **normal user** account on startup if they don't exist yet. Their emails and passwords are the `SEED_*` values in [`server/.env.example`](server/.env.example) and [`docker-compose.yml`](docker-compose.yml). They are demo values for local use only. Anyone can also register a new normal-user account.

If the database has no forms yet, it also creates and publishes a sample **Supplier onboarding** form (3 steps, every field type) as version 1.

## Using the app

- **As a user** (any account): **Forms** lists the published forms with your progress on each. A form is a step-by-step wizard that saves as you type; if the form changed since your last visit, a banner explains what changed and affected questions are highlighted. **My submissions** shows what you sent, exactly as it was.
- **As an admin**: **Admin** lists the form templates. Open one to use the builder:
  - Add, remove and reorder steps, sections and questions by dragging the ⠿ handle (mouse, touch, or keyboard: focus the handle, Space, arrow keys, Space) or with each item's **⋯** menu, which can also move items between sections and steps and duplicate questions.
  - Select any item to edit it on the right: label, name, type, required, help text, options, length/number rules and allowed file types.
  - Changes are saved automatically as a draft (with undo/redo). Problems that would block publishing are listed at the top and outlined in the tree.
  - **Preview** shows the draft as users will see it. **Publish** shows what changes for users and creates the next version. **Discard changes** goes back to the live version.
  - The **Versions** tab lists every published version; the **Submissions** tab lists who submitted what.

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
| GET    | `/admin/forms/:id/submissions`      | All submissions of the form, with who submitted them            |

`revision` is the draft's optimistic-lock counter: a save or publish based on an outdated revision gets `409 REVISION_CONFLICT`. Publishing an incomplete form gets `422 NOT_PUBLISHABLE` with a list of problems; publishing without changes gets `409 NOTHING_TO_PUBLISH`.

**Filling in forms** (any signed-in user; `:id` is the form id)

| Method | Path                | Purpose                                                                                   |
| ------ | ------------------- | ----------------------------------------------------------------------------------------- |
| GET    | `/forms`            | Published forms, with the user's draft status and submission count                        |
| GET    | `/forms/:id`        | The form's latest published version                                                       |
| GET    | `/forms/:id/draft`  | Open (or start) the user's draft; migrates it to the latest version and says what changed |
| PUT    | `/forms/:id/draft`  | Autosave: `{ answers, currentStepId, versionId, revision }`                               |
| DELETE | `/forms/:id/draft`  | Start over                                                                                |
| POST   | `/forms/:id/submit` | Submit the draft: `{ versionId, revision }`                                               |
| GET    | `/submissions`      | The user's own submissions                                                                |
| GET    | `/submissions/:id`  | One submission with the exact version it was submitted on (own only; admins: any)         |

Autosave gets `409 FORM_UPDATED` when a newer version was published (reopen the draft to migrate it) and `409 REVISION_CONFLICT` when another window saved in between. Submitting an incomplete form gets `422 INCOMPLETE` with an error per field.

**Files**

| Method | Path           | Purpose                                                                             |
| ------ | -------------- | ----------------------------------------------------------------------------------- |
| POST   | `/uploads`     | Multipart `file`, `formId`, `fieldId`; returns `{ uploadId, name, size, mimeType }` |
| GET    | `/uploads/:id` | Download (owner or admin)                                                           |
| DELETE | `/uploads/:id` | Delete a file that is not part of a submission yet                                  |

A file's type is detected from its content, not its name, and must be one the field allows (`415` otherwise); the field's size limit applies (`413`). Put `{ uploadId }` items in the file question's answer to attach them to the draft. Uploads that no draft or submission uses are deleted after `UPLOAD_TEMP_TTL_HOURS`.

## Scripts (run from the repo root)

| Script                   | What it does                                        |
| ------------------------ | --------------------------------------------------- |
| `npm run dev`            | Watch-build `shared`, run API and web dev servers   |
| `npm run dev:db`         | Start MongoDB in Docker                             |
| `npm run build`          | Production build of all packages                    |
| `npm test`               | Run all unit and integration tests                  |
| `npm run typecheck`      | Type-check all packages                             |
| `npm run lint`           | ESLint                                              |
| `npm run format`         | Prettier (write)                                    |
| `npm run seed -w server` | Create the demo accounts (if missing)               |
| `npm run test:e2e`       | Browser tests against the running stack (see below) |

A pre-commit hook runs ESLint and Prettier on staged files.

## Testing

| Layer         | Where                                                | What it covers                                                                                           |
| ------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Unit          | `shared/`, `client/` (Vitest, React Testing Library) | Migration engine, validation, schema checks, builder model, renderer, autosave, API client               |
| Integration   | `server/tests` (Vitest, Supertest)                   | Every API endpoint against a real in-memory MongoDB replica set, including the full assignment scenario  |
| End-to-end    | `e2e/` (Playwright)                                  | The assignment scenario, the builder, uploads and accounts in a real browser, on desktop and phone sizes |
| Accessibility | `e2e/tests/accessibility.spec.ts` (axe)              | No serious or critical WCAG 2.1 AA issues on any main screen, in light and dark mode                     |

Server tests use [mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server); the first run downloads a MongoDB binary (about 800 MB) and caches it.

The end-to-end tests run against a running stack (by default the Docker one on http://localhost:3000; set `E2E_BASE_URL` for another) and sign in as the demo admin. They create their own uniquely named forms and users and archive their forms afterwards.

```bash
docker compose up -d --build
npx playwright install chromium   # once
npm run test:e2e
```

CI runs format check, lint, typecheck, unit and integration tests and the build on every push and pull request, then starts the Docker stack and runs the end-to-end tests.

## Security notes

- Passwords are hashed with scrypt; sessions use short-lived JWT access tokens and rotating refresh tokens in `httpOnly`, `SameSite=Strict` cookies.
- Login and registration are rate-limited (failed attempts only); uploads are limited per account and checked by content type and size.
- The web app is served with a strict Content Security Policy and other security headers; the API uses helmet and rejects cross-site state-changing requests.
- Docker Compose publishes MongoDB and the API on `127.0.0.1` only. The settings in `docker-compose.yml` are for local use: for a real deployment set a random `JWT_SECRET`, serve over HTTPS with `COOKIE_SECURE=true`, and turn off the demo accounts.

## Roadmap

1. ✅ Project setup and architecture
2. ✅ Shared core: form schema, field registry, validation builder, draft migration engine
3. ✅ Backend foundation: models, authentication, roles, seed data
4. ✅ Template APIs: admin draft editing, transactional publish, version history
5. ✅ User APIs: drafts with migration and autosave, submissions, file uploads
6. ✅ Frontend: user form renderer and submissions
7. ✅ Frontend: admin form builder
8. ✅ End-to-end testing and hardening
9. Final DESIGN.md and README
