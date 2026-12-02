# Design

A form is data, not code: a tree of **steps → sections → fields** that an admin edits and publishes as numbered versions. Users fill in the latest published version; their progress is a draft that moves to newer versions without losing data; a submission is frozen to the version it was filled in on.

## 1. How a field keeps its identity

**Identity is a generated id; everything a person can edit is a property.**

Every step, section, field and option gets a random id when it is created (`fld_k3j9x0q2m1za`, `opt_…`). A field's `name`, `label`, `type`, `required` flag, options and position are all editable. Answers are stored as `{ [fieldId]: value }`, and choices are stored as **option ids**.

| Requirement                                     | Why it follows from the rule                                                  |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| A renamed field keeps its value                 | The answer's key (`fieldId`) did not change, only a property did.             |
| A field moved to another step keeps its value   | Answers do not depend on position.                                            |
| Fixing a typo in an option keeps users' choices | The choice is stored by option id, not by label or value.                     |
| A submission shows its own version's labels     | It points to an immutable version; its ids are resolved against that version. |

`name` is still validated as unique (case-insensitive) on publish, so it works as a readable key for exports, but nothing inside the system depends on it.

## 2. How templates, versions, drafts and submissions are stored

MongoDB, one collection each:

```
forms        1 ── * formVersions   one mutable "draft" + immutable "published" versions 1, 2, 3…
drafts       * ── 1 forms          one per user per form, saved against a published version
submissions  * ── 1 formVersions   pinned to the exact version, never changed
uploads      * ── 1 users          file metadata; bytes on disk under random names
```

- **forms**: title, description, the latest published version and its number, and an `archivedAt` flag. Forms are archived, never deleted, because submissions point at their versions forever. Title and description are not versioned; the form tree is.
- **formVersions** embed the whole tree in one document (`definition`). A form is always read and written as a whole, so embedding is simpler and faster than spreading fields over collections. Each form has exactly one `draft` version, which the admin edits by saving the whole tree with the `revision` it was based on. A stale save gets `409`, so two admins never overwrite each other silently. Drafts may be incomplete.
- **Publishing** is one MongoDB transaction: check the revision, validate strictly (no empty steps or sections, unique names, choices have options), refuse if nothing changed, insert the immutable version `N+1`, and point the form at it. If two admins publish at once, a unique index on the version number and conditional updates let exactly one succeed; the other gets `409`.
- **Immutability is enforced in the database layer**, not only by the API. Mongoose middleware narrows every update or delete so it can never match a published version, and throws on any change to a submission.
- **drafts** hold `versionId`, `answers`, `retiredAnswers` (answers of removed fields), `notices` (what changed), the current step, and a `revision` for optimistic locking.
- **submissions** hold `versionId`, `versionNumber`, `answers` (only that version's fields) and `submittedAt`. To show one, the API returns it together with its exact version, and the client renders that version read-only.
- **uploads** store the owner, form, field, detected type and size. A file's type is detected from its content (magic bytes) and must be one the field allows. Uploads start as `temp`, become `attached` on submit (and can no longer be deleted), and unused temporary uploads are removed after 24 hours. File answers hold only upload ids; the server fills in name, size and type from its own records, which must belong to the same user, form and field.

## 3. How a draft moves to a new version

When a user opens a draft saved against an older version, the server runs `migrateDraft(draft, oldDefinition, newDefinition)` (`shared/src/migration/migrate-draft.ts`) and saves the result with the new version. The function is pure and goes **straight from the draft's version to the latest**, so the versions in between do not matter. For every field id:

| Situation                                                                                              | What happens to the answer                                                                                             | Notice                        |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| In both versions and still fits                                                                        | Kept, converted where needed (`"42"` → `42`, a single choice → one-item multiple choice, a choice → its label as text) | none                          |
| In both versions but cannot take the new shape (text for a number, the chosen option is gone)          | Removed from the answers; the old value and how it read are kept in the notice                                         | `NEEDS_FIX`                   |
| In both versions, right shape, but breaks a new rule (shorter max length, file type no longer allowed) | Kept so the user can edit it                                                                                           | `NEEDS_FIX`                   |
| Removed from the form                                                                                  | Moved to `retiredAnswers` with the old field definition: hidden, never destroyed                                       | none                          |
| Back in the form after being removed (same id)                                                         | Restored from `retiredAnswers`, converted from the definition it was given in                                          | `RESTORED`                    |
| New field                                                                                              | Nothing to carry                                                                                                       | `NEW_FIELD` (required or not) |
| Was optional and empty, now required                                                                   | Nothing to carry                                                                                                       | `NOW_REQUIRED`                |

The user sees a banner summarising the change, and each affected question is marked ("New · required", "Your previous answer: Medium"). **Notices explain; validation decides.** Submitting is blocked by validating the answers against the current version with the same shared validator the browser uses, never by the notices themselves. So a new required question or a broken answer blocks submission automatically.

**A version published mid-edit.** Every autosave sends the `versionId` and `revision` it was based on. If a newer version appeared, the save gets `409 FORM_UPDATED`; the client reopens the draft (which migrates it), re-applies the keystrokes that were not saved yet using the same conversion rules, and saves them. Nothing typed is lost.

## 4. Decisions and trade-offs

1. **Full snapshots, not diffs.** Each published version stores its whole tree. Migration compares two snapshots by id, so there is no change log to keep consistent, and repeating unchanged fields costs little for forms.
2. **One validator, shared by browser and server** (`shared/src/validation`, built on Zod). "Next" and "Submit" in the browser give exactly the answer the server will.
3. **Autosave checks shape, submit checks rules.** A draft may hold work in progress (a half-typed email), so autosave only checks that each value has the right type and drops keys that are not fields. Required fields and value rules are enforced on submit, in the same transaction that creates the submission.
4. **Removed answers carry their field definition**, so a restored value is converted from the type it was actually given in. **Cleared answers live in the notice**, so `answers` always match the current version's types.
5. **The renderer has no form-specific code.** It walks the definition: each step is a wizard page, each section a card, and each field is drawn by one component per type. Adding a field type means adding it to the shared type list and registry, plus one conversion case, one validation case and one input component.
6. **The builder edits a plain tree with pure functions** (add, move, duplicate, change type), which makes undo/redo simple and the logic unit-testable. It shows the server's publish checks live, and before publishing, a field-by-field diff of what changes for users.
7. **Authentication**: a 15-minute JWT access token and a rotating 7-day refresh token in `httpOnly`, `SameSite=Strict` cookies. Only hashes of refresh tokens are stored, and reuse of a rotated token ends the session. Roles are re-read on every request, so role changes apply at once. Users get `404`, not `403`, for other people's submissions and files, so ids cannot be probed.
8. **Pragmatic choices.** scrypt (built into Node) instead of argon2 avoids native builds. Indexes live on the models instead of in a migration tool, since there is no legacy data. Answer text is capped at 500/5,000 characters to bound document size. An unticked checkbox counts as no answer, so a required checkbox means "must be ticked".

**Not in scope:** conditional logic (show X when Y), calculated fields, editing a submission after sending it (submissions are immutable by design), and roles beyond admin and user.

**Where this is tested:** the migration rules in `shared/src/migration/migrate-draft.test.ts`; storage, publishing races and immutability in `server/tests`; the whole scenario through the API in `server/tests/user-flow.test.ts` and through the browser in `e2e/tests/scenario.spec.ts`.
