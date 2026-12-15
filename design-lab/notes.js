// Design intent and critique per spread, keyed "identity:archetype". Written after reviewing renders.

const n = (...paras) => paras.map((p) => `<p>${p}</p>`).join('');

export const NOTES = {
  // ---------------- Editorial Travel ----------------
  'editorial:title': n('<b>Works.</b> A bled photograph against a confident serif title: the book’s voice in one spread. The title sits low so the page has weight at the bottom, and the dates line hangs at the top margin to frame the empty paper between.',
    '<b>Watch:</b> a landscape cover photo falls back to a framed image on the left page; it is fine but loses the drama. The library needs a second title layout for landscape-led books.'),
  'editorial:opener': n('<b>Strongest spread in the set.</b> The arch photo already frames its own subject, so full bleed costs nothing and the dark stone carries to the page edge. Title low, standfirst under it, chapter label at the top margin: a classic magazine opener.',
    '<b>Revised:</b> standfirst now uses balanced line breaks, so it no longer ends on an orphan.'),
  'editorial:panorama': n('<b>Revised.</b> The first render put the wall itself 5 mm from the fold, exactly where the binding swallows it. The crop is now stored with the spread (zoom 1.3, moved left) so the wall stands on the right page, and the dull foreground is gone. The paper foot gives the caption and folio a home without a text page.',
    '<b>Lesson for the product:</b> any image crossing the gutter needs a fold check and a one-gesture way to slide it. The Design Lab flags this automatically; the editor should too.'),
  'editorial:trio': n('<b>Works.</b> Clear order: the climb bleeds (large), the view sits on the grid (medium), the cat is the detail (small). Numbered captions keep the words out of the pictures.',
    '<b>Weakest point:</b> the space right of the cat. It is purposeful (it holds the captions and keeps the cat small) but it would collapse into a gap if captions were turned off. The editor should let captions move into that block or the cat grow into it.'),
  'editorial:hero': n('<b>Rebuilt.</b> The first version scattered the two details on a diagonal; it looked arbitrary. Now the hero’s foot is one horizon across the spread and both details stand on it at one shared height, whatever their shapes (a portrait and a square here). The heading and captions sit under that line on both pages.',
    'This “one shared line across the gutter” turned out to be the single most useful device in the set; it appears in every identity.'),
  'editorial:diptych': n('<b>Works.</b> Two towers, day and night, hung from the same line and pushed to the inner margins so they read as one object. Optically centred (slightly above the middle).',
    '<b>Watch:</b> the night photo is dark and noisy and loses at this size. A real layout recommender should prefer the pair with matched exposure, or let a weaker photo go smaller.'),
  'editorial:quiet': n('<b>Revised.</b> The first version was identical to the monograph’s, so Editorial lost its voice. Now it is an interlude: a section word (“Evening”) hangs from the same top line as the small photograph across the gutter. It is a breath, but still a magazine breath.'),
  'editorial:index': n('<b>Rebuilt.</b> Fixed cells left ragged holes around portraits and half-empty pages. Justified rows keep every photo uncropped, give each row one height, and align both edges: it now reads like a printed contact sheet. Useful as a whole-trip index or a “day in 20 frames”.'),
  'editorial:closing': n('<b>Adequate, not yet memorable.</b> A last framed photo, then paper; the dates on the right page share the caption’s line. A deliberate ending, but quiet for this identity. A stronger option to test: the final photo bled on the left page with the right page left completely bare.'),

  // ---------------- Japanese Quiet (revised after review: "too empty") ----------------
  'quiet:title': n('<b>Revised.</b> The photo is now large, on a stone page; the title runs vertically down the right page. Vertical setting is a real convention of Japanese books, and it gives the white space something to answer to, which the first version lacked.'),
  'quiet:opener': n('<b>Revised.</b> The photo fills most of the right page; title and date run down beside the gutter. Still the quietest opener of the six, but no longer an empty page.'),
  'quiet:panorama': n('<b>Revised.</b> The band now spans the full live width (it was set in from the left) with a vertical place label at the right.'),
  'quiet:trio': n('<b>Revised.</b> All three frames grew by about 40%; they still hang from one line.'),
  'quiet:sequence': n('<b>Works.</b> Three per page in balanced rows, small times beneath, set slightly high. Calm and orderly rather than sparse.'),
  'quiet:hero': n('<b>Revised.</b> It now keeps both details instead of sending one to the overflow tray. Hero and details stand on one line across the gutter; the place label runs up beside them.'),
  'quiet:grid4': n('<b>Rebuilt (round 3).</b> Two pairs, each a row at a shared height: one hangs from the top margin against the gutter, the other stands on the foot against the gutter. The same step as the Quiet diptych, now for four photos.'),
  'quiet:diptych': n('<b>Best Quiet spread</b>, now larger. Mirror positions about the gutter, one hung from the top margin, one standing on the foot.'),
  'quiet:mosaic': n('<b>Works.</b> Feature left, four in balanced rows right.'),
  'quiet:fullpair': n('<b>New for Quiet.</b> Unequal sizes on one foot: a large photo and a smaller one sharing the bottom margin. Full, but still asymmetric.'),
  'quiet:quiet': n('<b>Revised.</b> Larger frame with a vertical label beside it. This is the one spread that should stay nearly empty; now it is a contrast, not the norm.'),
  'quiet:story': n('<b>Works.</b> Vertical place name, a lead photo, a balanced group on the right page.'),
  'quiet:index': n('<b>Works.</b> Balanced rows: no photo is left alone on a row any more.'),
  'quiet:closing': n('<b>Works.</b> A large last photo, then a tinted page: the book ends by stopping.'),

  // ---------------- Fine Art Monograph ----------------
  'monograph:title': n('<b>Works.</b> A classic frontispiece facing a letterspaced title page. Utterly conventional, which is the point.'),
  'monograph:opener': n('<b>Works.</b> The charcoal page continues the arch photo’s dark stone, so the spread reads as one dark field with a window in it. White title, small caps, nothing else.'),
  'monograph:panorama': n('<b>Revised.</b> Same fold correction as Editorial. Full bleed with no words: the monograph’s one moment of excess. Phone photos at 4:3 lose roughly a third to a spread bleed, so this layout should be offered only when the photo has room to lose.'),
  'monograph:trio': n('<b>Works.</b> A matched pair facing a single plate; all three stand on one baseline. The pair shares a height regardless of shape, which is what makes mixed orientations look intended.'),
  'monograph:hero': n('<b>Revised.</b> It first used the same pair-facing-plate structure as the trio, so two spreads in a row looked the same. The details now stack in a column exactly as tall as the hero, with captions set right-aligned beside them.',
    '<b>Watch:</b> the stacked details are small (~5 cm). Right for a monograph, but they should be the sharpest photos available.'),
  'monograph:diptych': n('<b>Works.</b> Matched plates, each centred on its page at the same height. The default monograph pair.'),
  'monograph:quiet': n('<b>Works.</b> One plate on the recto, its caption alone at the foot of the facing page: the convention of photography monographs, and the purest version of the quiet frame.'),
  'monograph:index': n('<b>Works</b> as a plate list at the back of the book.'),
  'monograph:closing': n('<b>Works.</b> The last plate falls on the left page, against the monograph’s own convention of plates on the right. That small inversion is what makes it feel like an ending.'),
  // ---------------- Dense spreads, earlier identities ----------------
  'editorial:sequence': n('<b>Works.</b> Six moments of the walk, three per page, numbered with times: a contact-sheet rhythm with magazine polish. Rows are balanced so shapes mix without gaps.'),
  'editorial:grid4': n('<b>Works.</b> Each page arranges its pair by shape: a landscape over a portrait stacks, two portraits sit side by side. Captions collect at the foot.'),
  'editorial:mosaic': n('<b>Works.</b> The fullest Editorial spread: a bled feature and four photos in balanced rows. Five photos without becoming a collage.'),
  'editorial:fullpair': n('<b>Works.</b> Two pages bled: the magazine’s big moment between dense spreads.'),
  'editorial:story': n('<b>Works.</b> Place name, date, lead photo, and a group on the right page sharing its foot.'),
  'monograph:sequence': n('<b>Works.</b> Plates in balanced rows; the captions run as one line at the foot, as in a catalogue.'),
  'monograph:grid4': n('<b>Works</b>, sparingly: four small plates on the recto and a numbered list facing them, the monograph’s way of holding many photos.'),
  'monograph:mosaic': n('<b>Rebuilt (round 3).</b> The feature is now a plate on the recto, and the four smaller photos form one block on the verso whose foot is the plate’s foot. The lower-left emptiness is gone; the whole spread stands on one line.'),
  'monograph:fullpair': n('<b>Works.</b> Two large plates, one per page.'),
  'monograph:story': n('<b>Works.</b> A small-caps place name over a lead plate; the group opposite.'),

  // ---------------- Grand Tour ----------------
  'grandtour:title': n('<b>Works.</b> A solid lacquer-red page with a Didone title as large as a hand, facing a bled photo. The red is taken from the photos (palace walls), so it belongs to this book; another trip would pick its own colour.'),
  'grandtour:opener': n('<b>Works.</b> Mirrors the title: photo left, colour page right. Each chapter opens on colour, and that is the book’s rhythm.'),
  'grandtour:panorama': n('<b>Works.</b> Full bleed, no words, no folio.'),
  'grandtour:sequence': n('<b>Rebuilt.</b> First a thin strip on empty paper. Now each page is filled edge to edge with a block of three, cropped slightly to fit exactly: the dense picture sections of a luxury travel book.'),
  'grandtour:trio': n('<b>Rebuilt (round 3).</b> The small detail floating on paper is gone. The right page is tiled edge to edge: the walk above, the cat below, both at a real size.'),
  'grandtour:hero': n('<b>Rebuilt (round 3).</b> First too much paper; then a band across the spread, which put the hall’s roof in the fold. A centred subject cannot cross the gutter, so the hero now stays on its page over a paper foot with a Didone heading, and the details are tiled edge to edge opposite.', '<b>Watch:</b> the crop check flags both details at 46% cropped. The focal points keep the carving and the tile boss whole, so the crops are acceptable; the real check should weigh focal points, not only area.'),
  'grandtour:grid4': n('<b>Works.</b> Four photos edge to edge, cells shaped by the photos rather than by a fixed grid.'),
  'grandtour:diptych': n('<b>Rebuilt (round 3).</b> It was two bleeds, the same as “two full pages”. Now the pair is mounted on the book colour: same size, same height, small capitals beneath. The lacquer red does what a mat does in Heritage. One of the strongest spreads in the lab.'),
  'grandtour:mosaic': n('<b>Rebuilt.</b> Bled feature left, four photos tiled edge to edge right. Five photos, zero paper.'),
  'grandtour:fullpair': n('<b>Works.</b> Now the only spread that bleeds both pages with single photos, since the diptych moved onto colour.'),
  'grandtour:quiet': n('<b>Works.</b> The one paper-heavy spread: a breather between bleeds.'),
  'grandtour:story': n('<b>Works.</b> The place name on the colour page, four photos tiled opposite: a chapter in one spread.'),
  'grandtour:index': n('<b>Distinctive.</b> Image pages carry no captions, so the index is where they live: every photo with its title, as luxury books list captions at the back.'),
  'grandtour:closing': n('<b>Works.</b> The last photo bled, the colour page closes the book with the dates.'),

  // ---------------- Atelier ----------------
  'atelier:title': n('<b>Works.</b> Photo to the gutter, the title in wide-tracked thin capitals at the head of the page. Stark on purpose.'),
  'atelier:opener': n('<b>Works.</b> Huge thin chapter numerals (01, 02) are this identity’s signature.'),
  'atelier:panorama': n('<b>Works.</b> A cinematic band bled left and right.'),
  'atelier:sequence': n('<b>Rebuilt.</b> First a thin strip; now a block of three per page, touching the head, the outer edge and the gutter, with the number range at the foot.'),
  'atelier:trio': n('<b>Works.</b> Two portraits butted together and against the gutter, the landscape from the gutter on the right: one hard-edged block hung from the head.'),
  'atelier:hero': n('<b>Works.</b> The hero runs to the gutter; the details continue it on the right, touching.'),
  'atelier:grid4': n('<b>Works.</b> One block of four, centred on the gutter and hung from the head.'),
  'atelier:diptych': n('<b>Works.</b> A pair meeting exactly at the gutter.'),
  'atelier:mosaic': n('<b>Works.</b> Everything butted; the spread reads as a single image made of five.'),
  'atelier:fullpair': n('<b>Revised.</b> It was identical to the diptych; now both pages bleed.'),
  'atelier:quiet': n('<b>Works.</b> A small frame hanging from the gutter, a large numeral in the far corner.'),
  'atelier:story': n('<b>Rebuilt.</b> The title alone on a white page, four photos filling the facing page edge to edge.'),
  'atelier:closing': n('<b>Works.</b> Last photo bled to the gutter, the dates opposite.'),

  // ---------------- Heritage ----------------
  'heritage:title': n('<b>Works.</b> A matted frontispiece on linen-stone stock. The mat and hairline are the only ornament, and they are what separate it from the Monograph.'),
  'heritage:opener': n('<b>Works.</b> Roman numeral, small-caps title, a matted plate opposite.'),
  'heritage:panorama': n('<b>Works.</b> A matted band: the panorama as a tipped-in print.'),
  'heritage:sequence': n('<b>Works.</b> Matted plates in balanced rows; mats need extra gap, which the layout adds automatically.'),
  'heritage:trio': n('<b>Works.</b> The Monograph’s pair facing a plate, matted.'),
  'heritage:hero': n('<b>Acceptable.</b> The detail column is small once mats take their share.'),
  'heritage:grid4': n('<b>Works.</b> Four matted plates on the recto, list opposite.'),
  'heritage:diptych': n('<b>Works.</b> Matched matted plates.'),
  'heritage:mosaic': n('<b>Rebuilt (round 3).</b> The same rows-and-plate structure as the Monograph, matted.'),
  'heritage:fullpair': n('<b>Works.</b> Two large matted plates: the most “collector’s edition” spread.'),
  'heritage:quiet': n('<b>Works.</b> One plate, caption on the facing page.'),
  'heritage:story': n('<b>Works.</b> Small-caps place name, matted lead plate, group opposite.'),
  'heritage:index': n('<b>Works.</b> Even the thumbnails are matted, like a print catalogue.'),
  'heritage:closing': n('<b>Works.</b> Last plate on the verso.'),
};

