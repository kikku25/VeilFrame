<div align="center">

<a href="https://kikku25.github.io/VeilFrame/">
  <img src="./public/favicon.svg" width="72" height="72" alt="VeilFrame logo" />
</a>

<h1>VeilFrame</h1>

<p>
  <strong>Local-only HTML5 Canvas screenshot redactor &amp; framer.</strong><br />
  Scrub emails, phone numbers, IDs, and API keys, wrap in curved corners with flat padding, and export metadata-stripped PNGs — without a single byte leaving your browser.
</p>

<p>
  <a href="https://github.com/kikku25/VeilFrame/actions/workflows/ci.yml">
    <img src="https://github.com/kikku25/VeilFrame/actions/workflows/ci.yml/badge.svg" alt="CI" />
  </a>
  <a href="https://github.com/kikku25/VeilFrame/actions/workflows/codeql.yml">
    <img src="https://github.com/kikku25/VeilFrame/actions/workflows/codeql.yml/badge.svg" alt="CodeQL" />
  </a>
  <a href="https://github.com/kikku25/VeilFrame/actions/workflows/pages.yml">
    <img src="https://github.com/kikku25/VeilFrame/actions/workflows/pages.yml/badge.svg" alt="Pages" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/Uploads-Zero%20(Local--Only)-0f766e?style=flat-square" alt="Zero Uploads" />
  <img src="https://img.shields.io/badge/Runtime%20Deps-0-18181b?style=flat-square" alt="Zero Runtime Dependencies" />
  <img src="https://img.shields.io/badge/CSP-connect--src%20%27none%27-0284c7?style=flat-square" alt="Strict CSP" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178c6?style=flat-square" alt="TypeScript Strict" />
</p>

<p>
  <a href="https://kikku25.github.io/VeilFrame/"><strong>Live App</strong></a>
  &nbsp;·&nbsp;
  <a href="#features">Features</a>
  &nbsp;·&nbsp;
  <a href="#security-model">Security Model</a>
  &nbsp;·&nbsp;
  <a href="#keyboard-shortcuts">Shortcuts</a>
  &nbsp;·&nbsp;
  <a href="#quick-start">Quick Start</a>
  &nbsp;·&nbsp;
  <a href="./SECURITY.md">Security</a>
</p>

</div>

<hr />

<h2 id="features">Features</h2>

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Redaction Engine</strong>
      <ul>
        <li><strong>Solid Bar</strong> — opaque <code>#RRGGBB</code> overwrite (<code>alpha = 255</code>)</li>
        <li><strong>Blur</strong> — separable 3-pass box blur (<code>6–48px</code>), zero edge bleed</li>
        <li><strong>Pixelate</strong> — alpha-weighted mosaic tiles (<code>6–40px</code>)</li>
        <li>Canonical integer coordinates with 8-handle resize &amp; move</li>
        <li>Undo / Redo history with gesture coalescing</li>
        <li>Hold-to-compare original (<kbd>\</kbd>) before export</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <strong>Framing &amp; Workflow</strong>
      <ul>
        <li>Paste (<kbd>Ctrl</kbd>+<kbd>V</kbd>), drag-and-drop, or browse (PNG, JPEG, WebP)</li>
        <li>Curved corners &amp; flat padding (linked or unlinked X/Y)</li>
        <li>Presets: Bug Report, Slack / Chat, Presentation, Tight, Raw</li>
        <li>Optional 1px border, subtle shadow &amp; transparent corners</li>
        <li>One-click <strong>Copy PNG</strong> &amp; <strong>Download PNG</strong> (<code>1×</code> / <code>2×</code>)</li>
        <li>Built-in synthetic demo screenshot for instant testing</li>
      </ul>
    </td>
  </tr>
</table>

<h2 id="security-model">Security &amp; Privacy Model</h2>

<p>
  Redaction renders destructively into exported PNG pixels with zero runtime dependencies and a strict build-time CSP (<code>connect-src 'none'</code>). Choose the mode matching your data:
</p>

<table>
  <thead>
    <tr>
      <th align="left">Mode</th>
      <th align="left">Risk Profile</th>
      <th align="left">Recommended Use</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Solid Bar</strong></td>
      <td><strong>Irreversible</strong> — source pixels fully replaced</td>
      <td>API keys, tokens, passwords, PII, session cookies, private IDs</td>
    </tr>
    <tr>
      <td><strong>Pixelate</strong></td>
      <td><strong>Partial</strong> — small tiles may retain length or silhouette hints</td>
      <td>Casual UI labels, non-secret names</td>
    </tr>
    <tr>
      <td><strong>Blur</strong></td>
      <td><strong>Weakest</strong> — not cryptographically irreversible</td>
      <td>Softening benign background context only</td>
    </tr>
  </tbody>
</table>

<blockquote>
  <strong>Metadata stripping:</strong> Files are validated by binary magic bytes and rasterized to a fresh Canvas. Export re-encodes via <code>canvas.toBlob('image/png')</code>, discarding EXIF, GPS, XMP, and PNG text chunks (<code>eXIf</code>, <code>tEXt</code>, <code>iTXt</code>, <code>zTXt</code>, <code>tIME</code>). Full threat model and HTTP headers: <a href="./SECURITY.md"><strong>SECURITY.md</strong></a>.
