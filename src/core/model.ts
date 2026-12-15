// Domain model for Photobook Studio.
// Conventions (see docs/ARCHITECTURE.md §3):
//  - All document geometry is in millimetres.
//  - Element coordinates are in *spread space*: origin at the top-left of the left page's trim box,
//    x ∈ [0, 2W], y ∈ [0, H]; bleed extends outside that range.
//  - Rotation is degrees clockwise about the element centre.
//  - Crop centre (cx, cy) is normalized to the auto-oriented source image.

export const SCHEMA_VERSION = 3 as const;

/**
 * Bumped whenever the client/server contract changes. The page compares it with the running
 * server's and warns when they differ (e.g. the page was rebuilt but the server wasn't restarted).
 */
export const API_VERSION = 13;

export type ID = string;

export interface BookSettings {
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
  /** Distance from trim edge that important content should stay inside. */
  safeMarginMm: number;
  /** Width, on each side of the spine, where content may disappear into the binding. */
  bindingZoneMm: number;
  pageNumbers: boolean;
  /** Effective DPI below which an image is flagged as a warning. */
  minDpiWarning: number;
  /** Effective DPI below which an image is flagged as an error. */
  minDpiError: number;
  /** Printer preset id (see printers.ts). Drives sizes, bleed, spine and cover rules. */
  printerId: PrinterId;
  bindingId: BindingId;
  /** 'all': bleed on every side of every interior page. 'outer': none at the spine. */
  bleedMode: BleedMode;
  /** Manual cover measurements (from the printer's own calculator). null = use the preset. */
  coverOverrides: CoverOverrides;
  /** A bound photobook, or a single printed sheet (poster / collage print). */
  product: Product;
}

export type Product = 'book' | 'poster';

export interface CollageSettings {
  style: 'mosaic' | 'grid' | 'hero' | 'scatter';
  photoCount: number;
  gapMm: number;
  /** 0 = photos run to the edge (into the bleed). */
  marginMm: number;
  titlePosition: 'none' | 'top' | 'bottom';
  seed: number;
  /** How photos are ordered on the sheet. Missing = 'time'. */
  order?: 'time' | 'similar' | 'color';
  /** Cut every collage photo to this library shape (circle, heart, arch…). Missing = rectangles. */
  frameShape?: string;
  /** Where the photos go, as fractions of the sheet (templates leave room for text). Missing = the whole sheet inside the margin. */
  area?: Rect;
  /** A freeform outline the photos fill (fractions of the sheet); `area` is then its bounding box. */
  areaShape?: { x: number; y: number }[];
  /** Which photos Arrange and Shuffle use: the strongest `photoCount`, every usable photo, or only
   * the photos already on the sheet. Missing = 'best'. */
  source?: CollageSource;
}

export type CollageSource = 'best' | 'all' | 'sheet';

export type PrinterId = 'lulu' | 'blurb' | 'custom';
export type BindingId = 'hardcover' | 'softcover';
export type BleedMode = 'all' | 'outer';

export interface CoverOverrides {
  spineMm: number | null;
  /** Bleed + board wrap around each outer edge of the cover. */
  wrapMm: number | null;
  /** Front/back board size, when it differs from the page trim size. */
  panelWidthMm: number | null;
  panelHeightMm: number | null;
}

export type CaptionMode = 'none' | 'date';

export interface BookStyle {
  presetId: string;
  marginOuterMm: number;
  marginInnerMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  gapMm: number;
  background: string;
  textColor: string;
  /** Type pack the role styles came from ('custom' once edited). */
  typePackId: string;
  /** One style per text role; text boxes with styleLinked follow these. */
  textStyles: Record<TextRole, TextStyle>;
  imageBorderMm: number;
  imageBorderColor: string;
  captionMode: CaptionMode;
  /** Colour of small details (icons, tape, colour blocks). Missing = the default red. */
  accentColor?: string;
  /** More accent colours, for designs that use several. */
  accents?: string[];
  /** Theme the colours and type came from (see core/themes). */
  themeId?: string;
  /** The book's own mix of pages, in place of a ready-made style (see core/mix). */
  mix?: LayoutMix;
}

