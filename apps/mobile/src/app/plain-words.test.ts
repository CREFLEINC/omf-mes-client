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

/** 이 앱이 실제로 읽는 문구 파일만 본다. 관리웹과 POP 은 제 말을 따로 갖는다. */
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

/** 주석은 만든 사람의 자리다. 화면에 나가는 것만 잰다. */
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

/**
 * 만든 쪽의 말과 같은 것을 두 말로 부르는 것을 막는다.
 *
 * 화면마다 다른 말을 쓰면 작업자는 그것이 다른 것인 줄 안다. 실제로 기기와 단말, 보류와
 * 홀드, 발주와 P/O 가 갈려 있었고 파일을 하나씩 열어 보아서는 드러나지 않았다.
 *
 * 서버·공통코드·기준정보는 작업자가 확인할 길이 없는 것이라, 그것을 확인하라는 안내를
 * 받으면 할 수 있는 일이 없다.
 */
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

/** 예외는 여기에 적는다 - 적히지 않은 예외는 갈라진 것과 구별되지 않는다. */
const ALLOWED = [
  /* 전표의 품목 행이 아니라 글자 한 줄이다. 증상을 길게 적지 말라는 뜻이라 바꿀 수 없다. */
  '무엇이 어떻게 되었는지 한 줄로 적어 주세요.',
  /*
   * 반납 입고 문구 묶음(019)은 POP·PDA 가 함께 쓴다. 이 줄은 POP 만 보이는 문구(`materialReturn.pop.forbidden`)라
   * POP 용어 「단말」을 쓴다 — POP 의 다른 권한 문구(「이 단말에는 라벨 발행 권한이 없습니다」)와 같다(F-09).
   */
  '이 단말에는 반납 입고 권한이 없습니다. 관리자에게 알리세요.',
  /*
   * 설정의 서버 주소 칸(IP:포트). 관리자가 넣는 칸이고, 관리자가 부르는 이름이 이것이다. 다른 문구는
   * 「이 주소로 연결」처럼 서버라는 말 없이 쓴다.
   */
  '서버 주소',
  /* 앱바 연결 표시. 기기 망 끊김(오프라인)과 서버 무응답을 가르라는 사용자 지시(2026-12-04)라 서버를 그대로 쓴다. */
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
