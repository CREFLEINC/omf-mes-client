import { describe, expect, it } from 'vitest';

import { homeScreens, visibleScreens } from './home-menu';

const pathsAt = (warehouse: { typeCode?: string } | null | undefined): string[] =>
  visibleScreens(warehouse).map((screen) => screen.to);

const COMMON = ['/stock-transfer', '/location-move', '/stock-inquiry', '/physical-count'];

describe('이 기기 창고에서 쓰는 작업만 홈에 둔다', () => {
  it('자재 창고', () => {
    expect(pathsAt({ typeCode: 'MATERIAL' })).toEqual([
      '/inbound-receipt',
      '/putaway',
      '/material-picking',
      '/material-issue',
      ...COMMON,
    ]);
  });

  it('생산 창고', () => {
    expect(pathsAt({ typeCode: 'PRODUCTION' })).toEqual([
      '/shopfloor-receipt',
      '/putaway',
      '/production-issue',
      '/material-input',
      '/material-return',
      ...COMMON,
    ]);
  });

  it('제품 창고', () => {
    expect(pathsAt({ typeCode: 'PRODUCT' })).toEqual([
      '/product-receipt',
      '/product-picking',
      ...COMMON,
    ]);
  });

  it.each(['REWORK', 'GENERAL'])(
    '전용 작업이 없는 %s 창고는 생산 창고 전용 작업만 빼고 모두 둔다',
    (typeCode) => {
      expect(pathsAt({ typeCode })).toEqual(
        homeScreens
          .map((screen) => screen.to)
          .filter((path) => path !== '/production-issue' && path !== '/material-input'),
      );
    },
  );

  it('창고 유형을 아직 모르면 모두 둔다', () => {
    const every = homeScreens.map((screen) => screen.to);

    expect(pathsAt(undefined)).toEqual(every);
    expect(pathsAt({})).toEqual(every);
  });

  it('창고가 지정되지 않은 기기는 창고가 있어야 하는 위치 이동만 뺀다', () => {
    expect(pathsAt(null)).toEqual(
      homeScreens.map((screen) => screen.to).filter((path) => path !== '/location-move'),
    );
  });
});