/** A role's typography: what a pack defines for titles, captions, etc. */
export interface TextStyle {
  family: string;
  weight: number;
  /** Points on an 8 in page; scaled to the page's short side. */
  sizePt: number;
  lineHeight: number;
  letterSpacingEm: number;
  uppercase: boolean;
  /** 'muted' blends the text colour toward the paper colour. */
  tone: 'text' | 'muted';
}

export interface FontRef {
  family: string;
  weight: number;
}

export interface Chapter {
  id: ID;
  title: string;
}

export interface Crop {
  cx: number;
  cy: number;
  zoom: number;
}

export type FitMode = 'cover' | 'contain';

interface ElementBase {
  id: ID;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  locked: boolean;
  /** Collages: drawn behind the photos, and kept there through Arrange and Shuffle. */
  behind?: boolean;
  /** Elements sharing a group id are selected, moved and aligned together. */
  groupId?: string;
  /** Page decoration from a book template (see core/decor): a shape it added, or a photo it cut or
   * framed. Taken off again when the template, theme or layout changes. */
  decor?: boolean;
  /** Drawn by the page's layout (a colour panel or a line): goes when the layout changes. */
  layoutPart?: boolean;
}

export interface ImageElement extends ElementBase {
  type: 'image';
  /** null = empty frame waiting for a photo. */
  assetId: ID | null;
  crop: Crop;
  fit: FitMode;
  borderMm: number;
  borderColor: string;
  /** 0–1. Missing = 1 (used by sheet background images). */
  opacity?: number;
  /** Collages: stays exactly where it is (position, size, crop) and auto layouts flow around it. */
  pinned?: boolean;
  /** Collages: auto layouts may move this frame but keep its crop, fit and border, and keep the
   * photo on the sheet through shuffles. */
  keepCrop?: boolean;
  /** Collages: auto layouts keep this frame's tilt (and keep the photo on the sheet). */
  keepRotation?: boolean;
  /** Cut the photo to a shape or to the outline of some text. */
  mask?: PhotoMask;
  /** This photo's own colour adjustments, applied before the document's grade. */
  adjust?: ColorGrade;
  /** Mirrored left to right / top to bottom. `crop` is in the mirrored photo's coordinates, so
   * placing, panning and zooming work the same either way (see core/photoEdits). */
  flipX?: boolean;
  flipY?: boolean;
  /** Quarter turns clockwise (1–3) of the photo inside its frame. `crop` is in the turned photo's
   * coordinates. Drawn in this order: mirrored, turned, levelled. */
  turn?: number;
  /** Levelling: degrees clockwise the photo is turned inside its frame, zoomed so it still fills it. */
  tiltDeg?: number;
  /** Edges that fade away: 0–1, where 1 fades all the way from the middle. */
  softEdge?: number;
  /** A soft shadow behind the photo (follows a cut-out's outline). */
  photoShadow?: PhotoShadow;
  /** Its shading and shadow came with a cover design, so they stay with the design, not the photo. */
  designed?: boolean;
}

export interface PhotoShadow {
  color: string;
  /** 0–1. */
  opacity: number;
  dxMm: number;
  dyMm: number;
  blurMm: number;
}

/**
 * A photo cut to a shape (from the shape library, stretched to the frame) or to text (glyph
 * outlines measured once by the server and stored here, fitted into the frame without distortion).
 */
export type PhotoMask =
  | { kind: 'shape'; shape: string }
  /** Cut by hand: an outline to keep (missing = the whole frame) minus erased areas. Points are
   * fractions of the frame (0–1), so the cut follows the frame when it moves or resizes. */
  | { kind: 'cut'; keep?: { x: number; y: number }[]; erase: { x: number; y: number }[][] }
  | { kind: 'text'; text: string; fontFamily: string; fontWeight: number; italic?: boolean; uppercase?: boolean; letterSpacingEm?: number; d: string; aspect: number }
  | ({ kind: 'outline' } & PlaceOutline);

/** A country or territory outline, 100 units tall (`aspect` = width / height). */
export interface PlaceOutline {
  name: string;
  d: string;
  aspect: number;
}

