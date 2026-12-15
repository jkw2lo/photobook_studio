# Design Lab: Phase 1 design validation

The answer to `PHOTOBOOK_DESIGN_SPEC.md` §12: a repository assessment, a browsable prototype of the three MVP identities, a critique of it, and a plan. Nothing in the editor (`src/`) was changed.

## Run it

```bash
node scripts/design-lab-photos.mjs "/path/to/a/folder/of/originals"   # once: prepares the sample photos
python3 -m http.server 5199 --bind 127.0.0.1                         # from the repo root
```

Open http://127.0.0.1:5199/design-lab/ (or the `design-lab` entry in `.claude/launch.json`). It has four views: **Books** (each identity as a nine-spread sequence with a rhythm strip), **Compare** (one archetype in all three identities, with alternative photo sets), **Explorations** (rejected and alternative variants, with reasons) and **Principles & review**. **Guides** shows margins, the binding zone and frame sizes.

The sample photos are 20 of your own photos from Beijing, November 2026. They are prepared locally into `design-lab/photos/`, which is **git-ignored**. Nothing is uploaded, and fonts are served from `node_modules`.

## 1. Repository assessment

**Stack.** TypeScript throughout. React 19 + Zustand (undo via snapshots) + Vite in `src/web`. A Node/Express server bound to 127.0.0.1 with `node:sqlite`, sharp (thumbnails, HEIC via `sips`), and PDFKit for export, in `src/server`. Pure domain logic in `src/core` (enforced by a test). Vitest + Playwright. Fonts from `@fontsource`. See `docs/ARCHITECTURE.md`.

**Already implemented, and well beyond the spec's Phase 2–4:** import with EXIF, dedupe and quality analysis; auto-draft generator; spread canvas with crop/zoom/rotate/snap; undo/redo; chapters; covers with spine maths; preflight (DPI, bleed, binding zone); verified PDF export with Trim/BleedBox; versions; 29 book templates and 28 themes.

**What matches the spec's architecture:** mm units in spread space; crop stored as `{cx, cy, zoom}` (non-destructive); one `imagePlacement()` shared by preview and PDF; local-first by construction (no outbound network code, CSP `'self'`).

**What does not:**
- **Templates are code that writes absolute geometry.** `src/core/templates.ts`, `bookTemplates.ts` and `arrangements.ts` compute boxes directly. There is no separate notion of identity vs. layout vs. composition: a template mixes theme, decorations, layout and text pages.
- **Breadth over depth.** 29 templates and 28 themes, of which earlier feedback called several amateur or collage-like. The spec, and your brief, ask for the reverse.
- **The generator is the primary interaction.** The spec makes it secondary to user-chosen layouts.

**Recommendation:** keep the engine (import, canvas, crop model, preflight, PDF, persistence), which is solid and already print-aware. Replace the *template layer* with the model the lab proves out (below), and retire most of the existing templates rather than port them.

## 2. What the prototype shows

- Round 1: 3 identities × 9 archetypes (title, opener, panorama, trio, hero + supporting, diptych, quiet frame, index, closing), plus variants explored and judged. Round 2 expanded this to 6 identities × 14 archetypes; see §2b.
- Each identity is a nine-spread book in the same order with the same photos, so rhythm can be judged as a sequence.
- Three photo sets per archetype (reference / other orientations / with a square) test adaptability.
- An automatic flag catches a subject near the fold or heavy cropping.

The full critique is in the lab (**Principles & review**, and the notes beside every spread). In short:

1. **One shared line across the gutter** is what made weak drafts good: a hero's foot the details stand on, a title baseline meeting a photo's foot. The layout engine should model alignment *lines*, not only boxes.
2. **Fit by default, fill on purpose.** Frames take the photo's own shape inside a box. Cropping happens only for bleeds and bands, where it is measured.
3. **Matched heights** make mixed orientations look intended.
4. **The fold is a design problem.** The first panorama put the Great Wall in the binding. A stored crop (zoom 1.3, slid left) fixed it. The editor needs that check, plus a one-gesture fix.
5. **Identity changes the shape of a layout, not just its fonts.** When two identities shared one variant, one lost its voice.
6. **Revised during review:** Editorial hero, Editorial quiet frame, the index in all three identities, Quiet trio, Monograph hero, and the panorama crops. **Rejected:** three equal frames, a title over a spread-wide photo, hero across the gutter, a pair on one page, and fixed-cell contact sheets.
7. **Still weak:** Editorial's closing spread, index row balancing, Editorial trio with a landscape lead, and Quiet hero with a portrait hero.

