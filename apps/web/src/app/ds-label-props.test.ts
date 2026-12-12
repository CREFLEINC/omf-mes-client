import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

const WEB_SRC = resolve(process.cwd(), 'src');

const POP_SCREENS = [
  'downtime-register',
  'goods-issue-qr',
  'material-input-scan',
  'pop-material-lot-label',
  'production-result',
  'rework-result-register',
  'running-change',
  'tool-usage',
  'work-hold-register',
  'work-start',
  'pop-home',
] as const;

const RULES = [
  { tag: 'Breadcrumb', prop: 'aria-label' },
  { tag: 'SearchInput', prop: 'clearLabel' },
  { tag: 'AlertBanner', prop: 'dismissLabel', onlyWith: 'onDismiss' },
] as const;

const HANGUL = /[가-힣]/;

const isPopScreen = (rel: string): boolean => {
  const parts = rel.split(sep);

  return parts[0] === 'screens' && POP_SCREENS.some((name) => name === parts[1]);
};

const isTarget = (rel: string): boolean =>
  rel.endsWith('.tsx') &&
  !rel.endsWith('.test.tsx') &&
  !rel.split(sep).includes('ds-candidates') &&
  !isPopScreen(rel);

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);

    return statSync(full).isDirectory() ? walk(full) : [full];
  });

const TARGETS = walk(WEB_SRC)
  .map((full) => relative(WEB_SRC, full))
  .filter(isTarget)
  .sort();

const openingTags = (source: string, tag: string): string[] => {
  const found: string[] = [];
  const pattern = new RegExp(`<${tag}(?=[\\s/>])`, 'g');
  let match = pattern.exec(source);

  while (match !== null) {
    let index = match.index + match[0].length;
    let depth = 0;

    while (index < source.length) {
      const char = source[index];

      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
      else if (depth === 0 && char === '>') break;

      index += 1;
    }

    found.push(source.slice(match.index, index + 1));
    match = pattern.exec(source);
  }

  return found;
};

const hasProp = (openingTag: string, prop: string): boolean =>
  new RegExp(`(?<![\\w-])${prop}=`).test(openingTag);

const propValue = (openingTag: string, prop: string): string => {
  const match = new RegExp(`(?<![\\w-])${prop}=(\\{[^}]*\\}|"[^"]*")`).exec(openingTag);

  return match?.[1] ?? '';
};

interface Offence {
  file: string;
  tag: string;
  prop: string;
}

const offences = (predicate: (openingTag: string, prop: string) => boolean): Offence[] =>
  TARGETS.flatMap((rel) => {
    const source = readFileSync(join(WEB_SRC, rel), 'utf8');

    return RULES.flatMap(({ tag, prop, ...rest }) => {
      const onlyWith = 'onlyWith' in rest ? rest.onlyWith : undefined;

      return openingTags(source, tag)
        .filter((openingTag) => onlyWith === undefined || hasProp(openingTag, onlyWith))
        .filter((openingTag) => predicate(openingTag, prop))
        .map(() => ({ file: rel, tag, prop }));
    });
  });

describe('디자인 시스템 부품의 한국어 기본값', () => {
  it('훑을 화면 파일이 있다', () => {
    expect(TARGETS.length).toBeGreaterThan(100);
  });

  it('관리웹의 모든 자리가 이름 프롭을 넘긴다', () => {
    expect(offences((openingTag, prop) => !hasProp(openingTag, prop))).toEqual([]);
  });

  it('넘기는 이름을 화면에 한국어로 적지 않는다', () => {
    expect(offences((openingTag, prop) => HANGUL.test(propValue(openingTag, prop)))).toEqual([]);
  });

  it('셸의 알림 영역이 이름 프롭을 넘긴다', () => {
    const source = readFileSync(join(WEB_SRC, 'app', 'providers.tsx'), 'utf8');
    const [openingTag = ''] = openingTags(source, 'ToastProvider');

    expect(hasProp(openingTag, 'label')).toBe(true);
    expect(HANGUL.test(propValue(openingTag, 'label'))).toBe(false);
  });
});