/** A gradient of two or three colours. Angle as in CSS: 0 = bottom → top, 90 = left → right. */
export interface Gradient {
  from: string;
  to: string;
  angleDeg: number;
  /** A colour half way between. */
  via?: string;
  /** From the middle outwards, instead of along the angle. */
  radial?: boolean;
}

export type TextRole = 'title' | 'subtitle' | 'heading' | 'caption' | 'body' | 'quote' | 'label';

/** 'paper' and 'onAccent' read on dark photos and on the accent colour. */
export type TextTone = 'text' | 'muted' | 'accent' | 'accent2' | 'accent3' | 'paper' | 'onAccent' | 'onAccent2' | 'onAccent3' | 'white';

export interface TextElement extends ElementBase {
  type: 'text';
  text: string;
  role: TextRole;
  fontFamily: string;
  fontWeight: number;
  fontSizePt: number;
  lineHeight: number;
  /** Extra space between letters, in em (0.1 = 10% of the font size). */
  letterSpacingEm: number;
  uppercase: boolean;
  align: 'left' | 'center' | 'right';
  color: string;
  italic?: boolean;
  /** Fill behind the text (the whole box). Missing = none. */
  backgroundColor?: string;
  /** 0–1. Missing = 1. */
  backgroundOpacity?: number;
  /** Space between the box edge and the text, on every side. Missing = 0. */
  paddingMm?: number;
  /** Rounded corners for the background fill. */
  backgroundRadiusMm?: number;
  /** Fills the letters instead of `color`. */
  gradient?: Gradient;
  /** Outline around the letters. */
  strokeColor?: string;
  strokeWidthMm?: number;
  /** Hard drop shadow (prints exactly as shown). */
  shadow?: { color: string; dxMm: number; dyMm: number; opacity: number };
  /** Bend the text along an arc: −100 (a frown) … 100 (a smile). Single line only. */
  arch?: number;
  /** Letters stacked top to bottom, each upright (each line becomes a column). */
  vertical?: boolean;
  /** 3D block letters: copies stepping back `depthMm` in direction `angleDeg` (0 = right, 90 = down). */
  extrude?: { color: string; depthMm: number; angleDeg: number };
  /** A soft halo around the letters (neon). */
  glow?: { color: string; sizeMm: number };
  /** A second outline outside the first. */
  outline2?: { color: string; widthMm: number };
  /** Slant the letters (degrees; positive leans right, like italics). */
  skewDeg?: number;
  /** Which of its page layout's texts this is (headline, caption…): its words come back when the page is laid out again. */
  slot?: string;
  /** Words suggested by the layout. Shown while editing, but not printed until you type over them. */
  placeholder?: boolean;
  /** Colour by its part in the theme, in place of its style's (so it follows theme changes). */
  tone?: TextTone;
  /** Filled in automatically: the table of contents' chapter titles or their page numbers; this page's number; the book's title. */
  auto?: 'toc' | 'toc-pages' | 'folio' | 'running' | 'initials';
  /** 0–1, the whole box (text, background, outline, shadow). Missing = 1. */
  opacity?: number;
  /** Follows its role's style; false once its font or size is edited by hand. */
  styleLinked: boolean;
}

/** A filled rectangle: colour panels behind titles, blocks of colour on a page. */
export interface ShapeElement extends ElementBase {
  type: 'shape';
  fill: string;
  opacity: number;
  /** Sticker effects, as on text: a hard shadow, a glow, 3D depth, an outer (die-cut) outline. */
  shadow?: { color: string; dxMm: number; dyMm: number; opacity: number };
  glow?: { color: string; sizeMm: number };
  extrude?: { color: string; depthMm: number; angleDeg: number };
  outline2?: { color: string; widthMm: number };
  /** Id in the shape library (shapes, banners, icons, lines). Missing = a plain rectangle. */
  shape?: string;
  /** A place's outline (map sticker) instead of a library shape; fitted without distortion. */
  outline?: PlaceOutline;
  gradient?: Gradient;
  strokeColor?: string;
  strokeWidthMm?: number;
}