## 2b. Round 2, after review (11 December)

Your feedback: Quiet felt too empty; Monograph is the one you'd pick; real trips need more photos per spread; you want more styles in the spirit of luxury coffee-table books. What changed:

- **Japanese Quiet, fuller.** Frames grew 30–50%. Stone pages and vertical place labels (a genuine Japanese typographic convention) give the white space a counterweight. It is still the most restrained identity.
- **Five dense spreads:** numbered sequence (6 photos), four-frame grid (4), feature + four (5), two full pages, location story (4). Each book is now 15 spreads, with ~70 placements from 41 photos.
- **Three new identities** that model how luxury coffee-table books behave, without copying any publisher's branding:
  - **Grand Tour:** bleeds, a Didone display face, one book colour taken from the photos, captions at the back.
  - **Atelier:** a fashion-house monograph. Frames butted against the gutter and the head of the page, wide-tracked thin capitals, giant numerals.
  - **Heritage Edition:** tinted stock, matted plates, roman numerals.
- **Behaviour tokens.** Shared layouts read each identity's `behaviour` (bleed / butt / mat / stepped), so 6 identities × 14 archetypes did not need 84 hand-written layouts.
- **Two engine rules found by reviewing renders:**
  - Rows must come from a *balanced* split. First-fit filling left lone photos on the last row.
  - Page-filling identities need *exact-fit blocks*, where each photo is cropped slightly so a block covers a page exactly.

**Round 3 fixes** to the spreads flagged weak in round 2:
- **Grand Tour hero:** now on its own page over a paper foot, with details tiled opposite. A band across the spread put the hall in the fold, because a centred subject can't cross the gutter.
- **Grand Tour diptych:** a pair mounted on the book colour, no longer a copy of the full pair.
- **Grand Tour trio:** the facing page is tiled edge to edge.
- **Quiet four-frame grid:** stepped pairs about the gutter.
- **Monograph and Heritage feature + four:** rows facing a plate, standing on one baseline.

**Open:**
- The crop check counts only cropped area, so it flags focal-safe crops too. It should weigh focal points.
- A spread-crossing hero should only be offered for photos whose subject passes the fold check.

## 2c. In the app: the six Editions (round 4)

The six identities now ship as book templates in a new **Editions** category, first in the template picker. They live in `src/core/editions.ts`, built from the app's own parts:
- a type pack and a theme each;
- layouts generated from each identity's behaviour (bleed / quiet / plate / colour / butt / mat);
- an arrangement holding its rhythm;
- a book template with its own cover.

They render through the normal editor, preflight and PDF export.

**What the app's slot model keeps:**
- frames in the photo's own shape;
- feet and tops shared across the gutter;
- bleeds and gutter-butted frames;
- colour and dark pages;
- titles turned on their side;
- Heritage's white mats.

**What it can't do yet:** resize frames from the photos (matched heights, balanced rows). Instead, the planner chooses the layout in each edition whose frames suit the photos best.

**New planner option:** `rare` designs in an arrangement (pauses, openers, and Grand Tour's colour pages) are used only when the rhythm calls for them. Without it, a book with few photos per page repeated the one-photo pause four or five times.

**Opening on a title spread:** page 1 is always a right-hand page, facing the inside of the front cover, which printers don't print. So each edition opens on a **half-title** (the book's name alone, small) and puts the lab's two-page title design across **pages 2–3**, the first spread a reader actually sees. Any arrangement can opt in with `opening: { halfTitle, titleSpread }`. A book whose pages 2–3 are locked opens on page 1 as before. The editor's inside-cover pages carry a note explaining why they're unprinted.

**How the editions were checked:** the editions were drafted and exported to PDF with the lab's photos (`scripts/render-editions.ts`), rasterised and reviewed spread by spread.

**Still to improve:**
- Some designs repeat in sparse books, for example Editorial's hero.
- In the app, the editions are less finely tuned than in the lab. Moving the lab's photo-aware resolvers into the generator would close that gap.

## 2d. Choosing a look: the setup questionnaire

The old setup asked four overlapping questions (Style, Template, Theme, Words) across about 35 templates, 40 themes and a 27-item cover dropdown. Arrangement came first, before the design that decides it. It's now a questionnaire, prototyped in the lab first (`design-lab/setup.html`), then built into `src/web/components/Setup.tsx`:

