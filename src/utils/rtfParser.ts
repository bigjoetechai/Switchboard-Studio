/**
 * Clean RTF-to-plain-text parser supporting standard RTF 1.x files
 * and EasyWorship SongWords.db RTF lyric blobs.
 */
export function rtfToPlainText(rtf: string): string {
  if (!rtf || !rtf.trim()) return '';
  const trimmed = rtf.trim();
  if (!trimmed.startsWith('{\\rtf')) {
    return trimmed.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }

  const SKIP_DESTINATIONS = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'pict',
    'object',
    'header',
    'footer',
    'headerl',
    'headerr',
    'headerf',
    'footerl',
    'footerr',
    'footerf',
    'footnote',
    'listtable',
    'listoverridetable',
    'revtbl',
    'rsidtbl',
    'generator',
    'datastore',
    'themedata',
    'colorschememapping',
    'latentstyles',
    'fldinst',
    'datafield',
    'mmathPr',
    'xmlnstbl',
    'ew',
  ]);

  interface GroupState {
    uc: number;
    skip: boolean;
  }

  const stack: GroupState[] = [{ uc: 1, skip: false }];
  let out = '';
  let i = 0;
  const len = rtf.length;

  const current = () => stack[stack.length - 1];

  while (i < len) {
    const ch = rtf[i];

    if (ch === '{') {
      const parent = current();
      stack.push({ uc: parent.uc, skip: parent.skip });
      i++;
      continue;
    }

    if (ch === '}') {
      if (stack.length > 1) stack.pop();
      i++;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    if (ch === '\\') {
      i++;
      if (i >= len) break;
      const next = rtf[i];

      // Ignorable destination marker \*
      if (next === '*') {
        current().skip = true;
        i++;
        continue;
      }

      // Escaped literal characters
      if (next === '\\' || next === '{' || next === '}') {
        if (!current().skip) out += next;
        i++;
        continue;
      }

      // Non-breaking space or hyphen
      if (next === '~') {
        if (!current().skip) out += ' ';
        i++;
        continue;
      }
      if (next === '_' || next === '-') {
        if (!current().skip) out += '-';
        i++;
        continue;
      }

      // Line break escape \\\n or \\\r
      if (next === '\n' || next === '\r') {
        if (!current().skip) out += '\n';
        i++;
        continue;
      }

      // Hex-encoded Windows-1252 byte: \'xx
      if (next === "'") {
        const hex = rtf.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          const byte = parseInt(hex, 16);
          if (!current().skip) {
            out += decodeWin1252Byte(byte);
          }
          i += 3;
          continue;
        }
        i++;
        continue;
      }

      // Control word: [a-zA-Z]+ optionally followed by -?\d+ and optional space
      if (/[a-zA-Z]/.test(next)) {
        let wordStart = i;
        while (i < len && /[a-zA-Z]/.test(rtf[i])) i++;
        const word = rtf.slice(wordStart, i);

        let paramStr = '';
        if (i < len && (rtf[i] === '-' || /\d/.test(rtf[i]))) {
          const pStart = i;
          if (rtf[i] === '-') i++;
          while (i < len && /\d/.test(rtf[i])) i++;
          paramStr = rtf.slice(pStart, i);
        }

        // Consume single trailing delimiter space
        if (i < len && rtf[i] === ' ') i++;

        const param = paramStr ? parseInt(paramStr, 10) : null;

        if (SKIP_DESTINATIONS.has(word)) {
          current().skip = true;
          continue;
        }

        if (word === 'uc' && param !== null) {
          current().uc = Math.max(0, param);
          continue;
        }

        if (word === 'u' && param !== null) {
          if (!current().skip) {
            const code = param < 0 ? param + 65536 : param;
            out += String.fromCharCode(code);
          }
          // Skip fallback characters according to current uc count
          let toSkip = current().uc;
          while (toSkip > 0 && i < len) {
            if (rtf[i] === '\\' && rtf[i + 1] === "'") {
              i += 4;
            } else {
              i++;
            }
            toSkip--;
          }
          continue;
        }

        if (!current().skip) {
          if (word === 'par' || word === 'line' || word === 'page') {
            out += '\n';
          } else if (word === 'tab') {
            out += '  ';
          } else if (word === 'emdash') {
            out += '—';
          } else if (word === 'endash') {
            out += '–';
          } else if (word === 'lquote' || word === 'rquote') {
            out += "'";
          } else if (word === 'ldblquote' || word === 'rdblquote') {
            out += '"';
          } else if (word === 'bullet') {
            out += '•';
          }
        }
        continue;
      }

      // Other control symbol
      i++;
      continue;
    }

    if (!current().skip) {
      out += ch;
    }
    i++;
  }

  return out
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodeWin1252Byte(byte: number): string {
  const map: Record<number, string> = {
    0x80: '€',
    0x82: '‚',
    0x83: 'ƒ',
    0x84: '„',
    0x85: '…',
    0x86: '†',
    0x87: '‡',
    0x88: 'ˆ',
    0x89: '‰',
    0x8a: 'Š',
    0x8b: '‹',
    0x8c: 'Œ',
    0x8e: 'Ž',
    0x91: '‘',
    0x92: '’',
    0x93: '“',
    0x94: '”',
    0x95: '•',
    0x96: '–',
    0x97: '—',
    0x98: '˜',
    0x99: '™',
    0x9a: 'š',
    0x9b: '›',
    0x9c: 'œ',
    0x9e: 'ž',
    0x9f: 'Ÿ',
  };
  return map[byte] ?? String.fromCharCode(byte);
}