export type CalendarMark = 'circle' | 'ring' | 'square' | 'heart' | 'star' | 'dot' | 'underline' | 'highlight' | 'cross';

/** A calendar: the weeks of a trip, or a whole month, with the photo days marked. */
export interface CalendarElement extends ElementBase {
  type: 'calendar';
  /** 'range': only the weeks from `start` to `end`; 'month': the whole month of `start`. */
  mode: 'range' | 'month';
  /** 'YYYY-MM-DD'. */
  start: string;
  end: string;
  /** Marked days ('YYYY-MM-DD'), usually the days photos were taken. */
  highlights: string[];
  /** 0 = Sunday, 1 = Monday. */
  weekStart: 0 | 1;
  showTitle: boolean;
  showWeekdays: boolean;
  /** Replaces the automatic title ("14 – 23 March 2026"). */
  title?: string;
  fontFamily: string;
  fontWeight: number;
  color: string;
  /** Colour of the marks. */
  accent: string;
  markStyle: CalendarMark;
  /** 0–1. Missing = 1. */
  opacity?: number;
}

export type Element = ImageElement | TextElement | ShapeElement | CalendarElement;

export interface BackgroundImage {
  assetId: ID;
  /** 'cover' fills the surface (cropping the photo); 'contain' shows all of it. */
  fit: FitMode;
  /** 0–1. */
  opacity: number;
  /** Where the photo sits when filling (pan and zoom). */
  crop: Crop;
  /** 'contain' only: where the whole photo sits on the surface (mm, surface coordinates, the
   * photo's own shape). Missing = as large as fits, centred. */
  box?: Rect;
  /** Mirrored, as on a photo. */
  flipX?: boolean;
  flipY?: boolean;
  /** Turned and levelled, as on a photo. */
  turn?: number;
  tiltDeg?: number;
  /** Brightness, contrast… of the background alone, applied before the document's grade. */
  adjust?: ColorGrade;
}

export interface SpreadLayout {
  left?: string;
  right?: string;
  /** Set when one template covers the whole spread (e.g. a panorama). */
  spread?: string;
}

export interface Spread {
  id: ID;
  locked: boolean;
  chapterId?: ID;
  background?: string;
  /** A photo filling the whole surface (out to the bleed), behind every element. Auto layouts
   * never touch it. */
  backgroundImage?: BackgroundImage;
  /** A pattern over the background (colour and photo), under everything else. */
  pattern?: SurfacePattern;
  /** Colour grade for the photos on this page / spread / cover, after each photo's own adjustment
   * and before the whole document's grade. */
  grade?: ColorGrade;
  /** Which of `pattern` and `grade` a book template's page decoration set. */
  decor?: ('pattern' | 'grade')[];
  layout?: SpreadLayout;
  /** Guide lines on this spread alone (never printed). */
  guides?: Guide[];
  /** Where an auto layout came from. `generatedIds`: elements the generator made besides photos
   * (e.g. a collage title band) — replaced on re-layout, unlike text the user added. */
  provenance?: { generatedAt: string; seed: number; assetIds: ID[]; generatedIds?: ID[] };
  /** Painted in array order: later elements are on top. */
  elements: Element[];
}

export type Ordering = 'chronological';

export interface GenerationSettings {
  targetPages: number;
  stylePresetId: string;
  ordering: Ordering;
  includeCaptions: boolean;
  seed: number;
  /** Start every chapter on an opener page (book templates). */
  chapterOpeners?: boolean;
  /** Page designs after the title page and at the end of the book: the draft leaves them a page
   * each (`layout: addon:<id>`), which the template then fills. */
  frontPages?: string[];
  backPages?: string[];
  /** Pages there are no photos for: plain text dividers (missing), or left blank. */
  fillers?: 'text' | 'blank';
  /** What captions say: the photos' dates (missing), a placeholder to type over, or a paragraph to write. */
  captionText?: 'date' | 'write' | 'long';
  /** Fill the layouts' places for words with placeholders to type over. */
  headlines?: boolean;
}

/** What words a book has with its photos: none, dates, a line to write, or a paragraph to write. */
export type CaptionChoice = 'none' | 'date' | 'write' | 'long';

