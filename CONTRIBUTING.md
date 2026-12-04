# Contributing to GLYPH

Thanks for helping. GLYPH is a local-first Chrome extension, so contributions are
judged first on **data integrity**, **privacy** and **correct text restoration**,
then on features and polish.

By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).
Security issues: please follow [SECURITY.md](SECURITY.md) instead of opening a
public issue.

## Ways to contribute

* **Report a bug** or **request a feature** using the issue templates.
* **Fix ChatGPT selector breakage:** if GLYPH stops working after a ChatGPT
  update, the fix almost always belongs in `src/adapters/chatgpt/selectors.ts`.
* **Implement a platform adapter** (Claude, Gemini): see
  [docs/PLATFORM_ADAPTERS.md](docs/PLATFORM_ADAPTERS.md).
* Improve docs and tests.

For larger changes (new features, schema or backup-format changes, new
permissions), open an issue first so the approach can be agreed before you write
the code.

## Development setup

Requirements: Node.js 20+ (`.nvmrc` pins 22), npm, and Chrome/Chromium 116+.

```bash
npm install
```

```bash
npm run build
```

Load `dist/` via `chrome://extensions` → Developer mode → **Load unpacked**.
More detail, including debugging tips, is in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Checks

Run these before opening a pull request. CI runs the same commands.

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint (TypeScript, React hooks, no `innerHTML` in `src/`) |
| `npm run typecheck` | strict TypeScript |
| `npm test` | unit + integration tests (Vitest) |
| `npm run build` | production build of the extension |
| `npm run test:e2e` | builds, then drives the extension in Chromium (Playwright) |
| `npm run check` | lint + typecheck + tests + build in one go |

The E2E test needs a Playwright Chromium. If you don't have one yet:

```bash
npx playwright install chromium
```

## Branch strategy

* `main` is the release branch and should always build and pass CI.
* Work on a short-lived branch off `main`, named by type:
  `fix/…`, `feat/…`, `docs/…`, `refactor/…`, `test/…`, `chore/…`
  (for example `fix/chatgpt-project-title`).
* Open a pull request into `main`. Rebase on `main` if your branch falls behind.

## Coding standards

* **Strict TypeScript.** No `any`; prefer precise types. The `@/` alias maps to `src/`.
* **Respect the layers.** Platform DOM knowledge lives only in
  `src/adapters/<platform>/`. `src/core` must not import from adapters, React
  or Chrome APIs.
* **Writes go through services** inside a Dexie transaction, and every API
  input is validated with Zod in `src/shared/schemas/api.ts`.
* **Never render user text as HTML.** Use React or `textContent`.
* **Stay local-first.** No network requests, telemetry or analytics. New
  Chrome permissions need a strong justification in the PR.
* **Never mis-attach a highlight.** When an anchor can't be matched with
  confidence, it must become orphaned rather than guess.
* **Schema changes:** add a new Dexie `version(n)` with an upgrade function and
  a migration test; never edit a published version. Backup format changes bump
  `BACKUP_SCHEMA_VERSION` and add a migration in
  `src/services/migration/backup-migrations.ts`.
* **Tests:** bug fixes come with a test that fails without the fix; features
  come with unit tests and, if user-facing, an E2E step.
* **Docs live with the code.** If you change behaviour described in `docs/` or
  the README, update them in the same PR, and add an entry under
  `Unreleased` in [CHANGELOG.md](CHANGELOG.md).

## Commit messages

Use short imperative subjects, optionally with a type prefix, for example
`fix: keep project name when title is empty` or
`feat(adapter): add Gemini message detection`. Explain the *why* in the body
when it isn't obvious.

## Pull requests

* Fill in the pull request template.
* Keep PRs focused: one logical change per PR.
* Make sure `npm run check` and `npm run test:e2e` pass locally.
* Include screenshots for UI changes (light and dark).
* Note any change to permissions, stored data, or the backup format.
* A maintainer reviews every PR; please respond to review comments rather than
  force-pushing over them.

## License

By contributing, you agree that your contributions will be licensed under the
[MIT License](LICENSE).
