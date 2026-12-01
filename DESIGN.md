# Design

> **Status: draft.** Everything described here is implemented and tested, including an end-to-end test of the scenario in section 3. This document is tightened to its final length in the last phase.

## 1. The one rule everything follows

**Identity is a generated id. Everything a human can edit is just a property.**

Every step, section, field and option gets a stable id (`fld_k3j9x0q2m1za`) when it is created. The field's `name`, `label`, `type`, `required` flag, options and position are all editable properties. Answers are stored as `{ [fieldId]: value }`, and choices are stored as **option ids**, not labels or values.

That one rule is what makes the requirements cheap:

| Requirement                                       | Why it follows                                                                   |
| ------------------------------------------------- | -------------------------------------------------------------------------------- |
| A renamed field keeps its value                   | The key (`fieldId`) did not change; only a property did.                         |
| A field moved to another step keeps its value     | Answers do not depend on position.                                               |
| Editing an option's label keeps the user's choice | The choice is stored by option id.                                               |
| A submission shows its own version's labels       | The submission points to an immutable version; ids resolve against that version. |

`name` stays unique within a published version (checked on publish), so it is still useful as a readable key for exports, but nothing internal depends on it.

## 2. How templates, versions, drafts and submissions are stored

```
forms          1 ─── * formVersions        (one mutable draft + immutable published versions)
users          1 ─── * drafts       * ─── 1 forms         (one active draft per user per form)
users          1 ─── * submissions  * ─── 1 formVersions  (pinned to an exact version)
users          1 ─── * uploads                             (referenced from answers)
```

