# Changelog

All notable changes to GLYPH are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and GLYPH uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

No release has been published yet. This section describes what the first
release, 0.1.0, will contain.

### Fixed

- Highlighting, notes and bookmarks work again on the new chatgpt.com page layout.

### Added

- ChatGPT support (`chatgpt.com`, `chat.openai.com`): normal and Project
  conversations, in-page (SPA) navigation, reloads and lazily rendered messages.
- Highlights in five colours from a floating toolbar, using the CSS Custom
  Highlight API (no changes to the page's DOM), with an overlay fallback.
- Highlight notes, message notes, conversation notes and message bookmarks.
- Contextual text anchoring and automatic restoration. Highlights that can't be
  matched safely are marked orphaned, kept, and can be re-anchored manually.
- Side panel for the current conversation, popup, and a dashboard with search
  and filters across conversations, grouped by platform and Project.
- Light and dark themes.
- Local-first storage in IndexedDB (Dexie) with revisions, device ids,
  tombstone deletion, change logs and schema migrations.
- JSON and ZIP export (everything or selected conversations) with schema
  version, device id, record counts and SHA-256 checksum.
- Import with validation, preview, duplicate detection and conflict detection
  that doesn't rely on timestamps; conflicts are resolved as keep local, use
  imported, keep both or merge manually.
- Experimental (disabled) adapters for Claude, Gemini and generic pages.
- Unit, integration and Playwright end-to-end tests; ESLint; GitHub Actions CI.
- Project documentation and community files (MIT license, contributing guide,
  code of conduct, security policy, issue and pull request templates).

### Security

- Backups and API inputs accept only http(s) conversation URLs.
- The in-page brand mark is inlined, so no `web_accessible_resources` are
  exposed to websites.

[Unreleased]: https://github.com/ahsanulhoqueabir/glyph/commits/main
