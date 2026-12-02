# Games monorepo migration record

Date: 2026-12-02

## A0 baseline

- Production runner entry: root `index.html`, static GitHub Pages deployment.
- Existing assets: root `asset/`; spelling `charactor` is compatibility-sensitive.
- Existing saves: `amaterasu-*` localStorage keys in the root runner and unchanged.
- Existing networking: `packages/multiplayer`, `packages/runner-adapter`, and
  `workers/signaling`; the Cloudflare Worker remains unchanged.
- Existing package manager: npm workspaces with one root `package-lock.json`.
- Before migration, multiplayer unit tests (7) and workspace TypeScript checks
  passed. The signaling workspace had no tests and used `--passWithNoTests`.
- The root runner has no browser E2E suite. Its required manual regression areas
  are title/tutorial, start countdown, kana questions, jump/collision, stage
  transition, result review, and two-device room play.

## Migration decisions

1. Keep the runner and every asset in place. `apps/amaterasu-runner` supplies an
   independent Vite build entry rooted at the same source, so paths, saves, and
   the published URL remain compatible.
2. Add `apps/grammar-battle` and `apps/cursed-home-run` as independent TypeScript
   vertical slices. Apps never import each other.
3. Extract only deterministic random/storage primitives to `packages/game-core`
   and four-choice question data/deck logic to `packages/quiz-engine`.
4. Keep battle authority/HP in Grammar Battle and flight physics/curse rules in
   Cursed Home Run. The multiplayer SDK does not know either game's rules.
5. Do not change deployment, Cloudflare configuration, billing, or the current
   signaling Worker.

## Rollback

The migration is additive. Removing the two new app directories, the two shared
packages, and their root workspace scripts restores the earlier layout; the root
runner needs no file move or save migration.

## Known limits

- The new prototypes have not been tested on physical Android or iOS devices.
- Cursed Home Run uses placeholder glyphs for the teacher and Zora until dedicated
  art is supplied.
- New game online modes are deliberately absent. Their pure engines are prepared
  for adapters to the existing multiplayer package in a later phase.
- The runner build reports that its existing classic multiplayer bundle is kept
  external. This is intentional because production already serves it from
  `asset/js/kami-multiplayer.js`.
