import { SongItem, SongSlide, SongsDisplayState } from '../types/broadcast';

const SECTION_HEADER_RE =
  /^(?:\[?\s*(?:verse|chorus|pre-?chorus|bridge|tag|outro|intro|ending|refrain|hook|interlude|vamp|coda|part|stanza)\s*\d*[a-z]?\s*\]?:?)$/i;

/**
 * Splits raw lyrics text into structured presentation slides (Verse, Chorus, Bridge, etc.).
 */
export function splitLyricsIntoSlides(rawLyrics: string): SongSlide[] {
  const normalized = rawLyrics
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!normalized) {
    return [{ id: 'slide-1', label: 'Slide 1', lines: [''] }];
  }

  // Split blocks separated by blank lines
  const rawBlocks = normalized
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  const slides: SongSlide[] = [];
  let verseCounter = 1;

  for (const block of rawBlocks) {
    const rawLines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (rawLines.length === 0) continue;

    let label = '';
    let contentLines = rawLines;

    if (SECTION_HEADER_RE.test(rawLines[0])) {
      label = rawLines[0].replace(/^\[|\]$/g, '').replace(/:$/, '').trim();
      contentLines = rawLines.slice(1);
    }

    if (contentLines.length === 0) continue;

    // If a stanza is very long (> 6 lines), split into 4-line broadcast-friendly slides
    if (contentLines.length > 6) {
      let part = 1;
      for (let i = 0; i < contentLines.length; i += 4) {
        const chunk = contentLines.slice(i, i + 4);
        const baseLabel = label || `Verse ${verseCounter}`;
        slides.push({
          id: `slide-${slides.length + 1}`,
          label: part > 1 ? `${baseLabel} (${part})` : baseLabel,
          lines: chunk,
        });
        part++;
      }
      if (!label) verseCounter++;
    } else {
      const resolvedLabel = label || `Verse ${verseCounter++}`;
      slides.push({
        id: `slide-${slides.length + 1}`,
        label: resolvedLabel,
        lines: contentLines,
      });
    }
  }

  if (slides.length === 0) {
    return [{ id: 'slide-1', label: 'Verse 1', lines: normalized.split('\n').slice(0, 6) }];
  }

  return slides;
}

export function slidesToRawLyrics(slides: SongSlide[]): string {
  return slides
    .map((s) => `${s.label}\n${s.lines.join('\n')}`)
    .join('\n\n');
}

/**
 * Non-destructively auto-breaks song slides so each slide has at most 2, 3, or 4 lines.
 */
export function breakSongSlides(slides: SongSlide[], maxLines: 2 | 3 | 4): SongSlide[] {
  const result: SongSlide[] = [];
  for (const slide of slides) {
    const cleanLines = slide.lines.map((l) => l.trim()).filter(Boolean);
    if (cleanLines.length === 0) continue;
    if (cleanLines.length <= maxLines) {
      result.push({
        id: `${slide.id}-m${maxLines}`,
        label: slide.label,
        lines: cleanLines,
      });
      continue;
    }
    let part = 1;
    for (let i = 0; i < cleanLines.length; i += maxLines) {
      const chunk = cleanLines.slice(i, i + maxLines);
      result.push({
        id: `${slide.id}-m${maxLines}-p${part}`,
        label: part > 1 ? `${slide.label} (${part})` : slide.label,
        lines: chunk,
      });
      part++;
    }
  }
  return result.length > 0 ? result : slides;
}

