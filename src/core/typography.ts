import { EDITION_TYPE_PACKS } from './editions';
import type { BookDocument, BookStyle, Element, TextElement, TextRole, TextStyle, TextTone } from './model';
import { nearestWeight } from './fonts';
import { DEFAULT_ACCENT } from './accent';
import { MM_PER_PT } from './units';

// Type packs: coordinated text styles (title, subtitle, heading, body, caption, quote, label).
// Text boxes follow their role's style while `styleLinked` is true, so switching packs restyles a
// whole book in one step; editing a box's font or size by hand makes it custom.
//
// Sizes are in points for an 8 in (203.2 mm) page and scale with the page's short side.

export const REFERENCE_MM = 203.2;

export const TEXT_ROLES: { role: TextRole; label: string; sample: string }[] = [
  { role: 'title', label: 'Title', sample: 'Summer in Lisbon' },
  { role: 'subtitle', label: 'Subtitle', sample: 'June 2026' },
  { role: 'heading', label: 'Heading', sample: 'Day One' },
  { role: 'body', label: 'Body', sample: 'We walked the old town until the light turned gold.' },
  { role: 'caption', label: 'Caption', sample: 'Alfama, early morning' },
  { role: 'quote', label: 'Quote', sample: '“Best trip yet.”' },
  { role: 'label', label: 'Label', sample: 'Day 1 · Lisbon' },
];

export const roleLabel = (role: TextRole) => TEXT_ROLES.find((r) => r.role === role)?.label ?? role;

export interface TypePack {
  id: string;
  name: string;
  description: string;
  roles: Record<TextRole, TextStyle>;
}

const s = (family: string, weight: number, sizePt: number, extra: Partial<TextStyle> = {}): TextStyle => ({
  family, weight, sizePt, lineHeight: 1.25, letterSpacingEm: 0, uppercase: false, tone: 'text', ...extra,
});

