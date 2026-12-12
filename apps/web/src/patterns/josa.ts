type Pair = '을/를' | '이/가' | '은/는' | '으로/로';

const DIGIT_HAS_FINAL: Record<string, boolean> = {
  '0': true,
  '1': true,
  '2': false,
  '3': true,
  '4': false,
  '5': false,
  '6': true,
  '7': true,
  '8': true,
  '9': false,
};

const TRAILING_MARKS = /[」』)\]"'”’》〉]+$/u;

const finalConsonant = (word: string): number => {
  const last = word.trim().replace(TRAILING_MARKS, '').trimEnd().slice(-1);
  if (last === '') return 0;
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28;
  if (last in DIGIT_HAS_FINAL)
    return DIGIT_HAS_FINAL[last] ? (last === '1' || last === '7' || last === '8' ? 8 : 1) : 0;
  if (/[LR]/.test(last)) return 8;
  if (/[MN]/.test(last)) return 1;
  if (last === 'l') return 8;
  if (/[mngktp]/.test(last)) return 1;
  return 0;
};

export const josa = (word: string, pair: Pair): string => {
  const final = finalConsonant(word);
  const [withFinal, withoutFinal] = pair.split('/') as [string, string];
  if (pair === '으로/로') return `${word}${final === 0 || final === 8 ? withoutFinal : withFinal}`;
  return `${word}${final === 0 ? withoutFinal : withFinal}`;
};
