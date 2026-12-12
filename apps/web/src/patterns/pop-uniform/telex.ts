
const TONE_OF_KEY: Readonly<Record<string, string>> = {
  s: '́',
  f: '̀',
  r: '̉',
  x: '̃',
  j: '̣',
};
const TONE_MARKS = Object.values(TONE_OF_KEY).join('');

const VOWELS = 'aăâeêioôơuưy';
const SHAPED = 'ăâêôơư';

const DOUBLED: Readonly<Record<string, string>> = { a: 'â', e: 'ê', o: 'ô' };
const WITH_W: Readonly<Record<string, string>> = { a: 'ă', o: 'ơ', u: 'ư' };
const WITHOUT_W: Readonly<Record<string, string>> = { ă: 'a', ơ: 'o', ư: 'u' };

interface Letter {
  base: string;
  upper: boolean;
}

interface Word {
  letters: Letter[];
  tone: string | null;
}

const parse = (text: string): Word => {
  let tone: string | null = null;
  const letters = Array.from(text).map((ch): Letter => {
    const lower = ch.toLowerCase();
    const [head = '', ...marks] = Array.from(lower.normalize('NFD'));
    let base = head;

    for (const mark of marks) {
      if (TONE_MARKS.includes(mark)) tone = mark;
      else base = (base + mark).normalize('NFC');
    }

    return { base, upper: ch !== lower };
  });

  return { letters, tone };
};

const tonePosition = (letters: readonly Letter[]): number | null => {
  const bases = letters.map((letter) => letter.base);
  let start = bases.findIndex((base) => VOWELS.includes(base));
  if (start < 0) return null;

  const onset = bases.slice(0, start + 1).join('');
  const next = bases[start + 1];
  if ((onset === 'qu' || onset === 'gi') && next !== undefined && VOWELS.includes(next)) {
    start += 1;
  }

  let end = start;
  for (let at = start + 1; at < bases.length && VOWELS.includes(bases[at] ?? ''); at += 1) {
    end = at;
  }

  for (let at = end; at >= start; at -= 1) {
    if (SHAPED.includes(bases[at] ?? '')) return at;
  }

  const count = end - start + 1;
  if (count === 1) return start;
  if (count === 2) return end < bases.length - 1 ? end : start;

  return start + 1;
};

const compose = ({ letters, tone }: Word): string => {
  const at = tone === null ? null : tonePosition(letters);

  return letters
    .map((letter, index) => {
      const ch = (index === at ? `${letter.base}${tone ?? ''}` : letter.base).normalize('NFC');

      return letter.upper ? ch.toUpperCase() : ch;
    })
    .join('');
};

const isOnsetU = (bases: readonly string[], at: number): boolean =>
  at === 1 && bases[0] === 'q' && bases[1] === 'u';

const applyW = (word: Word): boolean => {
  const { letters } = word;
  const bases = letters.map((letter) => letter.base);
  const set = (at: number, base: string): void => {
    const letter = letters[at];
    if (letter !== undefined) letter.base = base;
  };

  for (let at = bases.length - 2; at >= 0; at -= 1) {
    if (isOnsetU(bases, at)) continue;
    const pair = `${bases[at] ?? ''}${bases[at + 1] ?? ''}`;

    if (pair === 'uo' || pair === 'ưo' || pair === 'uơ') {
      set(at, 'ư');
      set(at + 1, 'ơ');
      return true;
    }
    if (pair === 'uu' || pair === 'ua') {
      set(at, 'ư');
      return true;
    }
  }

  for (let at = bases.length - 1; at >= 0; at -= 1) {
    const shaped = WITH_W[bases[at] ?? ''];
    if (shaped === undefined || isOnsetU(bases, at)) continue;
    set(at, shaped);
    return true;
  }

  return false;
};

export const typeTelex = (value: string, key: string): string => {
  if (!/^[A-Za-z]$/.test(key)) return value + key;

  const tail = /\p{Script=Latin}+$/u.exec(value);
  const head = tail === null ? value : value.slice(0, tail.index);
  const word = parse(tail?.[0] ?? '');
  const lower = key.toLowerCase();
  const last = word.letters.at(-1);

  const done = (): string => head + compose(word);
  const literal = (): string => {
    word.letters.push({ base: lower, upper: key !== lower });

    return done();
  };

  const hasVowel = word.letters.some((letter) => VOWELS.includes(letter.base));

  if (lower === 'z' || lower in TONE_OF_KEY) {
    if (!hasVowel) return literal();

    const tone = TONE_OF_KEY[lower] ?? null;
    if (word.tone !== tone) {
      word.tone = tone;

      return done();
    }
    word.tone = null;

    return literal();
  }

  if (lower === 'd') {
    if (last?.base === 'd') {
      last.base = 'đ';

      return done();
    }
    if (last?.base === 'đ') last.base = 'd';

    return literal();
  }

  const doubled = DOUBLED[lower];
  if (doubled !== undefined) {
    const target = word.letters.filter((letter) => VOWELS.includes(letter.base)).at(-1);

    if (target?.base === lower) {
      target.base = doubled;

      return done();
    }
    if (target !== undefined && target === last && target.base === doubled) target.base = lower;

    return literal();
  }

  if (lower === 'w') {
    const plain = last === undefined ? undefined : WITHOUT_W[last.base];

    if (last !== undefined && plain !== undefined) {
      last.base = plain;

      return literal();
    }

    return applyW(word) ? done() : literal();
  }

  return literal();
};
