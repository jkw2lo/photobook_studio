# Photobook Studio: working notes

A local-first photobook editor. Architecture: `docs/ARCHITECTURE.md`. Design standard: `docs/DESIGN_LAB.md`.

## Designing themes, templates and layouts: start in the Design Lab

The visual quality of the finished book is the product. Every new theme, book template, edition or
page layout is designed and reviewed in the **Design Lab** (`design-lab/`) *before* it is added to
the app. The six **Editions** (`src/core/editions.ts`) were made this way and are the reference for
quality. Older templates in `bookTemplates.ts` predate the lab and are not the standard to copy.

1. **Design it in the lab first.** Add the identity to `design-lab/data/identities.js` (paper, ink,
   accent, type roles in pt, margins, gap, and its `behaviour`) and its variants to
   `design-lab/layouts.js`. Render it with the shared sample photos (Books and Compare views), at
   true spread proportions. Prepare the photos with `node scripts/design-lab-photos.mjs <folder>`.
2. **Critique it, in writing, and revise.** Add a note per spread to `design-lab/notes.js`: what
   works, what is weak, what was rejected and why. Ask of every spread: would it look at home in a
   published photography book? Is there one clear hierarchy? Is the whitespace doing something? Are
   the photos shown at their best? Does it differ from the identity's other spreads, and from other
   identities? Rejected attempts go in `explorations` with the reason.
3. **Hold to the lab's principles** (Principles & review view; `docs/DESIGN_LAB.md`):
   - One relationship that crosses the gutter (a shared foot, top or baseline) beats any grid.
   - Frames take the photo's own shape (`fit: 'photo'`); crop only for deliberate bleeds, bands and
     edge-to-edge cells.
   - Mixed shapes sit at matched heights, or stand on one line.
   - Nothing important in the fold: anything that crosses it must pass the fold check.
   - An identity changes the *shape* of layouts, not just fonts and colours. If two identities
     share a spread, one has lost its voice.
   - Dense spreads (4–6 photos) must still have hierarchy. Sparse must look confident, not empty.
   - Equal frames in a grid ("three equal frames") are the failure mode to beat.
   - No text pages unless asked; words in layouts are suggestions that never print unwritten.
4. **Then port it to the app** following `src/core/editions.ts`: a type pack, a theme, layouts
   generated from the identity's behaviour, an arrangement (its rhythm, plus `rare` designs for
   pauses and openers, and an `opening`: a half-title for page 1 and a title spread for pages 2–3),
   and a book template with a cover no other template uses. Page 1 is always a single right-hand
   page facing the unprinted inside cover: design two-page titles for pages 2–3, never for page 1. Convert lab type
   sizes with the module's factor (lab pt are for a 240 mm page; the app's for an 8 in page).
5. **Check it as a real book**, through the export pipeline, not only in tests:
   `npx tsx scripts/render-editions.ts <out-dir> <edition-id>`, then
   `swift scripts/render-pdf.swift <out-dir>/<id>.pdf <out-dir>/<id> 36 --spreads` and
   `npx tsx scripts/contact-sheet.ts <out-dir>/<id> <out-dir>/<id>.png`. Look at every spread, and
   at the whole sequence for rhythm (a pause repeated four times is a bug).
6. Fonts must be open-licence and embed in PDFs: add them to `FONT_FAMILIES` in `src/core/fonts.ts`
   and run `npx tsx scripts/gen-fonts-css.ts` (tests/fonts.test.ts checks both).

## Privacy

Personal photos never leave the machine and are never committed: `design-lab/photos/` is
git-ignored, and the root `.gitignore` also ignores any folder named `data` (force-add code there,
such as `design-lab/data/*.js`).

## Checks

`npx tsc --noEmit` and `npx vitest run` before committing.
