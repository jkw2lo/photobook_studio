# To port to the web demo

The desktop app (`desktop` branch) runs ahead of the web demo (`main`, published to GitHub Pages
on merge). This list is what the demo is still missing. Add to it whenever desktop gains something;
take items off when they reach `main`.

**How to port:** branch from `main`, merge `desktop` into it (`git merge --no-ff desktop`), keep
main's web-only pieces (the `Backend` interface in `src/web/backend/`, demo projects, web wording),
implement anything new in the browser backend (`src/web/backend/browser/`), then check with
`npx tsc --noEmit`, `npx vitest run`, `npx playwright test` and `npm run build:pages`, and try the
built site locally before opening a PR to `main`. PR #7 (Dec 2026) is the worked example.

## Waiting to port

- [ ] **Choosing photos** (Choose step after import; `core/picks.ts`, `PhotoPicker.tsx`). The
      browser backend needs: a `kept` flag on its project–photo rows (beside `excluded`, in
      `src/web/backend/browser/db.ts`), `patchAsset` accepting `kept`, and `setPicks(projectId,
      picks)` saving many at once (desktop: `POST /api/projects/:id/assets/picks`). Add `kept` to
      demo projects' fixtures if they set `excluded`.
- [ ] **Back/Next in the setup's step bar** (UI only; comes with the merge).
- [ ] **Library filters renamed**: Hidden → Excluded, plus Kept (UI only).
- [ ] **Side table** for moving things between pages (`core/sideTable.ts`, `SideTable.tsx`,
      `sideTableActions.ts`; ⌘X/⌘C/⌘V). Pure document and UI, so it comes with the merge. The browser
      backend's in-use photo set (`assetIdsInUse` in `src/web/backend/browser/index.ts`) must add
      `photosOnTable(doc)`, as the desktop server does, so photos waiting there aren't removed.
- [ ] **Inside-cover note** reworded: endpapers are the printer's; page 1 prints (UI only).

## Desktop-only for now (in the demo they show a note instead)

Possible browser ports, each needing image processing done in the browser instead of sharp:

- [ ] Turn it into art (`supports.art`)
- [ ] Save edited photo / Saved edits (`supports.savedEdits`)
- [ ] Photo shadows, soft edges, tilt and turns in exported PDFs (`PdfEnv.photo` in the browser
      worker prints photos cropped and graded only)
