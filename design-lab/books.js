// Each identity's sample book: the same story, in the same order, with the same photos.
// The sequence is the composition: which archetype, which photos, which words. The identity decides
// the variant and the styling. ~70 photo placements over 15 spreads, close to a real trip.

export const SEQUENCE = [
  { arch: 'title', section: '' },
  { arch: 'opener', section: 'The Wall' },
  { arch: 'panorama', section: 'The Wall' },
  { arch: 'sequence', section: 'The Wall' },
  { arch: 'trio', section: 'The Wall' },
  {
    arch: 'opener', section: 'The City', photos: ['plaza'],
    text: { kicker: 'Two · 26 November', title: 'The City', standfirst: 'Palace, temple, lake and park: five days inside the ring roads.', date: '26 November 2026', numeral: '02', roman: 'II' },
  },
  { arch: 'hero', section: 'The City' },
  { arch: 'grid4', section: 'The City' },
  { arch: 'diptych', section: 'The City' },
  { arch: 'mosaic', section: 'The City' },
  { arch: 'fullpair', section: 'The City' },
  { arch: 'quiet', section: 'Evening' },
  { arch: 'story', section: 'The Parks' },
  { arch: 'index', section: 'Index' },
  { arch: 'closing', section: '' },
];

export const BOOK_TITLE = 'Beijing';
