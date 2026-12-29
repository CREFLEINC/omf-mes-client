import { describe, expect, it } from 'vitest';

import {
  readWorkOrderCloseEntry,
  withoutWorkOrderCloseEntry,
  workOrderCloseEntryHref,
} from './entry';

const paramsOf = (href: string): URLSearchParams => new URLSearchParams(href.split('?')[1] ?? '');

describe('W/O 마감 진입 주소', () => {
  it('W/O와 계획일, 품목코드를 주소에 담고 그대로 읽는다', () => {
    const href = workOrderCloseEntryHref({
      workOrderId: 701,
      plannedStartAt: new Date(2026, 7, 23, 9, 30).toISOString(),
      itemCode: ' SYN-ITEM-01 ',
    });

    expect(href.startsWith('/production/work-order-close?')).toBe(true);
    expect(readWorkOrderCloseEntry(paramsOf(href))).toEqual({
      workOrderId: 701,
      filters: {
        productionOrderId: '',
        itemQ: 'SYN-ITEM-01',
        plannedStartFrom: '2026-08-23',
        plannedStartTo: '2026-08-23',
        statusCode: 'IN_PROGRESS,SUSPENDED,CLOSED',
        judgmentCode: '',
        needsCheckOnly: false,
      },
    });
  });

  it('계획일과 품목코드를 모르면 W/O만 담는다', () => {
    const href = workOrderCloseEntryHref({ workOrderId: 701, itemCode: '' });

    expect(paramsOf(href).toString()).toBe('workOrderId=701');
    expect(readWorkOrderCloseEntry(paramsOf(href))?.filters).toMatchObject({
      itemQ: '',
      plannedStartFrom: '',
      plannedStartTo: '',
    });
  });

  it('W/O 값이 없거나 숫자가 아니면 진입으로 보지 않는다', () => {
    expect(readWorkOrderCloseEntry(new URLSearchParams(''))).toBeNull();
    expect(readWorkOrderCloseEntry(new URLSearchParams('workOrderId=abc'))).toBeNull();
    expect(readWorkOrderCloseEntry(new URLSearchParams('workOrderId=0'))).toBeNull();
  });

  it('쓸 수 없는 날짜는 조건에 넣지 않는다', () => {
    const entry = readWorkOrderCloseEntry(new URLSearchParams('workOrderId=701&day=2026-8-3'));

    expect(entry?.filters.plannedStartFrom).toBe('');
    expect(entry?.filters.plannedStartTo).toBe('');
  });

  it('진입 값만 지우고 다른 주소 값은 남긴다', () => {
    const next = withoutWorkOrderCloseEntry(
      new URLSearchParams('workOrderId=701&day=2026-08-23&item=SYN-ITEM-01&keep=1'),
    );

    expect(next.toString()).toBe('keep=1');
  });
});
