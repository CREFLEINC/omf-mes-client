import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { popRoutes } from './pop';

const SOURCE_ROOT = resolve(process.cwd(), 'src');
const routeSource = readFileSync(join(SOURCE_ROOT, 'routes/pop.tsx'), 'utf8');
const screenDirectories = [
  ...new Set(
    [...routeSource.matchAll(/from '\.\.\/screens\/([^/]+)\/screen';/gu)].flatMap(
      ([, directory]) => (directory === undefined ? [] : [join(SOURCE_ROOT, 'screens', directory)]),
    ),
  ),
];

const sourceFiles = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/u.test(entry.name) && !/\.test\.tsx?$/u.test(entry.name) ? [path] : [];
  });

describe('POP 공개 라우트 공통 규칙', () => {
  it('통합 뒤 고정 설계 범위의 공개 화면 28개를 모두 점검한다', () => {
    /* ⚠ 화면이 늘면 이 수도 함께 고친다 — P-04-05 출하 단위 구성으로 18, P-06-01 창고 적재 위치 라벨(설계보다 앞선 화면, `docs/decisions.md` 결정 16)로 19, P-02-14 자재 불량 등록(#108 · 설계보다 앞선 화면)으로 20, P-04-06 OQC 출하검사 판정(#109 · 설계보다 앞선 화면)으로 21, P-02-15 제품 검사표 입력(#89 · 설계보다 앞선 화면)으로 22, POP 홈(#291)으로 23 이 됐다. 생산 포장 · 포장 라벨 재출력 · PQC 제품 검사를 없애 20 이다(omf-all-around#293). 제품 검사표 입력을 관리웹으로 옮겨 19 다(omf-all-around#316). P-04-07 출하 완료(피처 010 · omf-all-around#305)로 20, P-04-08 생산 LOT 분리(피처 013 · omf-all-around#303)로 21, P-01-03 반납 입고(피처 019 · omf-all-around#367)로 22, P-02-16 반납 처리(피처 020 · omf-all-around#370)로 23, P-06-02 재고 조회(사용자 결정 2026-12-02)로 24, P-06-03 직접 등록 LOT 라벨(omf-all-around#376)로 25, 출하 포장 · 재구성 라벨 · 출하 단위를 걷어 22 다(사용자 결정 2026-12-03). P-06-04 수량 변경 라벨(omf-all-around#408)로 23, POP 설정(사용자 지시 2026-12-04)으로 24, 수량 변경 라벨을 원래 라벨 화면으로 합쳐 23 이다(omf-all-around#458). P-02-17 작업 이력 · P-06-04 라벨 발행 이력(사용자 결정 2026-12-09)으로 25, P-04-09 출하 이력 · P-04-10 검사 이력(2차)으로 27, P-05-03 금형 QR 라벨 발행(사용자 지시 2026-12-11)으로 28. */
    expect(popRoutes).toHaveLength(28);
  });

  it('모든 공개 화면의 루트가 관리웹 기본 밀도 겹을 쓴다', () => {
    const missing = screenDirectories
      .map((directory) => join(directory, 'screen.tsx'))
      /* 통일 본문(`PuScreen` · #295)은 `.pu-screen` 이 같은 밀도 겹을 준다. */
      .filter((path) => {
        const source = readFileSync(path, 'utf8');
        return !source.includes('pop-ui') && !source.includes('PuScreen');
      })
      .map((path) => path.slice(SOURCE_ROOT.length + 1));

    expect(missing).toEqual([]);
  });

  it('공개 POP 화면은 DS 드롭다운을 직접 쓰지 않고 G-34 팝업을 쓴다', () => {
    const directSelectImports = screenDirectories
      .flatMap(sourceFiles)
      .filter((path) => {
        const source = readFileSync(path, 'utf8');
        const imports = source.match(/^import[\s\S]*?from '@crefle\/web-ui';/gmu) ?? [];

        return imports.some((statement) => /\bSelect\b/u.test(statement));
      })
      .map((path) => path.slice(dirname(SOURCE_ROOT).length + 1));

    expect(directSelectImports).toEqual([]);
  });
});