export const TYPE_PACKS: TypePack[] = [
  {
    id: 'classic',
    name: 'Classic',
    description: 'Garamond throughout, small tracked capitals for labels. Timeless and bookish.',
    roles: {
      title: s('EB Garamond', 400, 34, { lineHeight: 1.1 }),
      subtitle: s('EB Garamond', 400, 10, { uppercase: true, letterSpacingEm: 0.18 }),
      heading: s('EB Garamond', 600, 22, { lineHeight: 1.1 }),
      body: s('EB Garamond', 400, 11, { lineHeight: 1.4 }),
      caption: s('EB Garamond', 400, 9, { tone: 'muted' }),
      quote: s('Cormorant Garamond', 400, 22, { lineHeight: 1.2 }),
      label: s('Montserrat', 600, 7, { uppercase: true, letterSpacingEm: 0.2, tone: 'muted' }),
    },
  },
  {
    id: 'modern',
    name: 'Modern minimal',
    description: 'Light Inter titles, tracked capitals, lots of air. Clean and quiet.',
    roles: {
      title: s('Inter', 300, 30, { lineHeight: 1.1, letterSpacingEm: -0.01 }),
      subtitle: s('Inter', 400, 8.5, { uppercase: true, letterSpacingEm: 0.22, tone: 'muted' }),
      heading: s('Inter', 600, 18, { lineHeight: 1.15 }),
      body: s('Inter', 400, 9.5, { lineHeight: 1.45 }),
      caption: s('Inter', 400, 7.5, { tone: 'muted' }),
      quote: s('Inter', 300, 18, { lineHeight: 1.25 }),
      label: s('Inter', 600, 6.5, { uppercase: true, letterSpacingEm: 0.18, tone: 'muted' }),
    },
  },
  {
    id: 'editorial',
    name: 'Editorial',
    description: 'High-contrast Bodoni with light sans labels. Fashion-magazine drama.',
    roles: {
      title: s('Bodoni Moda', 700, 36, { lineHeight: 1.05 }),
      subtitle: s('Montserrat', 300, 9, { uppercase: true, letterSpacingEm: 0.28 }),
      heading: s('Bodoni Moda', 400, 24, { lineHeight: 1.1 }),
      body: s('Source Serif 4', 400, 10, { lineHeight: 1.45 }),
      caption: s('Montserrat', 400, 7, { uppercase: true, letterSpacingEm: 0.12, tone: 'muted' }),
      quote: s('Bodoni Moda', 400, 24, { lineHeight: 1.15 }),
      label: s('Montserrat', 600, 7, { uppercase: true, letterSpacingEm: 0.28 }),
    },
  },
  {
    id: 'magazine',
    name: 'Bold magazine',
    description: 'Heavy display headlines with a friendly sans. Loud and graphic.',
    roles: {
      title: s('Abril Fatface', 400, 40, { lineHeight: 1.0 }),
      subtitle: s('Work Sans', 600, 9.5, { uppercase: true, letterSpacingEm: 0.12 }),
      heading: s('DM Serif Display', 400, 26, { lineHeight: 1.05 }),
      body: s('Work Sans', 400, 9.5, { lineHeight: 1.45 }),
      caption: s('Work Sans', 400, 7.5, { tone: 'muted' }),
      quote: s('DM Serif Display', 400, 24, { lineHeight: 1.15 }),
      label: s('Work Sans', 600, 7, { uppercase: true, letterSpacingEm: 0.14 }),
    },
  },
  {
    id: 'gallery',
    name: 'Gallery',
    description: 'Wide-tracked Raleway capitals with Lora text, like a museum wall label.',
    roles: {
      title: s('Raleway', 300, 26, { uppercase: true, letterSpacingEm: 0.3, lineHeight: 1.15 }),
      subtitle: s('Raleway', 400, 9, { uppercase: true, letterSpacingEm: 0.25, tone: 'muted' }),
      heading: s('Raleway', 700, 14, { uppercase: true, letterSpacingEm: 0.2 }),
      body: s('Lora', 400, 10, { lineHeight: 1.5 }),
      caption: s('Raleway', 400, 7.5, { tone: 'muted' }),
      quote: s('Lora', 400, 18, { lineHeight: 1.3 }),
      label: s('Raleway', 700, 6.5, { uppercase: true, letterSpacingEm: 0.3 }),
    },
  },
  {
    id: 'documentary',
    name: 'Documentary',
    description: 'Typewriter titles and captions over Baskerville text. Field notes and archives.',
    roles: {
      title: s('Courier Prime', 700, 26, { uppercase: true, letterSpacingEm: 0.04, lineHeight: 1.15 }),
      subtitle: s('Courier Prime', 400, 9.5),
      heading: s('Libre Baskerville', 700, 18, { lineHeight: 1.15 }),
      body: s('Libre Baskerville', 400, 9.5, { lineHeight: 1.5 }),
      caption: s('Courier Prime', 400, 7.5, { tone: 'muted' }),
      quote: s('Libre Baskerville', 400, 17, { lineHeight: 1.3 }),
      label: s('Courier Prime', 700, 7, { uppercase: true, letterSpacingEm: 0.12 }),
    },
  },
  {
    id: 'romantic',
    name: 'Romantic',
    description: 'Flowing script titles with refined Cormorant. Weddings and celebrations.',
    roles: {
      title: s('Dancing Script', 700, 40, { lineHeight: 1.1 }),
      subtitle: s('Cormorant Garamond', 400, 10, { uppercase: true, letterSpacingEm: 0.3 }),
      heading: s('Cormorant Garamond', 600, 24, { lineHeight: 1.1 }),
      body: s('Cormorant Garamond', 400, 12, { lineHeight: 1.4 }),
      caption: s('Cormorant Garamond', 400, 10, { tone: 'muted' }),
      quote: s('Dancing Script', 400, 24, { lineHeight: 1.2 }),
      label: s('Cormorant Garamond', 600, 8, { uppercase: true, letterSpacingEm: 0.3, tone: 'muted' }),
    },
  },
  {
    id: 'retro',
    name: 'Retro',
    description: 'Geometric Josefin capitals with characterful Fraunces. Seventies postcard.',
    roles: {
      title: s('Josefin Sans', 600, 30, { uppercase: true, letterSpacingEm: 0.1, lineHeight: 1.1 }),
      subtitle: s('Josefin Sans', 300, 10, { uppercase: true, letterSpacingEm: 0.3 }),
      heading: s('Fraunces', 700, 22, { lineHeight: 1.1 }),
      body: s('Lora', 400, 10, { lineHeight: 1.45 }),
      caption: s('Josefin Sans', 400, 8, { tone: 'muted' }),
      quote: s('Fraunces', 400, 20, { lineHeight: 1.2 }),
      label: s('Josefin Sans', 600, 7, { uppercase: true, letterSpacingEm: 0.3 }),
    },
  },
  {
    id: 'journal',
    name: 'Journal',
    description: 'Handwritten notes with tall hand-drawn capitals. Travel diary.',
    roles: {
      title: s('Caveat', 700, 40, { lineHeight: 1.05 }),
      subtitle: s('Caveat', 400, 14),
      heading: s('Caveat', 700, 28, { lineHeight: 1.05 }),
      body: s('Caveat', 400, 14, { lineHeight: 1.3 }),
      caption: s('Caveat', 400, 12, { tone: 'muted' }),
      quote: s('Dancing Script', 400, 22, { lineHeight: 1.2 }),
      label: s('Amatic SC', 700, 12, { uppercase: true, letterSpacingEm: 0.08 }),
    },
  },
  {
    id: 'scrapbook',
    name: 'Scrapbook',
    description: 'Marker headlines and scribbled captions. Playful and loud.',
    roles: {
      title: s('Permanent Marker', 400, 34, { lineHeight: 1.1 }),
      subtitle: s('Caveat', 400, 15),
      heading: s('Permanent Marker', 400, 22, { lineHeight: 1.1 }),
      body: s('Caveat', 400, 14, { lineHeight: 1.3 }),
      caption: s('Caveat', 400, 12),
      quote: s('Caveat', 700, 22, { lineHeight: 1.2 }),
      label: s('Amatic SC', 700, 13, { uppercase: true, letterSpacingEm: 0.06 }),
    },
  },
  ...EDITION_TYPE_PACKS,
];

