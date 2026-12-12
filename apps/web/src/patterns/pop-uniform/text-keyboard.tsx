import { activeLocale, messages, type Locale } from '@omf-mes/i18n';
import { useState } from 'react';

import { typeTelex } from './telex';

const t = messages.popUniform;

const SYLLABLE_BASE = 0xac00;
const SYLLABLE_LAST = 0xd7a3;
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';

const DOUBLE_VOWEL: Readonly<Record<string, string>> = {
  ㅗㅏ: 'ㅘ',
  ㅗㅐ: 'ㅙ',
  ㅗㅣ: 'ㅚ',
  ㅜㅓ: 'ㅝ',
  ㅜㅔ: 'ㅞ',
  ㅜㅣ: 'ㅟ',
  ㅡㅣ: 'ㅢ',
};

const DOUBLE_FINAL: Readonly<Record<string, string>> = {
  ㄱㅅ: 'ㄳ',
  ㄴㅈ: 'ㄵ',
  ㄴㅎ: 'ㄶ',
  ㄹㄱ: 'ㄺ',
  ㄹㅁ: 'ㄻ',
  ㄹㅂ: 'ㄼ',
  ㄹㅅ: 'ㄽ',
  ㄹㅌ: 'ㄾ',
  ㄹㅍ: 'ㄿ',
  ㄹㅎ: 'ㅀ',
  ㅂㅅ: 'ㅄ',
};

const splitDouble = (table: Readonly<Record<string, string>>, ch: string): string | null =>
  Object.keys(table).find((pair) => table[pair] === ch) ?? null;

interface Syllable {
  cho: number;
  jung: number;
  jong: number;
}

const toSyllable = (ch: string): Syllable | null => {
  const code = ch.charCodeAt(0);
  if (ch.length !== 1 || code < SYLLABLE_BASE || code > SYLLABLE_LAST) return null;
  const offset = code - SYLLABLE_BASE;
  return {
    cho: Math.floor(offset / 588),
    jung: Math.floor((offset % 588) / 28),
    jong: offset % 28,
  };
};

const fromSyllable = ({ cho, jung, jong }: Syllable): string =>
  String.fromCharCode(SYLLABLE_BASE + cho * 588 + jung * 28 + jong);

const jongIndex = (ch: string): number => (ch === ' ' ? -1 : JONG.indexOf(ch));

export const typeHangul = (value: string, ch: string): string => {
  const head = value.slice(0, -1);
  const last = value.slice(-1);
  const prev = toSyllable(last);
  const isVowel = JUNG.includes(ch);
  const isConsonant = CHO.includes(ch);

  if (isConsonant) {
    if (prev === null) return value + ch;
    if (prev.jong === 0) {
      const jong = jongIndex(ch);
      return jong > 0 ? head + fromSyllable({ ...prev, jong }) : value + ch;
    }
    const merged = DOUBLE_FINAL[(JONG[prev.jong] ?? '') + ch];
    return merged === undefined
      ? value + ch
      : head + fromSyllable({ ...prev, jong: jongIndex(merged) });
  }

  if (!isVowel) return value + ch;

  if (prev !== null) {
    if (prev.jong === 0) {
      const merged = DOUBLE_VOWEL[(JUNG[prev.jung] ?? '') + ch];
      return merged === undefined
        ? value + ch
        : head + fromSyllable({ ...prev, jung: JUNG.indexOf(merged) });
    }
    const final = JONG[prev.jong] ?? '';
    const pair = splitDouble(DOUBLE_FINAL, final);
    const keep = pair === null ? 0 : jongIndex(pair.charAt(0));
    const moved = pair === null ? final : pair.charAt(1);
    return (
      head +
      fromSyllable({ ...prev, jong: keep }) +
      fromSyllable({ cho: CHO.indexOf(moved), jung: JUNG.indexOf(ch), jong: 0 })
    );
  }

  if (CHO.includes(last) && last !== '') {
    return head + fromSyllable({ cho: CHO.indexOf(last), jung: JUNG.indexOf(ch), jong: 0 });
  }
  const mergedVowel = DOUBLE_VOWEL[last + ch];
  return mergedVowel === undefined ? value + ch : head + mergedVowel;
};

export const eraseHangul = (value: string): string => {
  const head = value.slice(0, -1);
  const last = value.slice(-1);
  const prev = toSyllable(last);

  if (prev !== null) {
    if (prev.jong !== 0) {
      const pair = splitDouble(DOUBLE_FINAL, JONG[prev.jong] ?? '');
      return head + fromSyllable({ ...prev, jong: pair === null ? 0 : jongIndex(pair.charAt(0)) });
    }
    const vowelPair = splitDouble(DOUBLE_VOWEL, JUNG[prev.jung] ?? '');
    if (vowelPair !== null) {
      return head + fromSyllable({ ...prev, jung: JUNG.indexOf(vowelPair.charAt(0)) });
    }
    return head + (CHO[prev.cho] ?? '');
  }

  const vowelPair = splitDouble(DOUBLE_VOWEL, last);
  return vowelPair === null ? head : head + vowelPair.charAt(0);
};

type Letters = 'ko' | 'en' | 'vi';
type Mode = Letters | 'num';

const LETTERS_OF_LOCALE: Readonly<Record<Locale, readonly Letters[]>> = {
  ko: ['en', 'ko'],
  vi: ['en', 'vi', 'ko'],
};

const LETTERS_NAME: Readonly<Record<Letters, string>> = { en: 'EN', vi: 'VI', ko: '한' };

