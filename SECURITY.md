# Security Policy

## Supported versions

GLYPH is pre-1.0. Security fixes are made on `main` and shipped in the next
release; only the latest release is supported.

| Version | Supported |
|---|---|
| 0.1.x (latest) | ✅ |
| older | ❌ |

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Report privately using GitHub's private vulnerability reporting: open the
repository's **Security** tab and choose **Report a vulnerability**. If that
option isn't available, open a public issue that only asks the maintainer
([@ahsanulhoqueabir](https://github.com/ahsanulhoqueabir)) for a private contact
channel, without any vulnerability details.

Please include:

* the GLYPH version (or commit) and Chrome version,
* steps to reproduce, or a proof of concept,
* the impact you believe it has (for example: data exposure to a website,
  script execution in an extension page, data loss during import).

This is a volunteer-maintained project, so there is no guaranteed response
time. The maintainer aims to acknowledge reports within a week, keep you
informed while a fix is prepared, and credit you in the changelog unless you
prefer otherwise. Please give a reasonable amount of time for a fix before any
public disclosure.

## Scope

In scope, for example:

* a website (such as chatgpt.com) reading or modifying GLYPH data, or detecting
  or driving the extension beyond what it shows on the page,
* script injection into GLYPH's pages or in-page UI,
* crafted backup files that bypass validation, execute code, or corrupt or
  silently overwrite existing data,
* GLYPH sending data over the network.

Out of scope: vulnerabilities in Chrome itself or in the AI platforms, and
attacks that require an attacker who already controls the user's browser
profile or machine.

## Security design (summary)

These properties are implemented and covered by tests or review; see
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for details.

* All data stays in IndexedDB in the extension's own origin. GLYPH makes no
  network requests and has no telemetry.
* Permissions: only `sidePanel`, plus content-script access to `chatgpt.com`
  and `chat.openai.com`. No `web_accessible_resources` and no
  `externally_connectable`, so web pages can neither probe for GLYPH nor
  message its background worker. The background accepts messages only from
  GLYPH's own contexts.
* Every API call is validated with Zod. Backup imports are size-limited,
  schema-validated (including http(s)-only URLs), checksum-verified and applied
  in a single transaction; any failure writes nothing.
* User-provided text is never rendered as HTML (enforced by an ESLint rule in
  `src/`). Extension pages use Manifest V3's default restrictive CSP.
