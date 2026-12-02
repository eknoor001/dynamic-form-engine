# Dynamic Form Engine

A versioned, multi-step form engine built with **MongoDB, Express, React and Node.js** (TypeScript throughout).

Forms are data, not code. An admin designs a form as steps → sections → questions in a drag-and-drop builder and publishes it as a new version. Users always fill in the latest published version, and their progress is autosaved as a draft. When the form changes, their draft moves to the new version without losing anything, and they are shown what changed. Submissions never change and are always shown with the version they were submitted on.

**How it works and why:** see [DESIGN.md](DESIGN.md).

## Quick start

Requires Docker Desktop.

```bash
docker compose up --build
```

Then open **http://localhost:3000** and sign in with a demo account:

| Role            | Email                  | Password            |
| --------------- | ---------------------- | ------------------- |
| Admin           | `admin@example.com`    | `Admin#Demo2026`    |
| User (supplier) | `supplier@example.com` | `Supplier#Demo2026` |

These are local demo accounts, created on first start (see `SEED_*` in [`docker-compose.yml`](docker-compose.yml)); anyone can also register a new user account. A sample **Supplier onboarding** form (3 steps, every field type) is published on first start too.

To start again from an empty database: `docker compose down -v && docker compose up --build`.

## Try the assignment scenario (about 5 minutes)

Use two browser windows (for example a normal and a private one): one signed in as the **supplier**, one as the **admin**.

1. **Supplier:** open **Supplier onboarding**. On step 1, answer _Registered company name_ and pick a _Type of company_. Click **Contact** in the progress bar and answer _Business address_, then click **Compliance** and upload a PDF or image. Progress saves automatically ("Saved at …"). Leave the page.
2. **Admin:** go to **Admin → Supplier onboarding**. In the builder:
   - rename _Registered company name_ (select it, edit **Question**),
   - delete _Business address_ (its **⋯** menu → Delete question),
   - remove the option the supplier picked from _Type of company_ (select it, remove the option),
   - add a new question with **Add question**, and switch **Required** on,
   - click **Publish v2**, review the list of changes, and confirm.
3. **Supplier:** reopen the form. A banner explains that it moved to version 2. The renamed question keeps its answer, the removed question is gone (its answer is kept, hidden), the new required question is marked _New · required_, and the changed choice says _Your previous answer: …_. Fix them, go to **Review**, and submit.
4. **Admin:** publish another change (for example rename a question again).
5. **Supplier:** **My submissions** still shows the submission with the labels and options of the version it was submitted on.

## How each requirement is met

| Requirement (from the brief)                                                                        | How                                                                                                             | Proven by                                                           |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Two roles; proper authentication                                                                    | Admin and user roles; scrypt password hashes, JWT access token and rotating refresh token in `httpOnly` cookies | `server/tests/auth.test.ts`, `e2e/tests/auth.spec.ts`               |
| Users see only their own submissions; only admins change templates                                  | Every user query is scoped to the user; `/admin` routes require the admin role (re-checked on each request)     | `server/tests/user-flow.test.ts`, `server/tests/middleware.test.ts` |
| Any template rendered as a multi-step form, no static code                                          | The renderer walks the form definition; one component per field type                                            | `client/src/features/renderer`, `e2e/tests/builder.spec.ts`         |
| Users always fill in the latest published version                                                   | Drafts are moved to the latest version on open; autosave and submit refuse an outdated version                  | `server/tests/user-flow.test.ts`                                    |
| Progress saved as a draft, continue later                                                           | Debounced autosave with revision checks; the current step is remembered                                         | `client/src/features/fill/useAutosave.test.ts`                      |
| File upload, only allowed types                                                                     | Type detected from file content (magic bytes) against the question's allowed types; size and count limits       | `server/tests/uploads.test.ts`, `e2e/tests/uploads.spec.ts`         |
| Admins add, remove and reorder steps, sections, fields; change label, name, type, required, options | Builder with drag-and-drop (mouse, touch, keyboard), item menus and a properties panel                          | `client/src/features/builder`, `e2e/tests/builder.spec.ts`          |
| Changes saved as a draft, live only when published                                                  | One editable draft per form; publishing creates an immutable numbered version in a transaction                  | `server/tests/admin-forms.test.ts`                                  |
| Submitted forms never change; shown with their version's labels and options                         | Submissions are pinned to a version; the database layer rejects any change                                      | `server/tests/models.test.ts`, `e2e/tests/scenario.spec.ts`         |
| Renamed field keeps its value                                                                       | Answers are keyed by a permanent field id, not by name                                                          | `shared/src/migration/migrate-draft.test.ts`                        |
| Removed field's value hidden, not destroyed                                                         | Moved to `retiredAnswers` with its old definition; restored if the field returns                                | same, plus `server/tests/user-flow.test.ts`                         |
| New required field must be filled; user is shown what's new                                         | `NEW_FIELD` notice and a change banner; submit validates against the new version                                | same, plus `e2e/tests/scenario.spec.ts`                             |
| Old value no longer fits after a type or option change: user asked to fix it                        | Converted where possible; otherwise a `NEEDS_FIX` notice showing the previous answer                            | same                                                                |