export const INITIAL_SONGS: SongItem[] = [
  {
    id: 'song-amazing-grace',
    title: 'Amazing Grace',
    author: 'John Newton',
    source: 'Built-in Library',
    slides: [
      {
        id: 'ag-1',
        label: 'Verse 1',
        lines: [
          'Amazing grace, how sweet the sound',
          'That saved a wretch like me',
          'I once was lost, but now am found',
          'Was blind, but now I see',
        ],
      },
      {
        id: 'ag-2',
        label: 'Verse 2',
        lines: [
          "'Twas grace that taught my heart to fear",
          'And grace my fears relieved',
          'How precious did that grace appear',
          'The hour I first believed',
        ],
      },
      {
        id: 'ag-3',
        label: 'Verse 3',
        lines: [
          'Through many dangers, toils, and snares',
          'I have already come',
          "'Tis grace hath brought me safe thus far",
          'And grace will lead me home',
        ],
      },
      {
        id: 'ag-4',
        label: 'Verse 4',
        lines: [
          "When we've been there ten thousand years",
          'Bright shining as the sun',
          "We've no less days to sing God's praise",
          "Than when we'd first begun",
        ],
      },
    ],
  },
  {
    id: 'song-holy-holy-holy',
    title: 'Holy, Holy, Holy',
    author: 'Reginald Heber',
    source: 'Built-in Library',
    slides: [
      {
        id: 'hhh-1',
        label: 'Verse 1',
        lines: [
          'Holy, holy, holy! Lord God Almighty!',
          'Early in the morning our song shall rise to Thee',
          'Holy, holy, holy, merciful and mighty!',
          'God in three Persons, blessed Trinity!',
        ],
      },
      {
        id: 'hhh-2',
        label: 'Verse 2',
        lines: [
          'Holy, holy, holy! All the saints adore Thee,',
          'Casting down their golden crowns around the glassy sea;',
          'Cherubim and seraphim falling down before Thee,',
          'Who wert, and art, and evermore shalt be.',
        ],
      },
      {
        id: 'hhh-3',
        label: 'Verse 3',
        lines: [
          'Holy, holy, holy! Lord God Almighty!',
          'All Thy works shall praise Thy Name, in earth, and sky, and sea;',
          'Holy, holy, holy; merciful and mighty!',
          'God in three Persons, blessed Trinity!',
        ],
      },
    ],
  },
  {
    id: 'song-it-is-well',
    title: 'It Is Well With My Soul',
    author: 'Horatio Spafford',
    source: 'Built-in Library',
    slides: [
      {
        id: 'iiw-1',
        label: 'Verse 1',
        lines: [
          'When peace like a river attendeth my way',
          'When sorrows like sea billows roll',
          'Whatever my lot, Thou hast taught me to say',
          'It is well, it is well with my soul',
        ],
      },
      {
        id: 'iiw-2',
        label: 'Chorus',
        lines: [
          'It is well with my soul',
          'It is well, it is well with my soul',
        ],
      },
      {
        id: 'iiw-3',
        label: 'Verse 2',
        lines: [
          'My sin, oh, the bliss of this glorious thought!',
          'My sin, not in part but the whole,',
          'Is nailed to the cross, and I bear it no more,',
          'Praise the Lord, praise the Lord, O my soul!',
        ],
      },
      {
        id: 'iiw-4',
        label: 'Verse 3',
        lines: [
          'And Lord, haste the day when my faith shall be sight,',
          'The clouds be rolled back as a scroll;',
          'The trump shall resound, and the Lord shall descend,',
          'Even so, it is well with my soul.',
        ],
      },
    ],
  },
  {
    id: 'song-be-thou-my-vision',
    title: 'Be Thou My Vision',
    author: 'Eleanor Hull / Mary Byrne',
    source: 'Built-in Library',
    slides: [
      {
        id: 'btmv-1',
        label: 'Verse 1',
        lines: [
          'Be Thou my Vision, O Lord of my heart;',
          'Naught be all else to me, save that Thou art',
          'Thou my best Thought, by day or by night,',
          'Waking or sleeping, Thy presence my light.',
        ],
      },
      {
        id: 'btmv-2',
        label: 'Verse 2',
        lines: [
          'Be Thou my Wisdom, and Thou my true Word;',
          'I ever with Thee and Thou with me, Lord;',
          'Thou my great Father, I Thy true son;',
          'Thou in me dwelling, and I with Thee one.',
        ],
      },
      {
        id: 'btmv-3',
        label: 'Verse 3',
        lines: [
          'High King of Heaven, my victory won,',
          'May I reach Heaven’s joys, O bright Heaven’s Sun!',
          'Heart of my own heart, whatever befall,',
          'Still be my Vision, O Ruler of all.',
        ],
      },
    ],
  },
  {
    id: 'song-come-thou-fount',
    title: 'Come, Thou Fount of Every Blessing',
    author: 'Robert Robinson',
    source: 'Built-in Library',
    slides: [
      {
        id: 'ctf-1',
        label: 'Verse 1',
        lines: [
          'Come, Thou Fount of every blessing,',
          'Tune my heart to sing Thy grace;',
          'Streams of mercy, never ceasing,',
          'Call for songs of loudest praise.',
        ],
      },
      {
        id: 'ctf-2',
        label: 'Verse 2',
        lines: [
          'Here I raise my Ebenezer;',
          'Hither by Thy help I come;',
          'And I hope, by Thy good pleasure,',
          'Safely to arrive at home.',
        ],
      },
      {
        id: 'ctf-3',
        label: 'Verse 3',
        lines: [
          'O to grace how great a debtor',
          'Daily I am constrained to be!',
          'Let Thy goodness, like a fetter,',
          'Bind my wandering heart to Thee.',
        ],
      },
    ],
  },
];

export const INITIAL_SONGS_DISPLAY_STATE: SongsDisplayState = {
  active: false,
  layout: 'lower-third',
  fontScale: 'md',
  bgOpacity: 0.86,
  textOpacity: 1,
  textShadow: true,
  textStroke: false,
  accentColor: '#8B5CF6',
  showTitleHeader: true,
  maxLinesPerSlide: 4,
  songId: INITIAL_SONGS[0].id,
  songTitle: INITIAL_SONGS[0].title,
  songAuthor: INITIAL_SONGS[0].author,
  slideIndex: 0,
  slideLabel: INITIAL_SONGS[0].slides[0].label,
  lines: INITIAL_SONGS[0].slides[0].lines,
};