// Magazine packs: a display face with real presence, and small quiet labels to set it off.
TYPE_PACKS.push(
  {
    id: 'voyage', name: 'Travel feature', description: 'Soft display serif over crisp sans labels, like a travel magazine.',
    roles: {
      title: s('DM Serif Display', 400, 44, { lineHeight: 1.0, letterSpacingEm: -0.01 }),
      subtitle: s('Work Sans', 500, 8.5, { uppercase: true, letterSpacingEm: 0.16 }),
      heading: s('DM Serif Display', 400, 24, { lineHeight: 1.08 }),
      body: s('Source Serif 4', 400, 10, { lineHeight: 1.5 }),
      caption: s('Work Sans', 400, 7.5, { lineHeight: 1.45, tone: 'muted' }),
      quote: s('DM Serif Display', 400, 24, { lineHeight: 1.15 }),
      label: s('Work Sans', 600, 7, { uppercase: true, letterSpacingEm: 0.2 }),
    },
  },
  {
    id: 'couture', name: 'Couture', description: 'Towering Bodoni and wide-set capitals. A fashion title after dark.',
    roles: {
      title: s('Bodoni Moda', 500, 50, { lineHeight: 0.95, letterSpacingEm: -0.02 }),
      subtitle: s('Montserrat', 400, 8, { uppercase: true, letterSpacingEm: 0.35 }),
      heading: s('Bodoni Moda', 400, 28, { lineHeight: 1.0 }),
      body: s('Cormorant Garamond', 500, 11.5, { lineHeight: 1.4 }),
      caption: s('Montserrat', 400, 6.5, { uppercase: true, letterSpacingEm: 0.16, lineHeight: 1.6, tone: 'muted' }),
      quote: s('Bodoni Moda', 400, 26, { lineHeight: 1.1 }),
      label: s('Montserrat', 500, 7, { uppercase: true, letterSpacingEm: 0.35 }),
    },
  },
  {
    id: 'atelier', name: 'Atelier', description: 'Large, light Cormorant with Garamond text. Interiors and design.',
    roles: {
      title: s('Cormorant Garamond', 500, 52, { lineHeight: 0.92, letterSpacingEm: -0.02 }),
      subtitle: s('Montserrat', 500, 7.5, { uppercase: true, letterSpacingEm: 0.24 }),
      heading: s('Cormorant Garamond', 500, 28, { lineHeight: 1.0 }),
      body: s('EB Garamond', 400, 10.5, { lineHeight: 1.45 }),
      caption: s('EB Garamond', 400, 9.5, { lineHeight: 1.4, tone: 'muted' }),
      quote: s('Cormorant Garamond', 400, 30, { lineHeight: 1.08 }),
      label: s('Montserrat', 600, 7, { uppercase: true, letterSpacingEm: 0.24 }),
    },
  },
  {
    id: 'nursery', name: 'Keepsake', description: 'Light, rounded Fraunces with friendly sans labels.',
    roles: {
      title: s('Fraunces', 300, 44, { lineHeight: 1.0, letterSpacingEm: -0.02 }),
      subtitle: s('Work Sans', 500, 8, { uppercase: true, letterSpacingEm: 0.2 }),
      heading: s('Fraunces', 400, 24, { lineHeight: 1.08 }),
      body: s('Source Serif 4', 400, 10, { lineHeight: 1.55 }),
      caption: s('Work Sans', 400, 7.5, { lineHeight: 1.45, tone: 'muted' }),
      quote: s('Fraunces', 300, 24, { lineHeight: 1.2 }),
      label: s('Work Sans', 600, 7, { uppercase: true, letterSpacingEm: 0.2 }),
    },
  },
  {
    id: 'archive', name: 'Print archive', description: 'Heavy grotesque headlines, with captions written by hand.',
    roles: {
      title: s('Archivo Black', 400, 36, { lineHeight: 0.95, letterSpacingEm: -0.02 }),
      subtitle: s('Inter', 500, 8),
      heading: s('Archivo Black', 400, 20, { lineHeight: 1.0, letterSpacingEm: -0.01 }),
      body: s('Inter', 400, 8.5, { lineHeight: 1.5 }),
      caption: s('Caveat', 500, 12, { lineHeight: 1.1 }),
      quote: s('Archivo Black', 400, 20, { lineHeight: 1.1 }),
      label: s('Inter', 700, 6.5, { uppercase: true, letterSpacingEm: 0.12 }),
    },
  },
);

