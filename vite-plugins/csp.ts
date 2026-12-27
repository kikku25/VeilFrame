import { type Plugin } from 'vite';

export const PRODUCTION_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "connect-src 'none'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/**
 * Injects a strict Content-Security-Policy meta tag during production builds only,
 * keeping Vite dev-server HMR functional while shipping zero-network enforcement.
 * Note: `frame-ancestors` is intentionally omitted here because browsers ignore it
 * inside `<meta>` tags and log console errors; configure it via HTTP headers (see SECURITY.md).
 */
export function createCspPlugin(): Plugin {
  return {
    name: 'veilframe:production-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler() {
        return [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: PRODUCTION_CSP,
            },
            injectTo: 'head-prepend',
          },
        ];
      },
    },
  };
}
