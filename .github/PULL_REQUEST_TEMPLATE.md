## Summary

<!-- Briefly describe what changed and why. Link any related issue. -->

## Type of Change

- [ ] Bug fix
- [ ] Feature
- [ ] Security / CSP hardening
- [ ] Documentation / DX
- [ ] Refactor / tests

## Verification Checklist

- [ ] `npm run typecheck` passed
- [ ] `npm run lint` passed
- [ ] `npm run format:check` passed
- [ ] `npm run test` (or `npm run test:coverage`) passed
- [ ] `npm run test:e2e` passed (required for UI, interaction, export, or CSP changes)
- [ ] `npm run build` passed

## Architecture & Security Checklist

- [ ] **No runtime dependencies added** (`package.json` has no `dependencies` field)
- [ ] **Strict CSP preserved** (`vite-plugins/` policy not weakened; zero outbound network requests)
- [ ] **`src/core/` boundaries preserved** (math modules stay DOM-free; no `window`, storage, or network access)
- [ ] **No unredacted sensitive screenshots** committed or attached to this PR
- [ ] **Documentation updated** (if shortcuts, exports, security guarantees, or presets changed)

## Notes for Reviewers

<!-- Include testing notes, edge cases checked, or N/A. Do not paste fabricated results. -->
