import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { mergeLabelScreens } from './pop-label-hub';
import { POP_SCREENS } from './pop-screen-catalog';

const screensOf = (...codes: string[]) => POP_SCREENS.filter((each) => codes.includes(each.code));

describe('라벨 출력 탭 묶기', () => {
  it('라벨을 출력하는 다섯 화면을 첫 화면 자리의 탭 하나로 묶고 나머지 순서는 유지한다', () => {
    const merged = mergeLabelScreens(
      screensOf('P-01-01', 'P-01-02', 'P-01-03', 'P-06-01', 'P-06-02', 'P-06-03', 'P-06-04'),
    );

    expect(merged.map((each) => each.path)).toEqual([
      '/pop/stock',
      '/pop/material-lot-label',
      '/pop/material-return',
    ]);
    expect(merged[1]?.name).toBe(messages.popLabelPrint.title);
  });

  it('자재 LOT 라벨을 쓸 수 없는 단말은 출고 라벨로 연다', () => {
    const merged = mergeLabelScreens(screensOf('P-01-02', 'P-06-03', 'P-06-04'));

    expect(merged.map((each) => each.path)).toEqual(['/pop/goods-issue-qr']);
  });

  it('출고 라벨도 쓸 수 없는 단말은 직접 등록 라벨로 연다', () => {
    const merged = mergeLabelScreens(screensOf('P-06-01', 'P-06-03', 'P-06-04'));

    expect(merged.map((each) => each.path)).toEqual(['/pop/direct-lot-label']);
  });

  it('금형/설비 QR 라벨도 같은 탭에 묶는다', () => {
    const merged = mergeLabelScreens(screensOf('P-06-01', 'P-05-01', 'P-05-03'));

    expect(merged.map((each) => each.path)).toEqual(['/pop/location-label', '/pop/tool-usage']);
    expect(merged[0]?.name).toBe(messages.popLabelPrint.title);
  });

  it('쓸 수 있는 라벨 화면이 하나뿐이면 그대로 둔다', () => {
    const screens = screensOf('P-01-03', 'P-06-01');

    expect(mergeLabelScreens(screens)).toBe(screens);
  });
});
