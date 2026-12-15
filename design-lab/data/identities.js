// Design identities: the visual system (paper, ink, type roles, margins, spacing, furniture).
// An identity says nothing about where photos go; layouts read these tokens to resolve geometry.
// All lengths are millimetres; type sizes are points (1 pt = 0.3528 mm), as they would be in print.

export const PAGE = { width: 240, height: 300, bleed: 3 }; // one page; a spread is 480 × 300

export const IDENTITIES = {
  editorial: {
    id: 'editorial',
    name: 'Editorial Travel',
    character: 'A contemporary travel publication: warm, confident, image-led, with a magazine’s pace.',
    colors: {
      paper: '#F6F3ED', // warm ivory
      ink: '#252525',
      muted: '#857C72',
      accent: '#7B5549', // muted terracotta, for small utility marks only
      rule: '#CFC8BD',
      onImage: '#FFFFFF',
    },
    type: {
      display:   { family: '"Cormorant Garamond", Georgia, serif', weight: 300, size: 66, leading: 0.92, tracking: -0.01 },
      editorial: { family: '"Cormorant Garamond", Georgia, serif', weight: 400, style: 'italic', size: 15, leading: 1.22, tracking: 0 },
      body:      { family: '"Cormorant Garamond", Georgia, serif', weight: 500, size: 10.5, leading: 1.42, tracking: 0 },
      utility:   { family: 'Inter, "Helvetica Neue", sans-serif', weight: 500, size: 5.6, leading: 1.4, tracking: 0.16, caps: true },
      caption:   { family: 'Inter, "Helvetica Neue", sans-serif', weight: 400, size: 6.4, leading: 1.5, tracking: 0.01 },
    },
    // Margins per page: inner = at the gutter. Bottom carries the folio line.
    margins: { top: 20, bottom: 26, outer: 20, inner: 18 },
    gap: 4,            // between photos that are read as a group
    columns: 6,        // per page; a design aid, not a cage
    folio: { show: true, style: 'running' }, // "12 · The Wall" at the foot
    captions: 'numbered', // small numerals key captions to photos
    // How shared layouts behave in this identity: bleed big photos, butt them at the gutter, or mat them.
    behaviour: { bleed: true },
  },

  quiet: {
    id: 'quiet',
    name: 'Japanese Quiet',
    character: 'Spacious and precise. Few photos, placed deliberately; the paper is part of the picture.',
    colors: {
      paper: '#F8F7F3',
      stone: '#EBE9E4', // occasional tinted page
      ink: '#2A2A28',
      muted: '#97948C',
      accent: '#2A2A28', // no colour accent: restraint is the identity
      rule: '#D8D5CE',
      onImage: '#FFFFFF',
    },
    type: {
      display:   { family: '"Shippori Mincho", "Noto Serif JP", serif', weight: 400, size: 15, leading: 1.5, tracking: 0.14 },
      editorial: { family: '"Shippori Mincho", "Noto Serif JP", serif', weight: 400, size: 8.6, leading: 1.9, tracking: 0.04 },
      body:      { family: '"Shippori Mincho", "Noto Serif JP", serif', weight: 400, size: 8.2, leading: 2.0, tracking: 0.03 },
      utility:   { family: '"IBM Plex Sans", "Helvetica Neue", sans-serif', weight: 400, size: 5.2, leading: 1.5, tracking: 0.14, caps: true },
      caption:   { family: '"IBM Plex Sans", "Helvetica Neue", sans-serif', weight: 300, size: 5.8, leading: 1.7, tracking: 0.04 },
    },
    margins: { top: 30, bottom: 36, outer: 28, inner: 24 },
    gap: 6,
    columns: 8, // finer grid: small images need precise placement
    folio: { show: true, style: 'number' },
    captions: 'plain',
    behaviour: { stepped: true, vertical: true }, // vertical place labels: a real Japanese typographic convention
  },

  monograph: {
    id: 'monograph',
    name: 'Fine Art Monograph',
    character: 'A museum-quality photography book. One idea per spread; the image is the event.',
    colors: {
      paper: '#FFFFFF',
      charcoal: '#222121',
      ink: '#232323',
      muted: '#7A7875',
      accent: '#232323',
      rule: '#DADADA',
      onImage: '#FFFFFF',
      onDark: '#D9D6D0',
    },
    type: {
      display:   { family: 'Spectral, Georgia, serif', weight: 300, size: 13, leading: 1.4, tracking: 0.22, caps: true },
      editorial: { family: 'Spectral, Georgia, serif', weight: 300, style: 'italic', size: 9, leading: 1.5, tracking: 0 },
      body:      { family: 'Spectral, Georgia, serif', weight: 300, size: 8.6, leading: 1.6, tracking: 0 },
      utility:   { family: 'Spectral, Georgia, serif', weight: 400, size: 6.2, leading: 1.5, tracking: 0.16, caps: true },
      caption:   { family: 'Spectral, Georgia, serif', weight: 300, style: 'italic', size: 7.2, leading: 1.45, tracking: 0 },
    },
    // Optical centre: more paper below a plate than above it.
    margins: { top: 32, bottom: 46, outer: 32, inner: 28 },
    gap: 8,
    columns: 6,
    folio: { show: false }, // plates carry no folios; text pages may
    captions: 'plate', // "Plate 12" style, or a list at the back
    behaviour: {},
  },

  // ---------- Luxury coffee-table identities (after Phase 1 review) ----------

  grandtour: {
    id: 'grandtour',
    name: 'Grand Tour',
    character: 'The luxury travel coffee-table book: photographs edge to edge, a Didone title the size of a hand, one lacquer colour for the whole book, captions gathered at the back.',
    colors: {
      paper: '#FBF8F3',
      ink: '#1E1C1A',
      muted: '#8A8178',
      accent: '#8C2F25',   // one book colour, taken from the photographs (palace lacquer)
      accentPage: '#8C2F25',
      onAccent: '#F3E6DA',
      rule: '#D6CEC2',
      onImage: '#FFFFFF',
    },
    type: {
      display:   { family: '"Bodoni Moda", "Didot", serif', weight: 400, size: 120, leading: 0.88, tracking: -0.02 },
      editorial: { family: '"Bodoni Moda", "Didot", serif', weight: 400, style: 'italic', size: 19, leading: 1.2, tracking: 0 },
      body:      { family: '"Bodoni Moda", "Didot", serif', weight: 400, size: 10, leading: 1.5, tracking: 0 },
      utility:   { family: 'Montserrat, "Helvetica Neue", sans-serif', weight: 500, size: 5.4, leading: 1.5, tracking: 0.26, caps: true },
      caption:   { family: 'Montserrat, "Helvetica Neue", sans-serif', weight: 400, size: 5.8, leading: 1.6, tracking: 0.02 },
    },
    margins: { top: 16, bottom: 22, outer: 16, inner: 16 },
    gap: 3,
    columns: 6,
    folio: { show: true, style: 'number' },
    captions: 'end', // image pages stay clean; captions are listed at the back
    behaviour: { bleed: true, colour: true },
  },

  atelier: {
    id: 'atelier',
    name: 'Atelier',
    character: 'A fashion-house monograph: stark white, hard edges, photographs butted against the gutter and the head of the page, wide-tracked capitals and large numerals.',
    colors: {
      paper: '#FFFFFF',
      ink: '#111111',
      muted: '#8E8E8E',
      accent: '#111111',
      rule: '#111111',
      onImage: '#FFFFFF',
    },
    type: {
      display:   { family: 'Montserrat, "Helvetica Neue", sans-serif', weight: 200, size: 46, leading: 1.0, tracking: 0.3, caps: true },
      editorial: { family: 'Montserrat, "Helvetica Neue", sans-serif', weight: 300, size: 8, leading: 1.6, tracking: 0.22, caps: true },
      body:      { family: 'Montserrat, "Helvetica Neue", sans-serif', weight: 300, size: 7.6, leading: 1.7, tracking: 0.02 },
      utility:   { family: 'Montserrat, "Helvetica Neue", sans-serif', weight: 500, size: 5.2, leading: 1.5, tracking: 0.32, caps: true },
      caption:   { family: 'Montserrat, "Helvetica Neue", sans-serif', weight: 300, size: 5.8, leading: 1.6, tracking: 0.06 },
      numeral:   { family: 'Montserrat, "Helvetica Neue", sans-serif', weight: 200, size: 40, leading: 1, tracking: 0.02 },
    },
    margins: { top: 18, bottom: 24, outer: 18, inner: 14 },
    gap: 0, // photos that belong together touch
    columns: 6,
    folio: { show: true, style: 'number' },
    captions: 'plain',
    behaviour: { butt: true },
  },

  heritage: {
    id: 'heritage',
    name: 'Heritage Edition',
    character: 'A collector’s edition on tinted stock: photographs tipped in as matted plates, centred classical type, roman numerals, no ornament but the mat itself.',
    colors: {
      paper: '#E9E5DA',  // linen-stone stock
      mat: '#FBFAF6',
      ink: '#2B2924',
      muted: '#7E776B',
      accent: '#4B5549',  // muted olive
      rule: '#B9B2A2',
      onImage: '#FFFFFF',
      charcoal: '#2E2D29',
      onDark: '#DAD4C6',
    },
    type: {
      display:   { family: '"EB Garamond", Garamond, serif', weight: 400, size: 15, leading: 1.4, tracking: 0.2, caps: true },
      editorial: { family: '"EB Garamond", Garamond, serif', weight: 400, style: 'italic', size: 11, leading: 1.4, tracking: 0 },
      body:      { family: '"EB Garamond", Garamond, serif', weight: 400, size: 9.5, leading: 1.55, tracking: 0 },
      utility:   { family: '"EB Garamond", Garamond, serif', weight: 500, size: 6.6, leading: 1.5, tracking: 0.16, caps: true },
      caption:   { family: '"EB Garamond", Garamond, serif', weight: 400, style: 'italic', size: 7.8, leading: 1.4, tracking: 0 },
    },
    margins: { top: 30, bottom: 42, outer: 30, inner: 26 },
    gap: 12,
    columns: 6,
    folio: { show: true, style: 'number' },
    captions: 'plate',
    behaviour: { mat: 4.5 }, // mm of white mat around every fitted photo, with a hairline
  },
};