/** Kinds of page a mix is made of (see core/mix). */
export type MixPageId = 'full' | 'pano' | 'single' | 'pair' | 'trio' | 'grid' | 'mosaic' | 'tilted';
/** Off, some, lots. */
export type MixAmount = 0 | 1 | 2;

/** A book's own mix of pages. */
export interface LayoutMix {
  pages: Partial<Record<MixPageId, MixAmount>>;
  /** Space around and between photos. */
  spacing: 'airy' | 'balanced' | 'tight';
  /** White borders on photos. */
  border: boolean;
}

/** How a book template was applied: each part can be changed on its own afterwards. */
export interface BookTemplateOptions {
  /** Layout style (how many photos a page, and how they are arranged). */
  stylePresetId: string;
  /** Your own mix of pages, when the style is 'mix'. */
  mix?: LayoutMix;
  /** What you called it, when it is a template of your own. */
  name?: string;
  /** Colours, type and photo tint. */
  themeId: string;
  /** Apply the theme's colour grade to the photos. */
  tint: boolean;
  /** Cover layout. */
  cover: string;
  /** Page decorations (tape, arches, colour blocks…). */
  decor: string[];
  /** Text pages after the title page and at the end (page design ids). */
  frontPages: string[];
  backPages: string[];
  /** A title page for every chapter. */
  chapterPages: boolean;
  captions: CaptionChoice;
  /** Placeholders for headlines and captions in the page layouts (they don't print until typed over). */
  headlines?: boolean;
}

export interface GenerationRecord {
  settings: GenerationSettings;
  generatedAt: string;
}

export interface BookDocument {
  schemaVersion: typeof SCHEMA_VERSION;
  id: ID;
  title: string;
  subtitle: string;
  settings: BookSettings;
  style: BookStyle;
  chapters: Chapter[];
  spreads: Spread[];
  generation?: GenerationRecord;
  /** The cover spread (back · spine · front). Absent on books created before covers existed. */
  cover?: Cover;
  /** Last collage settings used (posters, and book pages laid out as collages). */
  collage?: CollageSettings;
  /** Colour grade applied to every photo (and the background image) when shown and printed. */
  grade?: ColorGrade;
  /** Poster or book template it was last started from (highlighted in the picker). */
  template?: string;
  /** Choices the book template was applied with. */
  templateOptions?: BookTemplateOptions;
  /** Elements the poster template added (its type, banners, icons), so it can be removed again. */
  templateElementIds?: ID[];
  /** Text looks saved from this document's own text boxes, to reuse on any page. */
  textLooks?: SavedTextLook[];
  /** Guide lines shown on every spread (or on the poster's sheet). */
  guides?: Guide[];
  /** Things set aside while rearranging, newest first (core/sideTable). Never printed. */
  sideTable?: import('./sideTable').SideTableItem[];
}

/** A guide line to line things up with: `axis` 'x' is a vertical line at x = `mm`, 'y' a horizontal one. */
export interface Guide {
  id: ID;
  axis: 'x' | 'y';
  mm: number;
}

/** A repeating background pattern (see core/patterns). */
export interface SurfacePattern {
  id: string;
  color: string;
  /** Colours the pattern instead of `color`, across the whole page. */
  gradient?: Gradient;
  /** 0–1. */
  opacity: number;
  /** Size of one tile (mm). */
  sizeMm: number;
  angleDeg?: number;
}

/** A text look saved from a text box: everything about how the letters look, none of the words. */
export interface SavedTextLook {
  id: ID;
  name: string;
  fields: Partial<TextElement>;
}