1. Photos
2. **What is this book?** Only orders the suggestions.
3. **How should it feel?** The six editions, with mood words; the library and "Build your own" are one click away.
4. **Choose a colour.** The edition's own palette plus three made for it (`editionPalettes`); every theme on request.
5. **How much writing?** Captions and text pages sit under "More options".
6. **Choose a cover.** Three covers per edition (`editionCovers`), previewed with the title; any cover on request.
7. **How long?** Short, comfortable (suggested) or everything, or an exact count.
8. **Review:** every answer with a Change link, then Create my book.

**Fixed along the way:** a theme change now recolours page and cover backgrounds drawn in the old theme's colours. Before, a colour cover kept its old colour.

## How to design a new theme or template

Every new look is designed in the lab first, then ported. The step-by-step rules are in `CLAUDE.md` at the repo root:
1. Design it in the lab.
2. Critique it in writing.
3. Hold to the principles.
4. Port it following `src/core/editions.ts`.
5. Review it as a real exported book.

## 3. Architecture the lab proves out

| Concern | Lab file | Becomes |
| --- | --- | --- |
| Design identity: tokens for paper, ink, type roles (pt), margins, gap, columns, folio and caption style | `design-lab/data/identities.js` | `src/core/identities.ts`: versioned data, validated |
| Layout archetype + variants: resolvers that read identity tokens and photo aspects, and emit plain geometry | `design-lab/layouts.js` | `src/core/layouts/`: one file per archetype, unit-tested for overlap, margins and fold |
| Composition: which photo goes in which slot, plus stored crops `{zoom, cx, cy}` | `COMPOSITION` in `layouts.js` | the existing `Spread`/element model, plus `layoutId`, `variantId` and slot ids |
| Renderer: one function turns resolved data into a page at true proportions (mm → `calc(var(--mm)*n)`) | `design-lab/render.js` | already exists as Canvas + `imagePlacement()` + `pdf.ts`. Resolved geometry feeds both. |

**Decision: layouts are small resolver functions, not static coordinate tables.** A static table can't keep a frame in the photo's shape, or a detail standing on the hero's foot, once the photo changes. The resolver's *output* is plain, serialisable data, and that output is what the project stores. Re-resolving happens only when the user changes the layout, variant, identity or photos, and user edits are kept as overrides on top. This keeps the editor's document the source of truth, as it is today.

## 4. Plan

**Before building anything else, your review.** Pick a direction, or a mix, and flag the spreads that don't convince you. The exit condition of Phase 1 is that you can name a preferred direction.

Then, smallest useful steps:

1. **Print a proof.** Export 4–6 lab spreads to PDF at 100% (resolved geometry maps directly onto the existing element model, so the current PDF exporter can draw it with a small adapter) and judge them on paper. Type sizes and whitespace can't be judged on screen.
2. **Fix the known weak spots** listed above, then widen the stress test to a second trip (more portraits, people) and a 30–40 spread sequence.
3. **Port the model into `src/core`:** identities, archetypes (start with the ~9 here), and slot-based composition with an overflow tray. Validate with tests: frames inside the live area or deliberately bled, no overlaps, fold check.
4. **Wire it into the editor:** a layout-alternatives panel showing 3–4 variants with the spread's own photos (the lab's Compare view is that panel's prototype); switching keeps photos and sends extras to the overflow tray; undoable.
5. **Retire legacy templates** once the new library covers a whole book. Migrate saved projects by keeping their absolute geometry as "custom" spreads.
6. Later: Graphic Contemporary and Collected Journal identities, and print profiles per printer.

## 5. Unknowns and risks

- **Taste can't be unit-tested.** Keep the lab as a living reference: every new layout gets rendered in it with the shared photo set before it ships.
- **Page size.** Everything is tuned for 240 × 300 mm. Square and landscape books need re-tuned margins per identity. Resolvers make this possible, but each size needs a visual pass.
- **Photo quality dominates.** A weak photo (the night gate) drags down a good layout. Recommendations should weigh sharpness and exposure, which the importer already measures.
- **Text overflow.** Titles and captions are short here. Long place names and multi-line captions need fitting rules per role.
- **Fonts.** Three new open-licence families were added (`@fontsource/shippori-mincho`, `ibm-plex-sans`, `spectral`). Shippori's CJK glyph set is large; PDF embedding must subset it, and the existing exporter needs `.woff` builds (see `ARCHITECTURE.md`).
- **The existing generator.** It will need rewriting to pick archetypes and variants instead of geometry. That is a later phase, and the spec deprioritises it.
