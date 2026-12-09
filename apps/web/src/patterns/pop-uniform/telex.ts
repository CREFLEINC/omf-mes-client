/**
 * 베트남어 Telex 조합 — 화면 글자판의 베트남어 판이 쓴다(작업자 관점 점검 2026-12-09).
 *
 * 판 모양은 영문 판 그대로다. 베트남에서 가장 널리 쓰는 입력 방식이라 키를 따로 익히지 않는다.
 *  - 글자 모양: `aa`→â · `aw`→ă · `ee`→ê · `oo`→ô · `ow`→ơ · `uw`→ư · `dd`→đ (`uo`+`w`→ươ)
 *  - 성조: `s` sắc(´) · `f` huyền(`) · `r` hỏi(̉) · `x` ngã(~) · `j` nặng(.) · `z` 성조 지움
 *  - 같은 키를 한 번 더 누르면 풀리고 그 글자가 그대로 들어간다(`aaa`→aa · `ass`→as).
 *
 * ⭐ 성조는 글자를 칠 때마다 자리를 다시 잡는다 — `hoas`(hóa) 뒤에 `n` 을 치면 hoán 이 된다.
 * ⚠ 값만 보고 조합한다(상태를 따로 들지 않는다) — 지움(←)은 한 글자를 통째로 지우면 된다.
 * ⚠ `thuở` 처럼 받침 없이 uơ 로 끝나는 몇 낱말은 치지 못한다(`uo`+`w` 는 늘 ươ) — 비고에 쓸 일이 드물어 둔다.
 */

const TONE_OF_KEY: Readonly<Record<string, string>> = {
  s: '́',
  f: '̀',
  r: '̉',
  x: '̃',
  j: '̣',
};
const TONE_MARKS = Object.values(TONE_OF_KEY).join('');

const VOWELS = 'aăâeêioôơuưy';
/** 모양이 붙은 모음 — 성조는 이 글자에 붙는다. */
const SHAPED = 'ăâêôơư';

const DOUBLED: Readonly<Record<string, string>> = { a: 'â', e: 'ê', o: 'ô' };
const WITH_W: Readonly<Record<string, string>> = { a: 'ă', o: 'ơ', u: 'ư' };
const WITHOUT_W: Readonly<Record<string, string>> = { ă: 'a', ơ: 'o', ư: 'u' };

interface Letter {
  /** 성조를 뗀 소문자 — `a ă â e ê i o ô ơ u ư y đ` 또는 자음. */
  base: string;
  upper: boolean;
}

interface Word {
  letters: Letter[];
  /** 성조의 결합 문자. 없으면 `null`(ngang). */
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

/**
 * 성조가 붙을 글자의 자리. 모음이 없으면 `null`.
 *
 * 첫소리 qu · gi 의 u · i 는 뒤에 모음이 더 있으면 첫소리에 든다(quá · già). 모양이 붙은 모음이 있으면 거기(ươ 는 ơ),
 * 없으면 하나면 그 글자 · 둘이면 받침이 있을 때 뒤(hoán), 없을 때 앞(hóa · mùa) · 셋이면 가운데(ngoài)다.
 */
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

/** 첫소리 qu 의 u — 모양(ư)을 붙이지 않는다(quơ · quăn). */
const isOnsetU = (bases: readonly string[], at: number): boolean =>
  at === 1 && bases[0] === 'q' && bases[1] === 'u';

/** `w` — 글자 모양을 붙였으면 `true`. */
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
    /* uu → ưu(lưu) · ua → ưa(mưa). 뒤 글자가 아니라 앞 u 에 붙는다. */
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

/**
 * 베트남어 판에서 글자 하나를 넣는다. 영문 글자가 아니면(숫자 · 띄어쓰기 · 기호) 뒤에 붙인다.
 * 조합은 맨 끝 낱말(이어진 로마자)에만 한다.
 */
export const typeTelex = (value: string, key: string): string => {
  if (!/^[A-Za-z]$/.test(key)) return value + key;

  const tail = /\p{Script=Latin}+$/u.exec(value);
  const head = tail === null ? value : value.slice(0, tail.index);
  const word = parse(tail?.[0] ?? '');
  const lower = key.toLowerCase();
  const last = word.letters.at(-1);

  const done = (): string => head + compose(word);
  /** 그 키의 글자를 그대로 붙인다 — 성조 자리는 다시 잡힌다. */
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
    /* 같은 성조를 한 번 더 — 풀고 그 글자를 넣는다. 성조가 없는데 z 면 z 를 넣는다. */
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

    /* 마지막 글자가 이미 ă · ơ · ư 면 풀고 w 를 넣는다. */
    if (last !== undefined && plain !== undefined) {
      last.base = plain;

      return literal();
    }

    return applyW(word) ? done() : literal();
  }

  return literal();
};