/** A whole-document colour grade. Sliders are −100…100 (fade 0…100); 0 = unchanged. */
export interface ColorGrade {
  preset: string;
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  fade: number;
  /** Green (−) to pink (+). */
  tint?: number;
  /** Just the bright parts / just the dark parts, darker (−) or lighter (+). */
  highlights?: number;
  shadows?: number;
  /** Soft (−, down to a full blur) to crisp (+). */
  sharpness?: number;
  /** Corners darkened (+) or faded to white (−). */
  vignette?: number;
  /** Colours of the photo replaced by a blend between two: one for its dark parts, one for its light. */
  duotone?: { dark: string; light: string; amount: number };
  /** A gradient of colour laid over the photo. */
  wash?: PhotoWash;
  /** Redrawn as cut paper, a halftone, a colour field… (see core/art), before its colours are graded. */
  art?: PhotoArt;
  /** Tint shadows-to-highlights through a single colour (black & white, sepia). */
  mono?: 'bw' | 'sepia';
  /** A negative: every colour turned to its opposite (white becomes black), after everything else. */
  invert?: boolean;
  /** Page grades and the document's: 'photos' (missing) grades only the photos; 'page' grades
   * everything — background, background photo, text, shapes. */
  scope?: 'photos' | 'page';
}

export type WashBlend = 'normal' | 'multiply' | 'screen' | 'overlay' | 'soft-light';

/** A photo turned into something else. */
export interface PhotoArt {
  /** Which effect (see core/art). */
  id: string;
  /** 0–100: how large its dots, strips or shapes are. */
  size?: number;
  /** Colours it's printed in, dark to light (missing = the photo's own). */
  inks?: string[];
  /** How many colours to boil the photo down to. */
  colors?: number;
  angleDeg?: number;
  /** 0–1: how much of the effect to show over the photo. Missing = all of it. */
  strength?: number;
}

export interface PhotoWash {
  gradient: Gradient;
  /** 0–1. */
  opacity: number;
  blend: WashBlend;
  /** Fade to nothing at the far end, instead of to a second colour. */
  clear?: boolean;
}

/**
 * Cover coordinates: origin at the top-left of the back cover's trim; x runs across back, spine
 * and front. `spineMm` records the spine width the elements were laid out for, so they can be
 * shifted when the page count (and therefore the spine) changes.
 */
export interface Cover extends Spread {
  spineMm: number;
  /** Board size and wrap the elements were laid out for (missing on older covers). */
  frame?: { panelW: number; panelH: number; wrap: number };
}

/** Analysis computed once at import; all values are cheap, local, and deterministic. */
export interface PhotoAnalysis {
  /** Variance of the Laplacian on a 256px greyscale thumbnail. Higher = sharper. */
  sharpness: number;
  /** Mean luminance 0..1. */
  meanLuma: number;
  /** Fraction of pixels crushed to near-black / blown to near-white. */
  clippedShadows: number;
  clippedHighlights: number;
  /** 64-bit difference hash as 16 hex chars. */
  dHash: string;
  /** Edge-energy centre of mass, normalized 0..1 — a cheap stand-in for "where the subject is". */
  saliencyX: number;
  saliencyY: number;
  /** Mean colour (sRGB 0–255). Photos imported before colour analysis get it on next library load. */
  avgColor?: [number, number, number];
  /** 3 × 3 grid of mean colours (27 numbers, row-major RGB): palette plus rough composition. */
  colorGrid?: number[];
  /** Has see-through pixels (a cutout or sticker). Missing = opaque (checked on next library load). */
  transparent?: boolean;
}

export interface PhotoAsset {
  id: ID;
  fileName: string;
  format: string;
  fileSizeBytes: number;
  /** Dimensions after EXIF orientation has been applied. */
  widthPx: number;
  heightPx: number;
  capturedAt: string | null;
  gpsLat: number | null;
  gpsLon: number | null;
  rating: number;
  favorite: boolean;
  tags: string[];
  contentHash: string;
  exactDuplicateOf: ID | null;
  analysis: PhotoAnalysis | null;
  /** Per-project: user excluded this photo from automatic drafts. */
  excluded: boolean;
  /** Per-project: user kept this photo when choosing. Once any are kept, drafts use only those (core/picks). */
  kept?: boolean;
  /** Original file could not be found at its recorded path. */
  missing: boolean;
}

/** An edited photo saved for use in any project. */
export interface SavedPhoto {
  id: ID;
  file: string;
  name: string;
  widthPx: number;
  heightPx: number;
  bytes: number;
  /** Has see-through parts. */
  cutout: boolean;
  /** Title of the project it was made in. */
  from: string;
  savedAt: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