- **forms**: title, description, `latestPublishedVersionId`, `latestVersionNumber`.
- **formVersions**: `formId`, `status` (`draft` | `published`), `versionNumber`, and the full form tree (steps → sections → fields) embedded in one document as `definition` (`schema` is reserved by Mongoose). A form is always read and written as a whole, so embedding is simpler and faster than spreading it across collections. Published versions are **never updated**: Mongoose query middleware narrows every update or delete so it cannot match a published version, and re-saving a loaded published document throws. Partial unique indexes allow only one `draft` per form and each version number only once.
- **Admin editing**: the admin edits the single `draft` version, saving the whole tree at once with the `revision` it was based on. A save based on an older revision is refused (`409`), so two admins cannot silently overwrite each other. Drafts may be incomplete; only publishing requires a complete form.
- **Publishing** runs in one MongoDB transaction: check the draft's revision, validate strictly (no empty steps or sections, unique field names, choice fields have options), refuse if nothing changed since the last version, create the immutable `published` version `N+1`, point the form at it, and bump the draft's revision. If two admins publish at the same moment, the unique version-number index and the conditional updates let exactly one succeed; the other gets `409`. Users only ever see published versions. "Discard changes" resets the draft to the latest published version.
- **drafts** (the user's in-progress answers): `versionId` it was last saved against, `answers`, `retiredAnswers`, `notices`, current step, `revision`.
- **submissions**: `versionId`, `versionNumber`, `answers`, `submittedAt`. There is no update or delete endpoint, and the model's middleware throws on any update, delete or re-save. To display a submission we load its exact version and render it read-only with that version's labels and options.
- **uploads**: metadata (owner, form, field, detected type, size, storage key). The bytes are stored on disk under random names, outside MongoDB. A file's type is detected from its content (magic bytes) and must be one the field allows; the name the browser sent is only kept, cleaned, for display. An upload starts as `temp`; submitting marks it `attached` to the submission, after which it cannot be deleted. Temporary uploads that no draft refers to are removed after a TTL (24 hours by default).

## 3. How a draft moves to a new version

When a user opens a draft whose `versionId` is older than the form's latest published version, the server runs `migrateDraft(draft, oldSchema, newSchema)` (`shared/src/migration/migrate-draft.ts`), saves the result with the new `versionId`, and returns it. The function is pure, which is why it can be tested exhaustively. It goes **straight from the draft's version to the latest**, so versions in between do not matter.

For every field id:

| Situation                                                                                                                | What happens                                                                                                                 | Notice shown                              |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| In both versions, answer still fits                                                                                      | Answer kept (possibly converted, e.g. `"42"` → `42`, single choice → one-item multiple choice, choice → its label as text)   | none                                      |
| In both versions, answer cannot take the new shape (e.g. `"about fifty"` for a number, or the chosen option was deleted) | Answer cleared from `answers`; the old value and its display text are kept in the notice so the user can see what they wrote | `NEEDS_FIX`                               |
| In both versions, answer has the right shape but breaks a new rule (shorter max length, file type no longer allowed)     | Answer kept so the user can edit it                                                                                          | `NEEDS_FIX`                               |
| Only in the old version (removed)                                                                                        | Answer moved to `retiredAnswers` together with the old field definition. Hidden, not destroyed                               | none                                      |
| Only in the new version, but a retired answer exists (field came back)                                                   | Retired answer converted with its own old definition and restored                                                            | `RESTORED`                                |
| Only in the new version                                                                                                  | Nothing to carry                                                                                                             | `NEW_FIELD` (marked required or optional) |
| Was optional and empty, now required                                                                                     | Nothing to carry                                                                                                             | `NOW_REQUIRED`                            |

**Notices explain; validation decides.** Submitting is never blocked by a notice. It is blocked by validating the answers against the current version with the same Zod-based validator the browser uses (`shared/src/validation`). A new required field or a broken answer therefore blocks submit automatically, and the notices tell the user why and where. Notices that no longer apply (the field now has a valid answer, or it was removed) are pruned on each save.

**Race with publishing.** Each autosave sends the `versionId` and `revision` it was based on. If a newer version was published meanwhile, the server answers `409`; the client reloads the draft (which migrates it) and shows the notices.

## 4. Authentication and access

- **Roles**: `admin` and `user`. Anyone can register, always as `user`; admins are created by seeding. Only admins reach the template endpoints; users read and write only their own drafts and submissions (every query is scoped by `userId`).
- **Tokens**: a 15-minute JWT access token and a 7-day opaque refresh token, both in `httpOnly`, `SameSite=Strict` cookies, so page scripts can never read them. The refresh cookie is only sent to `/api/v1/auth`.
- **Sessions**: only a SHA-256 hash of each refresh token is stored, with a TTL index that expires it. Every refresh **rotates** the token. Reusing an already-rotated token ends that session (it was probably copied), except within 15 seconds, which covers two tabs refreshing at once.
- **Fresh role checks**: each request re-reads the user, so deleting an account or changing a role takes effect immediately rather than when the token expires.
- **Hardening**: scrypt password hashes, identical responses and timing for "wrong password" and "unknown email", rate-limited login and register, and an Origin check on state-changing requests as CSRF defence in depth.

## 5. Decisions and trade-offs

1. **Embedded schema per version** instead of separate field collections: versions are immutable snapshots that are always read whole. The cost (repeating unchanged fields in every version) is small for forms.
2. **Snapshot, not diff**: each published version stores its full schema. Migration compares two snapshots by id, so no change log has to be kept consistent.
3. **Option ids as answers** rather than option values: keeps answers valid when an admin fixes a typo in an option. Option `value`s remain for readable exports.
4. **Retired answers carry their field definition**, so a restored value is converted with the type it was actually given in, even if many versions passed.
5. **Cleared values live in the notice, not in the answers.** Answers always match the current version's types, so the renderer and validator never deal with "foreign" values.
6. **One validator for both sides.** The browser uses it for per-step feedback; the server uses it as the final check. They cannot disagree.
7. **Unticked checkbox = no answer.** A required checkbox therefore means "must be ticked" (e.g. accepting terms).
8. **Text length is capped** (500 short text, 5000 long text) regardless of admin settings, to bound document size.
9. **scrypt instead of argon2/bcrypt** for passwords: equally suitable, built into Node, so no native add-on to compile on Windows or Alpine.
10. **Indexes are declared on the Mongoose models** and built at startup, instead of a separate migration tool. There is no data to migrate yet; a tool can be added when there is.
11. **Only the form tree is versioned.** A form's title and description are plain properties of the form and can be edited without publishing; field labels, options and structure are what users answer against, so only they are frozen in versions.
12. **Forms are archived, never deleted**, because submissions point at their versions forever.
13. **Autosave checks shape, submit checks rules.** A draft may hold work in progress (a half-typed email), so autosave only checks that each value has the right shape for its field type and drops keys that are not fields. Required fields and value rules are enforced on submit, inside the same transaction that creates the submission.
14. **File answers are rebuilt on the server.** The client sends only upload ids; name, size and type are read from the upload records, which must belong to the same user, form and field. A client cannot attach someone else's file or misreport a file's type.
15. **Users get 404, not 403, for other people's submissions and files**, so ids cannot be probed.
16. **The renderer has no form-specific code.** It walks the version's definition: each step is a wizard page, each section a card, each field is drawn by one component per type. Validation in the browser is the shared validator, so "Next" and "Submit" give the same answers the server will.
17. **Autosave never loses typing.** Saves are debounced and serialised. If the admin publishes while the user is typing, the save is refused (`409 FORM_UPDATED`); the client reopens the draft (which migrates it) and re-applies the keystrokes that were not saved yet, converted with the same rules as the migration, then saves them.
18. **The builder edits a plain tree with pure functions** (add, move, duplicate, change type…), which makes undo/redo trivial and the logic unit-testable. It saves the whole tree, never partial patches, and only when it is structurally valid; the same checks the server runs on publish are shown live as a problem list. Before publishing, the admin sees a field-by-field diff against the live version.

## 6. Not in scope

Conditional logic (show field X when Y), calculated fields, form-level permissions beyond admin/user, and editing a submission after it is sent (submissions are immutable by design).
