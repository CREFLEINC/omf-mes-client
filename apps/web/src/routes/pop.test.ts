// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';

import { appRouter } from './index';
import { POP_LEGACY_REDIRECTS, popRoutes } from './pop';

describe('POP 라우트 분리', () => {
  it('관리웹 라우터에 POP 경로가 하나도 없다', () => {
    const topLevelPaths = appRouter.routes.map((route) => route.path);

    expect(popRoutes.length).toBeGreaterThan(0);
    for (const { path } of popRoutes) {
      expect(topLevelPaths).not.toContain(path);
    }
  });

  it('관리웹 라우터에 `/pop`으로 시작하는 주소가 없다', () => {
    for (const route of appRouter.routes) {
      expect(route.path ?? '').not.toMatch(/^\/pop(\/|$)/);
    }
  });

  it('진입 주소(홈)가 서 있고, 옛 사번 입력 주소는 홈으로 넘긴다', () => {
    expect(popRoutes.map(({ path }) => path)).toContain('/pop/home');
    expect(POP_LEGACY_REDIRECTS['/pop/worker-assignment']).toBe('/pop/home');
  });

  it('P-01-01 자재LOT 등록·라벨 발행 주소가 서 있다', () => {
    expect(popRoutes.map(({ path }) => path)).toContain('/pop/material-lot-label');
  });

  it('US1-6 P-01-03 반납 입고 주소가 서 있다', () => {
    expect(popRoutes.map(({ path }) => path)).toContain('/pop/material-return');
  });

  it('P-04-03 재작업 실적 등록 주소가 서 있다', () => {
    expect(popRoutes.map(({ path }) => path)).toContain('/pop/rework-results');
  });

  it('없앤 출하 포장 · 라벨 · 재구성 라벨 · 출하 단위 주소는 없다', () => {
    const paths = popRoutes.map(({ path }) => path);

    expect(paths).not.toContain('/pop/packing');
    expect(paths).not.toContain('/pop/shipping-label');
    expect(paths).not.toContain('/pop/repack-label-issue');
    expect(paths).not.toContain('/pop/shipping-units');
  });

  it('P-04-07 출하 완료 주소가 서 있다', () => {
    expect(popRoutes.map(({ path }) => path)).toContain('/pop/shipment-complete');
  });

  it('없앤 생산 포장 · 포장 라벨 재출력 · PQC 제품 검사 주소는 없다(omf-all-around#293)', () => {
    const paths = popRoutes.map(({ path }) => path);

    expect(paths).not.toContain('/pop/packing-work');
    expect(paths).not.toContain('/pop/packing-label-reprint');
    expect(paths).not.toContain('/pop/pqc-inspection');
  });

  it('P-02-04 통합 주소만 남고 폐지된 P-02-05·06·07 독립 주소는 없다', () => {
    const paths = popRoutes.map(({ path }) => path);

    expect(paths).toContain('/pop/production-result');
    expect(paths).not.toContain('/pop/tag-issue');
    expect(paths).not.toContain('/pop/lot-complete');
    expect(paths).not.toContain('/pop/lot-label');
  });

  it('POP 경로는 `/pop`으로 시작한다 — 관리웹 셸 주소와 섞이지 않는다', () => {
    for (const { path } of popRoutes) {
      expect(path).toMatch(/^\/pop\//);
    }
  });
});