const DIGITS = '1234567890';

const ROWS: Readonly<Record<Mode, readonly [string, string, string]>> = {
  ko: ['ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ', 'ㅋㅌㅊㅍㅠㅜㅡ'],
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  vi: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  num: ['-_./|:#()+', '', ''],
};

const KO_SHIFT: Readonly<Record<string, string>> = {
  ㅂ: 'ㅃ',
  ㅈ: 'ㅉ',
  ㄷ: 'ㄸ',
  ㄱ: 'ㄲ',
  ㅅ: 'ㅆ',
  ㅐ: 'ㅒ',
  ㅔ: 'ㅖ',
};

const shifted = (mode: Mode, ch: string): string => {
  if (mode === 'ko') return KO_SHIFT[ch] ?? ch;
  if (mode === 'en' || mode === 'vi') return ch.toUpperCase();
  return ch;
};

export const PuTextKeyboard = ({
  value,
  onChange,
  disabled = false,
  initialMode = 'en',
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  initialMode?: 'ko' | 'en';
}) => {
  const cycle = LETTERS_OF_LOCALE[activeLocale()];
  const firstLetters: Letters = initialMode === 'ko' && cycle.includes('vi') ? 'vi' : initialMode;
  const [mode, setMode] = useState<Mode>(firstLetters);
  const [letters, setLetters] = useState<Letters>(firstLetters);
  const [shiftState, setShiftState] = useState<'off' | 'once' | 'lock'>('off');
  const shift = shiftState !== 'off';
  const [first = '', second = '', third = ''] = ROWS[mode];

  const keepFocus = (event: { preventDefault: () => void }): void => {
    event.preventDefault();
  };

  const type = (ch: string): void => {
    const typed = shift ? shifted(mode, ch) : ch;
    onChange(mode === 'vi' ? typeTelex(value, typed) : typeHangul(value, typed));
    if (shiftState === 'once') setShiftState('off');
  };

  const charKey = (ch: string, extra?: string) => {
    const shown = shift ? shifted(mode, ch) : ch;
    return (
      <button
        key={ch}
        type="button"
        className={extra}
        disabled={disabled}
        aria-label={shown}
        onMouseDown={keepFocus}
        onClick={() => {
          type(ch);
        }}
      >
        {shown}
      </button>
    );
  };

  const shiftKey = (
    <button
      type="button"
      className={
        shiftState === 'lock' ? 'fn w3 is-lock' : shiftState === 'once' ? 'fn w3 is-on' : 'fn w3'
      }
      disabled={disabled || mode === 'num'}
      aria-label={shiftState === 'lock' ? t.textKeyboard.shiftLocked : t.textKeyboard.shift}
      aria-pressed={shift}
      onMouseDown={keepFocus}
      onClick={() => {
        setShiftState((state) => (state === 'off' ? 'once' : state === 'once' ? 'lock' : 'off'));
      }}
    >
      ⇧
    </button>
  );

  const backKey = (
    <button
      type="button"
      className="fn w3"
      disabled={disabled}
      aria-label={t.keypad.backspace}
      onMouseDown={keepFocus}
      onClick={() => {
        onChange(eraseHangul(value));
      }}
    >
      ←
    </button>
  );

  return (
    <div className="pu-tkbd" role="group" aria-label={t.textKeyboard.region}>
      {Array.from(DIGITS).map((ch) => charKey(ch))}
      {Array.from(first).map((ch) => charKey(ch))}
      {Array.from(second).map((ch, index) => charKey(ch, index === 0 ? 'row2' : undefined))}
      {mode === 'num' ? (
        <>
          <span className="pu-tkbd-gap" />
          {backKey}
        </>
      ) : (
        <>
          {shiftKey}
          {Array.from(third).map((ch) => charKey(ch))}
          {backKey}
        </>
      )}
      <button
        type="button"
        className="fn w3"
        disabled={disabled}
        onMouseDown={keepFocus}
        onClick={() => {
          const next =
            mode === 'num' ? letters : (cycle[(cycle.indexOf(letters) + 1) % cycle.length] ?? 'en');
          setLetters(next);
          setMode(next);
          setShiftState('off');
        }}
        aria-label={t.textKeyboard.lang}
      >
        {cycle.length > 2 ? (
          <span className="pu-tkbd-langs" aria-hidden="true">
            {cycle.map((each) => (
              <span key={each} className={each === letters ? 'is-now' : undefined}>
                {LETTERS_NAME[each]}
              </span>
            ))}
          </span>
        ) : (
          t.textKeyboard.lang
        )}
      </button>
      <button
        type="button"
        className={mode === 'num' ? 'fn w3 is-on' : 'fn w3'}
        disabled={disabled}
        aria-pressed={mode === 'num'}
        onMouseDown={keepFocus}
        onClick={() => {
          setMode(mode === 'num' ? letters : 'num');
          setShiftState('off');
        }}
      >
        {t.textKeyboard.symbols}
      </button>
      <button
        type="button"
        className="fn w10"
        disabled={disabled}
        onMouseDown={keepFocus}
        onClick={() => {
          type(' ');
        }}
      >
        {t.textKeyboard.space}
      </button>
      <button
        type="button"
        className="fn w4"
        disabled={disabled || value === ''}
        onMouseDown={keepFocus}
        onClick={() => {
          onChange('');
        }}
      >
        {t.keypad.clearAll}
      </button>
    </div>
  );
};