// Coffee-table packs: each belongs to one edition, and is meant to be seen across a room.
TYPE_PACKS.push(
  {
    id: 'swiss', name: 'Swiss', description: 'Tight, heavy Inter and nothing else. International style.',
    roles: {
      title: s('Inter', 800, 50, { lineHeight: 0.92, letterSpacingEm: -0.045 }), subtitle: s('Inter', 500, 8.5), heading: s('Inter', 700, 22, { lineHeight: 1, letterSpacingEm: -0.03 }),
      body: s('Inter', 400, 8.5, { lineHeight: 1.45 }), caption: s('Inter', 500, 7.5, { lineHeight: 1.4 }), quote: s('Inter', 700, 26, { lineHeight: 1.02, letterSpacingEm: -0.03 }), label: s('Inter', 700, 7.5),
    },
  },
  {
    id: 'tabloid', name: 'Tabloid', description: 'Anton in capitals, as loud as print gets.',
    roles: {
      title: s('Anton', 400, 60, { lineHeight: 1, uppercase: true }), subtitle: s('Archivo Black', 400, 8.5, { uppercase: true }), heading: s('Anton', 400, 28, { lineHeight: 1.02, uppercase: true }),
      body: s('Work Sans', 500, 9, { lineHeight: 1.4 }), caption: s('Work Sans', 600, 7.5, { lineHeight: 1.35 }), quote: s('Anton', 400, 32, { lineHeight: 1.05, uppercase: true }), label: s('Archivo Black', 400, 7.5, { uppercase: true, letterSpacingEm: 0.04 }),
    },
  },
  {
    id: 'riviera', name: 'Riviera', description: 'Fat sixties italics with slim tracked capitals.',
    roles: {
      title: s('Shrikhand', 400, 46, { lineHeight: 1.02 }), subtitle: s('Josefin Sans', 600, 9, { uppercase: true, letterSpacingEm: 0.24 }), heading: s('Shrikhand', 400, 22, { lineHeight: 1.08 }),
      body: s('Fraunces', 400, 9.5, { lineHeight: 1.5 }), caption: s('Fraunces', 400, 8, { lineHeight: 1.4 }), quote: s('Shrikhand', 400, 26, { lineHeight: 1.12 }), label: s('Josefin Sans', 600, 7.5, { uppercase: true, letterSpacingEm: 0.26 }),
    },
  },
  {
    id: 'cinema', name: 'Title card', description: 'Tall wide-set capitals, with captions like subtitles.',
    roles: {
      title: s('Bebas Neue', 400, 58, { lineHeight: 1, letterSpacingEm: 0.08 }), subtitle: s('Courier Prime', 400, 9, { letterSpacingEm: 0.06 }), heading: s('Bebas Neue', 400, 26, { lineHeight: 1.05, letterSpacingEm: 0.06 }),
      body: s('Courier Prime', 400, 9, { lineHeight: 1.45 }), caption: s('Inter', 500, 9.5, { lineHeight: 1.35 }), quote: s('Bebas Neue', 400, 30, { lineHeight: 1.08, letterSpacingEm: 0.05 }), label: s('Courier Prime', 400, 7.5, { uppercase: true, letterSpacingEm: 0.1 }),
    },
  },
  {
    id: 'tokyo', name: 'Washi', description: 'Fine, quiet Cormorant and small wide-spaced sans, with room around everything.',
    roles: {
      title: s('Cormorant Garamond', 400, 40, { lineHeight: 1.04, letterSpacingEm: 0.04 }), subtitle: s('Inter', 400, 7, { uppercase: true, letterSpacingEm: 0.32 }), heading: s('Cormorant Garamond', 400, 22, { lineHeight: 1.1, letterSpacingEm: 0.03 }),
      body: s('Source Serif 4', 300, 8.5, { lineHeight: 1.85 }), caption: s('Inter', 300, 6.5, { lineHeight: 1.6, letterSpacingEm: 0.1 }), quote: s('Cormorant Garamond', 400, 24, { lineHeight: 1.2 }), label: s('Inter', 500, 6, { uppercase: true, letterSpacingEm: 0.32 }),
    },
  },
  {
    id: 'xxl', name: 'XXL', description: 'Condensed Oswald at sizes that fill the page.',
    roles: {
      title: s('Oswald', 700, 64, { lineHeight: 0.98, uppercase: true, letterSpacingEm: -0.02 }), subtitle: s('Work Sans', 600, 9, { uppercase: true, letterSpacingEm: 0.1 }), heading: s('Oswald', 700, 26, { lineHeight: 1, uppercase: true }),
      body: s('Work Sans', 400, 9, { lineHeight: 1.45 }), caption: s('Work Sans', 500, 7.5, { lineHeight: 1.4 }), quote: s('Oswald', 600, 32, { lineHeight: 1.05, uppercase: true }), label: s('Work Sans', 700, 7, { uppercase: true, letterSpacingEm: 0.14 }),
    },
  },
  {
    id: 'modular', name: 'Modular', description: 'Geometric Josefin, all roundness and straight lines.',
    roles: {
      title: s('Josefin Sans', 700, 48, { lineHeight: 0.95, letterSpacingEm: -0.03 }), subtitle: s('Josefin Sans', 400, 10), heading: s('Josefin Sans', 700, 24, { lineHeight: 1, letterSpacingEm: -0.02 }),
      body: s('Work Sans', 400, 8.5, { lineHeight: 1.5 }), caption: s('Work Sans', 400, 7.5, { lineHeight: 1.4 }), quote: s('Josefin Sans', 600, 26, { lineHeight: 1.1 }), label: s('Josefin Sans', 700, 8),
    },
  },
  {
    id: 'catalogue', name: 'Catalogue', description: 'Light Source Serif with typewritten figure numbers.',
    roles: {
      title: s('Source Serif 4', 300, 46, { lineHeight: 1, letterSpacingEm: -0.025 }), subtitle: s('Courier Prime', 400, 8.5), heading: s('Source Serif 4', 300, 24, { lineHeight: 1.08, letterSpacingEm: -0.015 }),
      body: s('Source Serif 4', 400, 9, { lineHeight: 1.5 }), caption: s('Source Serif 4', 400, 7.5, { lineHeight: 1.45 }), quote: s('Source Serif 4', 300, 28, { lineHeight: 1.14, letterSpacingEm: -0.015 }), label: s('Courier Prime', 700, 7.5),
    },
  },
);