export const PRINCIPLES = `
<h1>Principles &amp; review</h1>
<p>This lab exists to answer one question before the editor is built: <b>can the system produce spreads that look like pages from a published book?</b> Everything here uses one set of 20 photographs from your November trip to Beijing (portrait, landscape and two square crops), in the same slots everywhere, so differences are differences of design.</p>

<h2>Round 2: after your review</h2>
<ul>
  <li><b>Quiet was too empty.</b> Frames grew by 30–50%, stone pages and vertical labels were added, and every spread now has one clear mass. It stays the most restrained identity, but whitespace now frames photos instead of replacing them.</li>
  <li><b>Real trips have more photos.</b> Five dense spreads were added: numbered sequence (6), four-frame grid (4), feature + four (5), two full pages, and location story (4). Each book is now 15 spreads with ~70 photo placements from 41 photos.</li>
  <li><b>Luxury coffee-table styles.</b> Three new identities, modelled on how luxury coffee-table books behave rather than on any publisher’s look: <b>Grand Tour</b> (bleeds, a Didone display face, one book colour, captions at the back), <b>Atelier</b> (fashion-house monograph: butted frames, wide-tracked capitals, giant numerals) and <b>Heritage Edition</b> (tinted stock, matted plates, roman numerals).</li>
  <li><b>New engine rule found along the way:</b> rows must be balanced (an optimal split, not first-fit), or the last photo ends up alone. And identities that fill pages need exact-fit blocks that crop each photo a little. Both are now shared by all layouts.</li>
</ul>

<h2>What the first review found</h2>
<ol>
  <li><b>One shared line beats any grid.</b> The spreads that work best all have one relationship that crosses the gutter: a hero’s foot that details stand on, a title baseline that meets a photo’s foot, three frames hung from one top line. The weak first drafts (scattered details, floating thumbnails) lacked exactly this. It should be the core primitive of the layout engine: <i>lines</i>, not just boxes.</li>
  <li><b>Frames should take the photo’s shape by default.</b> “Fit” frames keep the photo’s own proportions inside a box; “fill” is reserved for bleeds and bands, where cropping is a deliberate decision. This is what lets one layout take portraits, landscapes and squares (try <i>Compare → Other orientations</i>).</li>
  <li><b>Matched heights make mixed shapes look intended.</b> A portrait and a square side by side look careless at equal widths and deliberate at equal heights.</li>
  <li><b>The fold is a design problem, not just a print warning.</b> The first panorama put the Great Wall itself in the binding. Every image that crosses the gutter needs an automatic check and an easy way to slide or zoom it. Crops are stored per spread as composition data, never baked into a layout.</li>
  <li><b>Identity is more than fonts and colour.</b> The same archetype has a different <i>shape</i> in each identity: Editorial bleeds and numbers its captions, Quiet steps and shrinks, Monograph centres and aligns plates. When a variant was the same in two identities, one of them lost its voice (the first Editorial quiet spread).</li>
  <li><b>Sequence matters as much as spreads.</b> Each book alternates full, framed and quiet spreads. Seen as a strip (top of the Books view), each identity has a recognisable rhythm.</li>
  <li><b>Equal frames are the failure mode.</b> The “three equal frames” exploration is kept as the baseline to beat: it crops the landscape, gives no hierarchy, and reads as an album page.</li>
</ol>

<h2>Still weak, honestly</h2>
<ul>
  <li>Editorial’s closing spread is correct but not memorable.</li>
  <li>The index can leave one photo alone on a row; it needs row balancing.</li>
  <li>The night photo in the diptych is the weakest image in the set and shows how much a layout depends on photo choice: recommendations should weigh exposure and sharpness, not just orientation.</li>
  <li>Type is set at true print sizes (captions 6–7 pt). On screen they look tiny; that is correct, but final judgement needs a printed proof at 100%.</li>
  <li>No identity has been tested on a book of 40+ spreads yet: repetition across a long sequence is untested.</li>
  <li><b>Adaptability, from the Compare view:</b> most layouts survive other orientations, but two degrade. Editorial’s trio loses its hierarchy when the lead photo is a landscape (it can’t bleed a portrait page, so “large” and “medium” end up the same size): it needs a landscape-lead variant. Quiet’s hero-and-one is awkward with a portrait hero. Each layout should declare which orientations it accepts per slot, so the editor only offers it where it works.</li>
</ul>

<h2>Spec</h2>
<p>Shared layouts read each identity’s <i>behaviour</i> (bleed, butt at the gutter, mat, step), so 6 identities × 14 archetypes didn’t need 84 hand-made layouts. Page 240 × 300 mm (spread 480 × 300), 3 mm bleed, binding zone ±10 mm (red in <i>Guides</i>). Margins, gaps and type sizes are tokens per identity; layouts read them, so one layout resolves differently per identity. Fonts are open-licence and embeddable: Cormorant Garamond + Inter (Editorial), Shippori Mincho + IBM Plex Sans (Quiet), Spectral (Monograph), Bodoni Moda + Montserrat (Grand Tour), Montserrat (Atelier), EB Garamond (Heritage).</p>
`;
