import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');
const KO = join(HERE, '..', '..', '..', '..', 'packages', 'i18n', 'src', 'ko');

const filesUnder = (root: string, ext: string): string[] => {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (path.endsWith(ext)) {
        found.push(path);
      }
    }
  };
  walk(root);
  return found;
};

const kebab = (name: string) => name.replace(/[A-Z]/g, (upper) => `-${upper.toLowerCase()}`);

const usedFiles = (): string[] => {
  const names = new Set<string>();
  for (const path of [...filesUnder(SRC, '.ts'), ...filesUnder(SRC, '.tsx')]) {
    if (path.endsWith('.test.ts') || path.endsWith('.test.tsx')) continue;
    for (const match of readFileSync(path, 'utf-8').matchAll(/messages\.([a-zA-Z]+)/g)) {
      names.add(kebab(match[1]!));
    }
  }
  return [...names].map((name) => join(KO, `${name}.ts`));
};

const shownStrings = (path: string): { line: number; text: string }[] => {
  const found: { line: number; text: string }[] = [];
  readFileSync(path, 'utf-8')
    .split('\n')
    .forEach((line, index) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('*') || trimmed.startsWith('//') || trimmed.startsWith('/*')) return;
      for (const match of line.matchAll(/'([^']{2,})'|`([^`]{2,})`/g)) {
        const text = match[1] ?? match[2];
        if (text !== undefined) {
          found.push({ line: index + 1, text });
        }
      }
    });
  return found;
};

const BANNED: [string, string][] = [
  ['단말', '기기'],
  ['홀드', '보류'],
  ['미전송', '전송 대기'],
  ['ERP W/O', '자재 P/O'],
  ['공통코드', '관리자에게 문의'],
  ['기준정보', '작업자 정보 또는 관리자에게 문의'],
  ['서버', '보내다 · 등록되다'],
  ['줄', '라인'],
  ['자리', '위치'],
];

const ALLOWED = [
  '무엇이 어떻게 되었는지 한 줄로 적어 주세요.',
  '이 단말에는 반납 입고 권한이 없습니다. 관리자에게 문의해 주세요.',
  '창고가 지정되지 않은 기기입니다. 관리웹 단말 관리 메뉴에서 창고를 지정해 주세요.',
  '서버 주소',
  '서버 연결 오류',
];

describe('화면에 나가는 말', () => {
  it('만든 쪽의 말을 쓰지 않는다', () => {
    const offenders: string[] = [];

    for (const path of usedFiles()) {
      const name = path.slice(KO.length + 1);
      for (const { line, text } of shownStrings(path)) {
        if (ALLOWED.includes(text)) continue;
        for (const [word, instead] of BANNED) {
          if (text.includes(word)) {
            offenders.push(`${name}:${String(line)} [${word} → ${instead}] ${text}`);
          }
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