## Running locally without Docker for the app

Requires Node.js **22.12+** (see `.nvmrc`) and Docker for MongoDB.

```bash
npm install
cp server/.env.example server/.env
npm run dev:db        # MongoDB (replica set) in Docker, on localhost:27018
npm run dev           # shared (watch) + API on :4000 + web on :5173
```

Open http://localhost:5173. Vite proxies `/api` to the API, so the browser sees one origin, as in production.

| Script                   | What it does                                          |
| ------------------------ | ----------------------------------------------------- |
| `npm run dev`            | Watch-build `shared`, run the API and web dev servers |
| `npm run dev:db`         | Start MongoDB in Docker                               |
| `npm run build`          | Production build of all packages                      |
| `npm test`               | Unit and integration tests                            |
| `npm run test:e2e`       | Browser tests against the running stack (see below)   |
| `npm run typecheck`      | Type-check all packages                               |
| `npm run lint`           | ESLint                                                |
| `npm run format`         | Prettier                                              |
| `npm run seed -w server` | Create the demo accounts and sample form (if missing) |

Ports used by Docker Compose: web app `3000` (`WEB_PORT`), API `4000`, MongoDB `27018` (`MONGO_PORT`). The API and MongoDB are published on `127.0.0.1` only.

## Repository layout

```
shared/   Form definition types, field-type registry, validation, draft migration (used by both sides)
server/   Express REST API (/api/v1) with Mongoose models
client/   React app: sign-in, form filling, submissions, admin form builder
e2e/      Playwright browser and accessibility tests
```

**Stack:** React 19, Vite, React Router, TanStack Query, React Hook Form, Mantine UI, dnd-kit · Node.js 22, Express 5, Mongoose, Zod, pino · MongoDB 8 (single-node replica set, for transactions) · Vitest, Supertest, mongodb-memory-server, React Testing Library, Playwright, axe · npm workspaces, ESLint, Prettier, Husky, GitHub Actions, Docker.

## Testing

| Layer         | Where                                                | What it covers                                                                                           |
| ------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Unit          | `shared/`, `client/` (Vitest, React Testing Library) | Migration engine, validation, schema checks, builder model, renderer, autosave, API client               |
| Integration   | `server/tests` (Vitest, Supertest)                   | Every API endpoint against a real in-memory MongoDB replica set, including the full assignment scenario  |
| End-to-end    | `e2e/` (Playwright)                                  | The assignment scenario, the builder, uploads and accounts in a real browser, on desktop and phone sizes |
| Accessibility | `e2e/tests/accessibility.spec.ts` (axe)              | No serious or critical WCAG 2.1 AA issues on any main screen, in light and dark mode                     |

The first server test run downloads a MongoDB binary (about 800 MB) for [mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server) and caches it.

