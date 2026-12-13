export interface StarterPackExercise {
  id: string;
  title: string;
  category: 'technique' | 'scale' | 'chords' | 'riff';
  tempoBpm: number;
  timeSig: string;
  tuningLabel: string;
  url: string;
}

export const STARTER_PACK_EXERCISES: readonly StarterPackExercise[] = [
  {
    id: '01-spider-walk-1234',
    title: '01. Spider Walk 1-2-3-4',
    category: 'technique',
    tempoBpm: 70,
    timeSig: '4/4',
    tuningLabel: 'Standard',
    url: '/starter-pack/01-spider-walk-1234.musicxml',
  },
  {
    id: '02-open-strings-picking',
    title: '02. Open Strings Picking',
    category: 'technique',
    tempoBpm: 75,
    timeSig: '4/4',
    tuningLabel: 'Standard',
    url: '/starter-pack/02-open-strings-picking.musicxml',
  },
  {
    id: '03-a-minor-pentatonic',
    title: '03. A Minor Pentatonic Box 1',
    category: 'scale',
    tempoBpm: 80,
    timeSig: '4/4',
    tuningLabel: 'Standard',
    url: '/starter-pack/03-a-minor-pentatonic.musicxml',
  },
  {
    id: '04-c-major-scale-open',
    title: '04. C Major Open Position Scale',
    category: 'scale',
    tempoBpm: 80,
    timeSig: '4/4',
    tuningLabel: 'Standard',
    url: '/starter-pack/04-c-major-scale-open.musicxml',
  },
  {
    id: '05-pop-chords-c-g-am-f',
    title: '05. Classic Pop Chords (C - G - Am - F)',
    category: 'chords',
    tempoBpm: 85,
    timeSig: '4/4',
    tuningLabel: 'Standard',
    url: '/starter-pack/05-pop-chords-c-g-am-f.musicxml',
  },
  {
    id: '06-acoustic-chords-g-d-em-c',
    title: '06. Acoustic Campfire (G - D - Em - C)',
    category: 'chords',
    tempoBpm: 88,
    timeSig: '4/4',
    tuningLabel: 'Standard',
    url: '/starter-pack/06-acoustic-chords-g-d-em-c.musicxml',
  },
  {
    id: '07-arpeggio-ballad-em-c-g-d',
    title: '07. Waltz Arpeggio 3/4 (Em - C - G - D)',
    category: 'chords',
    tempoBpm: 76,
    timeSig: '3/4',
    tuningLabel: 'Standard',
    url: '/starter-pack/07-arpeggio-ballad-em-c-g-d.musicxml',
  },
  {
    id: '08-drop-d-acoustic-riff',
    title: '08. Drop D Acoustic Riff',
    category: 'riff',
    tempoBpm: 92,
    timeSig: '4/4',
    tuningLabel: 'Drop D',
    url: '/starter-pack/08-drop-d-acoustic-riff.musicxml',
  },
] as const;
