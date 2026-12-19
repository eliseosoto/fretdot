# Fretdot

Offline-first PWA for learning notes on the guitar fretboard.

- **Live app**: https://eliseosoto.github.io/fretdot/
- **Stack**: Vite 8, Svelte 5 (runes mode), TypeScript, `vite-plugin-pwa`, Baseline CSS
- **Scope**: Standard tuning (`E A D G B E`), frets `0–12`, vertical mobile-first fretboard

## Local Development

```bash
pnpm install
pnpm dev
```

## Checks & Builds

```bash
pnpm check        # Prettier check, ESLint, svelte-check, and Vitest
pnpm build        # Production build (defaults to base '/')
pnpm preview      # Preview production build locally
pnpm test:e2e     # Playwright E2E and visual screenshot tests
```

To test the GitHub Pages subpath build locally:

```bash
VITE_BASE_PATH=/fretdot/ pnpm build
```

## Updating Golden Screenshots

Playwright visual goldens live in `tests/e2e/__screenshots__/` and are generated on Linux (`ubuntu-latest`) to stay deterministic across platforms.

From GitHub, open **Actions → Update Screenshots → Run workflow** on any branch to regenerate and commit updated PNGs automatically without running Linux or Docker locally.

## Releases

Versioning and changelogs are automated via Conventional Commits and Release Please. Every push to `main` deploys to GitHub Pages.
