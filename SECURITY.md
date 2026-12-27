# Security Policy

VeilFrame is a static, local-only screenshot redactor and framer. All image decoding, redaction, framing, and PNG encoding run entirely inside your browser with zero backend servers, zero analytics, and zero outbound network requests.

## Threat Model & Redaction Irreversibility

Not all visual redaction tools provide the same resistance to recovery. Choose the right tool for the sensitivity of the content:

| Method        | How it works                                                                        | Irreversibility                                                                                                                                                                     | Recommended use                                                                                  |
| ------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Solid Bar** | Overwrites destination RGBA pixels with an opaque `#RRGGBB` fill (`alpha = 255`).   | **Irreversible** — original pixel values are completely replaced before export.                                                                                                     | Secrets, passwords, API keys, tokens, SSNs, financial data, faces, private IDs.                  |
| **Pixelate**  | Replaces each `pixelSize × pixelSize` tile with its block average.                  | **Partially irreversible** — fine detail is discarded, but large glyphs, silhouettes, or small tile sizes can allow educated guesses or brute-force visual matching.                | Low-sensitivity UI chrome, usernames, or decorative blurring where exact layout context matters. |
| **Blur**      | Applies a separable 3-pass box blur approximating a Gaussian kernel (`blurRadius`). | **Visually obscuring, not cryptographically irreversible** — high-contrast shapes, large text, or small radii may remain partially inferable visually or via deblurring heuristics. | Non-secret background context, benign UI noise, aesthetic softening.                             |

> **Rule of thumb:** Always use **Solid Bar** for anything you cannot afford to have recovered.

## Metadata Stripping & Safe Ingestion Architecture

1. **Strict allowlist & magic-byte validation** (`src/security/ingest.ts`): Only PNG, JPEG, and WebP files are accepted, verified strictly via binary magic bytes (`89 50 4E 47 0D 0A 1A 0A`, `FF D8 FF`, `RIFF....WEBP`). SVG, HTML, XML, GIF, and spoofed files are rejected regardless of extension or declared MIME type.
2. **Decompression-bomb limits**: Uploads are bounded to `25 MiB`, `8192px` per side, and `33,554,432` total pixels. PNG `IHDR` dimensions are pre-checked before decoding, and decoded dimensions are always re-validated afterward.
3. **Decode-to-canvas metadata stripping**: Files are decoded via `createImageBitmap(..., { imageOrientation: 'from-image' })` (with `HTMLImageElement` fallback), rasterized into a fresh `<canvas>` containing only raw RGBA pixels, and released immediately (`bitmap.close()` and `URL.revokeObjectURL()` in `finally`). Source EXIF, GPS, IPTC, XMP, `eXIf`, `tEXt`, `iTXt`, `zTXt`, and `tIME` metadata is discarded on ingest and never carried into the editor or export.
4. **Fresh PNG re-encoding** (`src/security/export.ts` & `src/security/png.ts`): Exports call `canvas.toBlob(..., 'image/png')` to emit clean, browser-generated PNG chunks. Export filenames are sanitized to `[a-zA-Z0-9_-]` (max 48 characters) with a timestamp suffix.
5. **Memory & object URL hygiene**: All temporary object URLs are revoked promptly after image decoding or download dispatch.

## Content Security Policy & Recommended HTTP Headers

Production builds inject the following strict CSP via `vite-plugins/csp.ts` (development builds omit it so Vite HMR works):

```text
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'none'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'
```

`frame-ancestors 'none'` is intentionally omitted from the `<meta>` tag because browsers ignore it inside HTML meta policies and emit console errors.

Static hosts such as GitHub Pages do not let repositories configure custom HTTP response headers. If you self-host VeilFrame behind a reverse proxy or CDN, set these HTTP headers explicitly:

```http
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'none'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=()
Cross-Origin-Opener-Policy: same-origin
```

## Reporting a Vulnerability

If you discover a security or privacy vulnerability (for example: metadata surviving export, CSP bypass, redaction leakage, parser crash, or unexpected network activity):

1. **Do not** open a public GitHub issue for unpatched security vulnerabilities.
2. Submit a private report via GitHub Security Advisories:
   `https://github.com/kikku25/veilframe/security/advisories/new`
3. Include a minimal reproduction (using synthetic screenshots only — never attach real secrets or personal data), affected browser/version, and expected vs. actual behavior.
4. Maintainers aim to acknowledge valid reports promptly, confirm severity, and publish a fix and advisory once verified.

## Non-Goals

- **Document redaction**: VeilFrame handles raster screenshots only (PNG, JPEG, WebP). It is not a PDF, Office, or vector editor.
- **Endpoint compromise**: A static web app cannot protect against malicious browser extensions, compromised browsers, OS-level malware, screen recorders, or clipboard managers.
- **Unredacted screenshot content**: VeilFrame only alters pixels inside regions you place. It cannot detect sensitive information visible in browser tabs, window titles, shadows, reflections, QR codes, or unmasked corners.
- **Cryptographic obfuscation for Blur / Pixelate**: Only **Solid Bar** guarantees irreversible removal of underlying pixel values.
