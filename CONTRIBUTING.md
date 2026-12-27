# Contributing to VeilFrame

Thank you for helping improve VeilFrame! Every change should protect our core guarantees: **local-only execution**, **zero runtime dependencies**, and **clear, honest redaction semantics**.

## Prerequisites

- **Node.js `>=20`** (CI runs on Node 24)
- **npm** (ships with Node.js)
- Chromium via Playwright if running end-to-end tests locally

## Getting Started

```bash
git clone https://github.com/kikku25/VeilFrame.git
cd veilframe
npm ci
npm run dev
```

## Available Scripts

| Command                 | Purpose                                                          |
| ----------------------- | ---------------------------------------------------------------- |
| `npm run dev`           | Start the Vite development server                                |
| `npm run typecheck`     | Run TypeScript type checking (`tsc --noEmit`)                    |
| `npm run lint`          | Lint source and config files with ESLint                         |
| `npm run format`        | Format files with Prettier                                       |
| `npm run format:check`  | Verify Prettier formatting without modifying files               |
| `npm run test`          | Run Vitest unit tests once                                       |
| `npm run test:watch`    | Run Vitest in watch mode                                         |
| `npm run test:coverage` | Run Vitest with coverage reporting                               |
| `npm run test:e2e`      | Run Playwright end-to-end tests against the built preview server |
| `npm run build`         | Build the static production bundle into `dist/`                  |
| `npm run check`         | Run `typecheck`, `lint`, `format:check`, `test`, and `build`     |

To run Playwright locally for the first time:

```bash
npx playwright install chromium
npm run build
npm run test:e2e
```

## Architecture Boundaries

Please respect module boundaries when adding or refactoring code:

- **`src/core/` keeps core math pure and DOM-free.** `types.ts`, `presets.ts`, `redact.ts`, `geometry.ts`, and `viewport.ts` must not touch `window`, `document`, network APIs, or storage. Offscreen `<canvas>` creation is confined to `compositor.ts` and `sample.ts`.
- **Zero runtime dependencies.** Do not add `dependencies` to `package.json`. Tooling/testing packages belong exclusively in `devDependencies` and must be justified.
- **`src/security/`** owns defensive guards (magic-byte/MIME validation, decompression-bomb checks, PNG chunk parsing, and metadata-safe export/clipboard helpers).
- **`src/state/`** owns ephemeral in-memory editor state transitions and Undo/Redo history without direct DOM manipulation.
- **`src/ui/`** handles studio DOM bindings, handcrafted inline SVG icons, pointer/keyboard interactions, styling, and viewport rendering orchestration.
- **`vite-plugins/`** holds build-time integrity plugins such as strict CSP injection.

## Pull Request Guidelines

1. Fork the repository and create a focused branch from `main`.
2. Keep pull requests small and scoped to one logical change.
3. Add or update unit tests in `tests/` for core/state/security changes, and E2E tests when changing user flows.
4. Run `npm run check` (and `npm run test:e2e` for UI/export/CSP changes) before submitting.
5. Complete the pull request template checklist honestly; do not fabricate test results or benchmarks.
6. Never commit real screenshots containing personal data, credentials, or internal URLs.

## Security Checklist for New Features

Before submitting a PR that touches rendering, imports, exports, build config, or dependencies, verify that:

- [ ] No outbound network requests (`fetch`, `XMLHttpRequest`, `WebSocket`, beacons, external images, fonts, or CDNs) are introduced.
- [ ] The production Content Security Policy in `vite-plugins/` is not weakened.
- [ ] Zero runtime `dependencies` were added to `package.json`.
- [ ] User-provided strings and filenames are never injected via `innerHTML` or equivalent unsafe sinks.
- [ ] Exported PNGs are freshly rasterized via Canvas so source metadata (EXIF/XMP/ICC) is not copied through.
- [ ] Solid Bar redaction continues to force opaque `alpha = 255` pixel overwrites.
- [ ] UI copy accurately distinguishes **Solid Bar** (recommended for secrets) from **Pixelate** and **Blur** (not guaranteed irreversible).

## Reporting Security Vulnerabilities

Do **not** open a public issue for security vulnerabilities. Follow the private reporting process in [SECURITY.md](SECURITY.md).