The end-to-end tests run against a running stack (the Docker one on http://localhost:3000 by default; set `E2E_BASE_URL` for another), sign in as the demo admin, and archive the forms they create:

```bash
docker compose up -d --build
npx playwright install chromium   # once
npm run test:e2e
```

CI (GitHub Actions) runs the format check, lint, typecheck, unit and integration tests and the build on every push, then starts the Docker stack and runs the end-to-end tests.

## API

All endpoints are under `/api/v1` and return JSON. Errors look like `{ "error": { "code", "message", "details?" } }`.

**Accounts**

| Method | Path             | Purpose                                             |
| ------ | ---------------- | --------------------------------------------------- |
| GET    | `/health`        | API and database status                             |
| POST   | `/auth/register` | Create a user account and sign in                   |
| POST   | `/auth/login`    | Sign in; sets `httpOnly` access and refresh cookies |
| POST   | `/auth/refresh`  | Rotate the refresh token, get a new access token    |
| POST   | `/auth/logout`   | End the session                                     |
| GET    | `/auth/me`       | The signed-in user                                  |

**Admin: form templates** (admin role; `:id` is the form id)

| Method | Path                                | Purpose                                                         |
| ------ | ----------------------------------- | --------------------------------------------------------------- |
| GET    | `/admin/forms`                      | List forms (`?includeArchived=true` to include archived ones)   |
| POST   | `/admin/forms`                      | Create a form (`title`, `description`) with an empty draft      |
| GET    | `/admin/forms/:id`                  | Form, its draft and its published versions                      |
| PATCH  | `/admin/forms/:id`                  | Change title or description                                     |
| POST   | `/admin/forms/:id/archive`          | Hide the form from users (`/unarchive` to undo)                 |
| GET    | `/admin/forms/:id/draft`            | The working draft                                               |
| PUT    | `/admin/forms/:id/draft`            | Save the whole tree: `{ definition, revision }`                 |
| POST   | `/admin/forms/:id/draft/discard`    | Reset the draft to the latest published version: `{ revision }` |
| POST   | `/admin/forms/:id/publish`          | Publish the draft as the next version: `{ revision }`           |
| GET    | `/admin/forms/:id/versions`         | Published versions, newest first                                |
| GET    | `/admin/forms/:id/versions/:number` | One published version, in full                                  |
| GET    | `/admin/forms/:id/submissions`      | All submissions of the form                                     |

A save or publish based on an outdated `revision` gets `409 REVISION_CONFLICT`; publishing an incomplete form gets `422 NOT_PUBLISHABLE` with the problems; publishing with no changes gets `409 NOTHING_TO_PUBLISH`.

**Filling in forms** (any signed-in user)

| Method | Path                | Purpose                                                                             |
| ------ | ------------------- | ----------------------------------------------------------------------------------- |
| GET    | `/forms`            | Published forms, with the user's draft status and submission count                  |
| GET    | `/forms/:id`        | The latest published version of a form                                              |
| GET    | `/forms/:id/draft`  | Open (or start) the draft; moves it to the latest version and says what changed     |
| PUT    | `/forms/:id/draft`  | Autosave: `{ answers, currentStepId, versionId, revision }`                         |
| DELETE | `/forms/:id/draft`  | Start over                                                                          |
| POST   | `/forms/:id/submit` | Submit: `{ versionId, revision }`                                                   |
| GET    | `/submissions`      | The user's own submissions                                                          |
| GET    | `/submissions/:id`  | One submission with its exact version (own only; admins: any)                       |
| POST   | `/uploads`          | Multipart `file`, `formId`, `fieldId`; returns `{ uploadId, name, size, mimeType }` |
| GET    | `/uploads/:id`      | Download (owner or admin)                                                           |
| DELETE | `/uploads/:id`      | Delete a file not yet part of a submission                                          |

Autosave gets `409 FORM_UPDATED` when a newer version was published (reopen the draft to move it) and `409 REVISION_CONFLICT` when another window saved in between. Submitting an incomplete form gets `422 INCOMPLETE` with an error per question. Uploads of a type the question does not allow get `415`, too large `413`.

## Security notes

- Passwords are hashed with scrypt. Refresh tokens rotate, only their hashes are stored, and reusing an old one ends the session.
- Failed sign-ins are rate-limited; uploads are limited per account.
- The web app is served with a strict Content Security Policy and other security headers; the API uses helmet and rejects cross-site state-changing requests.
- `docker-compose.yml` is set up for local use. For a real deployment, set a random `JWT_SECRET`, serve over HTTPS with `COOKIE_SECURE=true`, and turn off the demo accounts (`SEED_ON_START=false`).
