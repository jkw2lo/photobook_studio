// The sample photo set. Every spread draws from this one set, so differences between layouts and
// identities are differences of design, not of photography. Files are prepared locally by
// scripts/design-lab-photos.mjs and are git-ignored.
//
// focal: the point (fractions of the image) that must survive any crop.
// Captions only name what is visible in the frame; dates and times come from the files.

export const PHOTOS = {
  wallDusk:   { w: 4, h: 3, focal: [0.53, 0.3], place: 'The Great Wall', note: 'Last light on the ridges', taken: '2026-11-25T15:56' },
  wallRidge:  { w: 4, h: 3, focal: [0.42, 0.62], place: 'The Great Wall', note: 'The wall running east', taken: '2026-11-25T13:37' },
  archWindow: { w: 3, h: 4, focal: [0.5, 0.42], place: 'The Great Wall', note: 'From inside a watchtower', taken: '2026-11-25T13:42' },
  cat:        { w: 3, h: 4, focal: [0.56, 0.6], place: 'The Great Wall', note: 'A resident of the tower', taken: '2026-11-25T13:59' },
  wallBlue:   { w: 3, h: 4, focal: [0.42, 0.55], place: 'The Great Wall', note: 'The climb, mid-afternoon', taken: '2026-11-25T15:13' },
  wallClimb:  { w: 3, h: 4, focal: [0.5, 0.6], place: 'The Great Wall', note: 'The next tower', taken: '2026-11-25T15:43' },
  hall:       { w: 4, h: 3, focal: [0.5, 0.62], place: 'The Forbidden City', note: 'Hall of Supreme Harmony', taken: '2026-11-26T12:58' },
  plaza:      { w: 3, h: 4, focal: [0.5, 0.62], place: 'The Forbidden City', note: 'Late afternoon', taken: '2026-11-26T15:53' },
  tiananmen:  { w: 4, h: 3, focal: [0.42, 0.55], place: 'Tiananmen', note: 'The Gate of Heavenly Peace', taken: '2026-11-26T12:24' },
  duskGate:   { w: 4, h: 3, focal: [0.62, 0.62], place: 'Beijing', note: 'Dusk, outside the palace walls', taken: '2026-11-26T16:51' },
  lakeDusk:   { w: 4, h: 3, focal: [0.5, 0.55], place: 'Beijing', note: 'Lakeside, early evening', taken: '2026-11-27T17:11' },
  templeP:    { w: 3, h: 4, focal: [0.5, 0.74], place: 'Temple of Heaven', note: 'Hall of Prayer for Good Harvests', taken: '2026-11-28T10:40' },
  templeL:    { w: 4, h: 3, focal: [0.52, 0.78], place: 'Temple of Heaven', note: 'Morning', taken: '2026-11-28T10:40' },
  tilesSq:    { w: 1, h: 1, focal: [0.3, 0.6], place: 'Temple of Heaven', note: 'Glazed roof tiles', taken: '2026-11-28T10:58', square: true },
  marble:     { w: 3, h: 4, focal: [0.62, 0.72], place: 'Temple of Heaven', note: 'Marble balustrade', taken: '2026-11-28T11:33' },
  lamp:       { w: 3, h: 4, focal: [0.5, 0.4], place: 'Beijing', note: 'Lamp and magpie', taken: '2026-11-28T16:57' },
  ducks:      { w: 3, h: 4, focal: [0.5, 0.55], place: 'Beijing', note: 'Park pond', taken: '2026-11-30T14:18' },
  duckSq:     { w: 1, h: 1, focal: [0.45, 0.42], place: 'Beijing', note: 'Roast duck', taken: '2026-11-26T18:24', square: true },
  gateNight:  { w: 3, h: 4, focal: [0.46, 0.38], place: 'Beijing', note: 'Gate tower at night', taken: '2026-11-24T19:39' },
  willow:     { w: 3, h: 4, focal: [0.5, 0.6], place: 'Beijing', note: 'Willows, park pond', taken: '2026-11-29T11:21' },
  arrival:    { w: 3, h: 4, focal: [0.5, 0.45], place: 'Beijing', note: 'Arrival, evening', taken: '2026-11-20T17:54' },
  paifang:    { w: 4, h: 3, focal: [0.5, 0.45], place: 'Tianjin', note: 'Memorial arch, old town', taken: '2026-11-23T11:27' },
  station:    { w: 4, h: 3, focal: [0.5, 0.45], place: 'Tianjin', note: 'The station', taken: '2026-11-24T13:11' },
  wallFirst:  { w: 3, h: 4, focal: [0.5, 0.55], place: 'The Great Wall', note: 'First sight of the wall', taken: '2026-11-25T13:06' },
  ridgeHaze:  { w: 4, h: 3, focal: [0.45, 0.6], place: 'The Great Wall', note: 'Haze over the ridges', taken: '2026-11-25T13:32' },
  ridgeSun:   { w: 4, h: 3, focal: [0.5, 0.6], place: 'The Great Wall', note: 'Into the sun', taken: '2026-11-25T14:11' },
  ridgeWalk:  { w: 4, h: 3, focal: [0.6, 0.6], place: 'The Great Wall', note: 'Walkers on the ridge', taken: '2026-11-25T14:21' },
  ridgePine:  { w: 4, h: 3, focal: [0.55, 0.55], place: 'The Great Wall', note: 'Pines and towers', taken: '2026-11-25T14:53' },
  cliffWall:  { w: 3, h: 4, focal: [0.6, 0.55], place: 'The Great Wall', note: 'The wall along the cliff', taken: '2026-11-25T15:07' },
  rockPath:   { w: 4, h: 3, focal: [0.5, 0.6], place: 'The Great Wall', note: 'The rock path', taken: '2026-11-25T15:11' },
  stone:      { w: 3, h: 4, focal: [0.45, 0.5], place: 'The Great Wall', note: 'Inscribed stone', taken: '2026-11-25T16:32' },
  lampPost:   { w: 3, h: 4, focal: [0.5, 0.4], place: 'Tiananmen', note: 'Lamp, noon', taken: '2026-11-26T12:18' },
  tiananmen2: { w: 4, h: 3, focal: [0.6, 0.5], place: 'Tiananmen', note: 'Moat and gate', taken: '2026-11-26T12:24' },
  alley:      { w: 3, h: 4, focal: [0.5, 0.5], place: 'Beijing', note: 'Hutong wall', taken: '2026-11-27T14:53' },
  crowdTemple:{ w: 4, h: 3, focal: [0.6, 0.5], place: 'Temple of Heaven', note: 'The morning crowd', taken: '2026-11-28T11:10' },
  tilesP:     { w: 3, h: 4, focal: [0.6, 0.5], place: 'Temple of Heaven', note: 'Eaves and sky', taken: '2026-11-28T10:59' },
  lampDusk:   { w: 3, h: 4, focal: [0.5, 0.45], place: 'Beijing', note: 'Lamp at dusk', taken: '2026-11-28T16:58' },
  pond:       { w: 3, h: 4, focal: [0.5, 0.6], place: 'Beijing', note: 'Pond, afternoon', taken: '2026-11-29T15:34' },
  ducks2:     { w: 3, h: 4, focal: [0.5, 0.6], place: 'Beijing', note: 'Ducks in the reeds', taken: '2026-11-30T14:19' },
  ducks3:     { w: 3, h: 4, focal: [0.5, 0.75], place: 'Beijing', note: 'Pavilion and ducks', taken: '2026-11-30T14:20' },
  archGate:   { w: 3, h: 4, focal: [0.5, 0.7], place: 'Beijing', note: 'Gate and dragons', taken: '2026-11-30T15:02' },
};

export const photoUrl = (id) => `photos/${id}.jpg`;
export const aspect = (id) => PHOTOS[id].w / PHOTOS[id].h;
export const orientation = (id) => {
  const a = aspect(id);
  return a > 1.05 ? 'landscape' : a < 0.95 ? 'portrait' : 'square';
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function dateLabel(id, form = 'long') {
  const [d, t] = PHOTOS[id].taken.split('T');
  const [, m, day] = d.split('-').map(Number);
  if (form === 'time') return t;
  if (form === 'short') return `${day}.${m}`;
  return `${day} ${MONTHS[m - 1]}`;
}
