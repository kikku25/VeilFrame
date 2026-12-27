# Changelog

All notable changes to **VeilFrame** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Opt-in local WASM OCR auto-detection for sensitive text.
- Batch redaction queue for processing multiple local screenshots.
- Custom keyboard shortcut remapping stored locally.

## [0.1.0] - 2026-12-27

### Added

- Local-only HTML5 Canvas screenshot redaction and framing studio with zero runtime dependencies.
- Redaction tools: opaque **Solid Bar** (`alpha = 255`), separable 3-pass box **Blur** (`6–48px`), and mosaic **Pixelate** (`6–40px`).
- Canonical integer image-space redaction regions with drag-to-redact, 8-handle resizing, move, and `1px`/`10px` keyboard nudging.
- Image input via file upload, drag-and-drop, clipboard paste, and a locally generated procedural demo screenshot.
- Framing controls with presets, linked/unlinked padding, curved corners, optional border/shadow, flat background colors, and transparent export.
- Undo/Redo history, compare-original hold (`\`), viewport pan/zoom/fit controls, and keyboard shortcuts (`1`, `2`, `3`, `V`, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`/`Y`, `Delete`/`Backspace`, `Arrow`/`Shift+Arrow`, `\`, `Space+Drag`, `0`, `+`/`-`, `Esc`, `Ctrl/Cmd+S`, `Ctrl/Cmd+C`).
- Metadata-stripped PNG export at `1x` and `2x` scale with Copy PNG and Download PNG actions.
- Build-time strict Content Security Policy plugin enforcing zero network uploads.
- GitHub Actions CI, CodeQL static analysis, GitHub Pages deployment workflow, Dependabot config, and community governance files.

[Unreleased]: https://github.com/kikku25/VeilFrame/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/kikku25/VeilFrame/releases/tag/v0.1.0