export function typePack(id: string | undefined): TypePack {
  return TYPE_PACKS.find((p) => p.id === id) ?? TYPE_PACKS[0];
}

export const pageScale = (doc: Pick<BookDocument, 'settings'>) => Math.min(doc.settings.trimWidthMm, doc.settings.trimHeightMm) / REFERENCE_MM;

/** A role's style, falling back to the Classic pack for roles a book doesn't define yet. */
export function roleStyle(style: BookStyle, role: TextRole): TextStyle {
  return style.textStyles?.[role] ?? typePack('classic').roles[role];
}

/** Role size on this page, in points (rounded to half points). */
export function roleSizePt(doc: Pick<BookDocument, 'settings' | 'style'>, role: TextRole): number {
  return Math.round(roleStyle(doc.style, role).sizePt * pageScale(doc) * 2) / 2;
}

/** Hex blend of two colours: t = 0 → a, 1 → b. */
export function mixColor(a: string, b: string, t: number): string {
  const p = (h: string) => {
    const x = h.replace('#', '');
    const full = x.length === 3 ? x.split('').map((c) => c + c).join('') : x.padEnd(6, '0');
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0);
  };
  const [ra, ga, ba] = p(a);
  const [rb, gb, bb] = p(b);
  const h = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${h(ra + (rb - ra) * t)}${h(ga + (gb - ga) * t)}${h(ba + (bb - ba) * t)}`;
}

/** White or near-black, whichever reads on this colour. */
export function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? '#1d1d1b' : '#ffffff';
}

/** A style's first, second or third accent colour (the first stands in for any it doesn't have). */
export const accentColor = (style: Pick<BookStyle, 'accentColor' | 'accents'>, n = 1): string => (n > 1 ? style.accents?.[n - 2] : undefined) ?? style.accentColor ?? DEFAULT_ACCENT;

export function toneColor(style: BookStyle, tone: TextTone): string {
  if (tone === 'white') return '#ffffff';
  const n = /^(on)?accent([23])?$/i.exec(tone);
  if (n) return n[1] ? readableOn(accentColor(style, Number(n[2] ?? 1))) : accentColor(style, Number(n[2] ?? 1));
  if (tone === 'paper') return style.background;
  return tone === 'muted' ? mixColor(style.textColor, style.background, 0.42) : style.textColor;
}

/** Fields a text box takes from its role style (size passed in, since layouts may scale it). */
export function styleFields(style: BookStyle, role: TextRole, sizePt: number, tone?: TextTone): Pick<TextElement, 'fontFamily' | 'fontWeight' | 'fontSizePt' | 'lineHeight' | 'letterSpacingEm' | 'uppercase' | 'color' | 'italic'> {
  const ts = roleStyle(style, role);
  return {
    fontFamily: ts.family,
    fontWeight: nearestWeight(ts.family, ts.weight),
    fontSizePt: sizePt,
    lineHeight: ts.lineHeight,
    letterSpacingEm: ts.letterSpacingEm,
    uppercase: ts.uppercase,
    color: toneColor(style, tone ?? ts.tone),
    italic: false,
  };
}

/** About how wide a letter is, as a share of the type size, in fonts far from the usual. */
const LETTER_WIDTH: Record<string, number> = {
  'Archivo Black': 0.66, 'Abril Fatface': 0.58, Bungee: 0.74, Monoton: 0.86, 'Permanent Marker': 0.64, Righteous: 0.6, Limelight: 0.6, Shrikhand: 0.6, Cinzel: 0.66, Montserrat: 0.6, Raleway: 0.58, 'Josefin Sans': 0.6, Inter: 0.58, Syne: 1,
  'Cormorant Garamond': 0.46, 'EB Garamond': 0.48, Caveat: 0.42, 'Dancing Script': 0.46, 'Amatic SC': 0.34, Anton: 0.46, 'Bebas Neue': 0.42, Oswald: 0.46, Pacifico: 0.5, Lobster: 0.48, 'Courier Prime': 0.61,
};

/** The largest size (up to `most` pt) at which some text fits its box, and how tall it comes out, from a rough measure of the type. */
export function fitText(st: Pick<TextStyle, 'family' | 'uppercase' | 'weight' | 'letterSpacingEm' | 'lineHeight'>, text: string, box: { w: number; h: number }, most: number): { pt: number; heightMm: number } {
  // Heavy weights of an ordinary font run wider.
  const em = (LETTER_WIDTH[st.family] ?? 0.54) * (st.uppercase ? 1.34 : 1) * (st.weight >= 700 && !LETTER_WIDTH[st.family] ? 1.1 : st.weight >= 700 ? 1.06 : 1) + Math.max(0, st.letterSpacingEm);
  for (let pt = most; pt > 6; pt -= 0.5) {
    const perLine = Math.floor(box.w / (pt * MM_PER_PT * em));
    let lines = 0;
    let ok = true;
    for (const para of text.split('\n')) {
      let used = 0;
      lines++;
      for (const word of para.split(/\s+/)) {
        if (word.length > perLine) ok = false;
        if (used && used + 1 + word.length > perLine) {
          lines++;
          used = word.length;
        } else used += (used ? 1 : 0) + word.length;
      }
    }
    const heightMm = lines * pt * MM_PER_PT * st.lineHeight;
    if (ok && heightMm <= box.h) return { pt: Math.round(pt * 2) / 2, heightMm };
  }
  return { pt: 6, heightMm: 6 * MM_PER_PT };
}

const allSurfaces = (doc: BookDocument) => [...doc.spreads, ...(doc.cover ? [doc.cover] : [])];

/**
 * Restyle every linked text box after the role styles change. A box's size keeps its ratio to its
 * role size (so a poster title scaled up to fill its band stays proportionally large).
 */
export function restyleText(doc: BookDocument, nextStyle: BookStyle, roles?: Set<TextRole>): BookDocument {
  const scale = pageScale(doc);
  const mapEl = (el: Element): Element => {
    if (el.type !== 'text' || el.styleLinked === false || (roles && !roles.has(el.role))) return el;
    const oldSize = roleStyle(doc.style, el.role).sizePt * scale;
    const newSize = roleStyle(nextStyle, el.role).sizePt * scale;
    const ratio = oldSize > 0 ? Math.min(4, Math.max(0.25, el.fontSizePt / oldSize)) : 1;
    return { ...el, ...styleFields(nextStyle, el.role, Math.round(newSize * ratio * 2) / 2, el.tone), ...(el.slot ? { italic: el.italic } : {}), styleLinked: true };
  };
  const mapSurface = <T extends { elements: Element[] }>(s: T): T => ({ ...s, elements: s.elements.map(mapEl) });
  return {
    ...doc,
    style: nextStyle,
    spreads: doc.spreads.map(mapSurface),
    ...(doc.cover ? { cover: mapSurface(doc.cover) } : {}),
  };
}

export function applyTypePack(doc: BookDocument, packId: string): BookDocument {
  const pack = typePack(packId);
  return restyleText(doc, { ...doc.style, typePackId: pack.id, textStyles: structuredClone(pack.roles) });
}

/** Edit one role's style; every text box following that role updates. */
export function setRoleStyle(doc: BookDocument, role: TextRole, patch: Partial<TextStyle>): BookDocument {
  const current = roleStyle(doc.style, role);
  const next: TextStyle = { ...current, ...patch };
  if (patch.family && patch.weight === undefined) next.weight = nearestWeight(patch.family, current.weight);
  return restyleText(doc, { ...doc.style, typePackId: 'custom', textStyles: { ...doc.style.textStyles, [role]: next } }, new Set([role]));
}

/** Re-apply colours after the book's text or paper colour changes (sizes untouched). */
export function recolorLinkedText(doc: BookDocument): BookDocument {
  const mapEl = (el: Element): Element =>
    el.type === 'text' && el.styleLinked !== false ? { ...el, color: toneColor(doc.style, el.tone ?? roleStyle(doc.style, el.role).tone) } : el;
  return {
    ...doc,
    spreads: doc.spreads.map((s) => ({ ...s, elements: s.elements.map(mapEl) })),
    ...(doc.cover ? { cover: { ...doc.cover, elements: doc.cover.elements.map(mapEl) } } : {}),
  };
}

/** The style a text box would have if it followed its role exactly (for "is this custom?"). */
export function matchesRoleStyle(doc: Pick<BookDocument, 'style'>, el: TextElement): boolean {
  const f = styleFields(doc.style, el.role, el.fontSizePt);
  return f.fontFamily === el.fontFamily && f.fontWeight === el.fontWeight && f.uppercase === !!el.uppercase && !el.italic && Math.abs(f.letterSpacingEm - (el.letterSpacingEm ?? 0)) < 1e-6;
}

export function textElementsOf(doc: BookDocument): TextElement[] {
  return allSurfaces(doc).flatMap((s) => s.elements.filter((e): e is TextElement => e.type === 'text'));
}
