import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { POP_LEGACY_REDIRECTS, popRoutes } from './pop';
import {
  POP_ENTRY_SCREEN_PATH,
  POP_HOME_PATH,
  POP_SCREENS,
  POP_SETTINGS_PATH,
} from '../patterns/pop-screen-catalog';

describe('POP 화면 이름표', () => {
  it('진입 화면·홈을 뺀 POP 라우트를 하나도 빠뜨리지 않는다', () => {
    const routed = popRoutes
      .map((route) => route.path)
      .filter(
        (path) =>
          path !== POP_ENTRY_SCREEN_PATH && path !== POP_HOME_PATH && path !== POP_SETTINGS_PATH,
      )
      .filter((path) => path === undefined || !(path in POP_LEGACY_REDIRECTS))
      .sort();
    const listed = POP_SCREENS.map((screen) => screen.path).sort();

    expect(listed).toEqual(routed);
  });

  it('P-04-01 · P-04-04 · P-04-05 는 화면 이동 후보에도 라우트에도 없다', () => {
    const routed = new Set(popRoutes.map((route) => route.path));
    const listed = POP_SCREENS.map((screen) => screen.code);

    for (const path of ['/pop/packing', '/pop/repack-label-issue', '/pop/shipping-units']) {
      expect(routed.has(path)).toBe(false);
    }
    expect(listed).not.toContain('P-04-01');
    expect(listed).not.toContain('P-04-04');
    expect(listed).not.toContain('P-04-05');
  });

  it('라우트 표에 없는 주소를 담지 않는다', () => {
    const routed = new Set(popRoutes.map((route) => route.path));

    for (const { path } of POP_SCREENS) expect(routed.has(path)).toBe(true);
  });

  it('진입 화면은 담지 않는다', () => {
    expect(popRoutes.map((route) => route.path)).toContain(POP_ENTRY_SCREEN_PATH);
    expect(POP_SCREENS.map((screen) => screen.path)).not.toContain(POP_ENTRY_SCREEN_PATH);
  });

  it('긴급 작업지시는 화면 목록에 없고, 옛 주소는 작업지시 목록 「긴급」 보기로 보낸다', () => {
    expect(POP_SCREENS.map((screen) => screen.code)).not.toContain('P-02-12');
    expect(POP_LEGACY_REDIRECTS['/pop/emergency-work-orders']).toBe(
      '/pop/work-start?type=emergency',
    );
    expect(popRoutes.map((route) => route.path)).toContain('/pop/emergency-work-orders');
  });

  it('화면 코드가 서로 겹치지 않는다', () => {
    const codes = POP_SCREENS.map((screen) => screen.code);

    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).not.toBe('');
  });

  it('작업지시 목록(P-02-01)의 이름이 그 화면 머리줄 제목과 같다', () => {
    const workStart = POP_SCREENS.find((screen) => screen.code === 'P-02-01');

    expect(workStart?.name).toBe(messages.workStart.title);
    expect(workStart?.name).toBe('작업지시 목록');
  });

  it('출하 완료(P-04-07)는 출하 묶음이고 이름이 그 화면 머리줄 제목과 같다', () => {
    const complete = POP_SCREENS.find((screen) => screen.code === 'P-04-07');

    expect(complete).toMatchObject({
      path: '/pop/shipment-complete',
      group: 'shipping',
      countKey: 'shipmentCompletion',
    });
    expect(complete?.name).toBe(messages.popShipmentComplete.title);
  });

  it('T023 생산 LOT 분리(P-04-08)는 창고 묶음이고 남은 작업 수 키가 없으며 이름이 머리줄 제목과 같다', () => {
    const split = POP_SCREENS.find((screen) => screen.code === 'P-04-08');

    expect(split).toMatchObject({ path: '/pop/product-lot-split', group: 'warehouse' });
    expect(split?.countKey).toBeUndefined();
    expect(split?.name).toBe(messages.productLotSplit.title);
  });
  it('US1-6 반납 입고(P-01-03)는 창고 묶음 P-01-02 바로 뒤이고 이름이 머리줄 제목과 같다', () => {
    const codes = POP_SCREENS.map((screen) => screen.code);
    const returnScreen = POP_SCREENS.find((screen) => screen.code === 'P-01-03');

    expect(returnScreen).toMatchObject({ path: '/pop/material-return', group: 'warehouse' });
    expect(returnScreen?.countKey).toBeUndefined();
    expect(codes.indexOf('P-01-03')).toBe(codes.indexOf('P-01-02') + 1);
    expect(returnScreen?.name).toBe(messages.materialReturn.title);
    expect(returnScreen?.name).toBe('반납 입고');
  });

  it('창고 묶음은 재고 조회(P-06-02), 출고 요청(P-06-05) 순서로 시작한다', () => {
    const codes = POP_SCREENS.filter((screen) => screen.group === 'warehouse').map(
      (screen) => screen.code,
    );

    expect(codes.slice(0, 2)).toEqual(['P-06-02', 'P-06-05']);
  });

  it('직접 등록 LOT 라벨(P-06-03)은 창고 묶음 P-06-01 바로 뒤이고 이름이 머리줄 제목과 같다', () => {
    const codes = POP_SCREENS.map((screen) => screen.code);
    const direct = POP_SCREENS.find((screen) => screen.code === 'P-06-03');

    expect(direct).toMatchObject({ path: '/pop/direct-lot-label', group: 'warehouse' });
    expect(direct?.countKey).toBeUndefined();
    expect(codes.indexOf('P-06-03')).toBe(codes.indexOf('P-06-01') + 1);
    expect(direct?.name).toBe(messages.popDirectLotLabel.title);
  });
});