</blockquote>

<h2 id="keyboard-shortcuts">Keyboard Shortcuts</h2>

<details>
  <summary><strong>Show shortcut reference</strong></summary>
  <br />
  <table>
    <thead>
      <tr>
        <th align="left">Shortcut</th>
        <th align="left">Action</th>
        <th align="left">Shortcut</th>
        <th align="left">Action</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><kbd>1</kbd></td>
        <td>Solid Bar tool</td>
        <td><kbd>Arrow</kbd> / <kbd>Shift</kbd>+<kbd>Arrow</kbd></td>
        <td>Nudge <code>1px</code> / <code>10px</code></td>
      </tr>
      <tr>
        <td><kbd>2</kbd></td>
        <td>Blur tool</td>
        <td><kbd>\</kbd> (hold)</td>
        <td>Compare original image</td>
      </tr>
      <tr>
        <td><kbd>3</kbd></td>
        <td>Pixelate tool</td>
        <td><kbd>Space</kbd>+Drag</td>
        <td>Pan viewport</td>
      </tr>
      <tr>
        <td><kbd>V</kbd></td>
        <td>Select / Move tool</td>
        <td><kbd>0</kbd> / <kbd>+</kbd> / <kbd>-</kbd></td>
        <td>Fit / Zoom in / Zoom out</td>
      </tr>
      <tr>
        <td><kbd>Ctrl/Cmd</kbd>+<kbd>Z</kbd></td>
        <td>Undo</td>
        <td><kbd>Esc</kbd></td>
        <td>Deselect / close popover</td>
      </tr>
      <tr>
        <td><kbd>Ctrl/Cmd</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> / <kbd>Y</kbd></td>
        <td>Redo</td>
        <td><kbd>Ctrl/Cmd</kbd>+<kbd>S</kbd></td>
        <td>Download PNG</td>
      </tr>
      <tr>
        <td><kbd>Delete</kbd> / <kbd>Backspace</kbd></td>
        <td>Delete selected region</td>
        <td><kbd>Ctrl/Cmd</kbd>+<kbd>C</kbd></td>
        <td>Copy PNG to clipboard</td>
      </tr>
    </tbody>
  </table>
</details>

<h2 id="quick-start">Quick Start</h2>

<p>Requires <strong>Node.js <code>&gt;=20</code></strong> and <code>npm</code>.</p>

<pre><code>npm ci
npm run dev            # Start Vite dev server
npm run check          # Typecheck, lint, format check, unit tests, and build
npm run test:coverage  # Run Vitest unit tests with coverage
npm run test:e2e       # Run Playwright E2E suite (Chromium + Mobile)
npm run build          # Output static dist/ bundle with strict CSP</code></pre>

<details>
  <summary><strong>Architecture</strong></summary>
  <br />
  <table>
    <tbody>
      <tr>
        <td><code>src/core/</code></td>
        <td>Pure math &amp; invariants (<code>types.ts</code>, <code>presets.ts</code>, <code>geometry.ts</code>, <code>viewport.ts</code>, <code>redact.ts</code>), offscreen Canvas compositor (<code>compositor.ts</code>), and synthetic demo generator (<code>sample.ts</code>).</td>
      </tr>
      <tr>
        <td><code>src/security/</code></td>
        <td>Magic-byte &amp; MIME guards, pre-decode PNG <code>IHDR</code> checks, PNG chunk parser (<code>png.ts</code>), and safe export/clipboard helpers (<code>export.ts</code>).</td>
      </tr>
      <tr>
        <td><code>src/state/</code></td>
        <td>Ephemeral in-memory store and bounded Undo/Redo history manager.</td>
      </tr>
      <tr>
        <td><code>src/ui/</code></td>
        <td>Studio DOM bindings, inline SVG icons, pointer/keyboard state machine, and styling.</td>
      </tr>
      <tr>
        <td><code>vite-plugins/</code></td>
        <td>Build-time strict CSP injection (<code>default-src 'none'</code>, <code>connect-src 'none'</code>).</td>
      </tr>
    </tbody>
  </table>
</details>

<details>
  <summary><strong>Deploy to GitHub Pages</strong></summary>
  <br />
  <ol>
    <li>Set <strong>Settings → Pages → Build and deployment → Source</strong> to <strong>GitHub Actions</strong>.</li>
    <li>Push to <code>main</code> — <code>.github/workflows/pages.yml</code> deploys automatically.</li>
  </ol>
</details>

<h2>Roadmap</h2>

<ul>
  <li>Opt-in local WASM OCR auto-detection for emails, phone numbers, and tokens.</li>
  <li>Batch redaction queue for processing multiple local screenshots in sequence.</li>
  <li>Custom keyboard shortcut remapping stored locally in the browser.</li>
</ul>

<hr />

<div align="center">
  <p>
    <a href="./LICENSE"><strong>MIT License</strong></a>
    &nbsp;·&nbsp;
    <a href="./CONTRIBUTING.md">Contributing</a>
    &nbsp;·&nbsp;
    <a href="./CODE_OF_CONDUCT.md">Code of Conduct</a>
    &nbsp;·&nbsp;
    <a href="./CHANGELOG.md">Changelog</a>
  </p>
</div>
