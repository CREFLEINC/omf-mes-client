// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  appendFlowDiag,
  formatFlowDiag,
  isPlanReached,
  lotExcessQty,
  resultsGoodQty,
} from './close-guard';

describe('resultsGoodQty', () => {
  it('정정 체인의 끝만 담긴 목록의 양품을 더한다', () => {
    expect(resultsGoodQty({ items: [{ goodQty: 1000 }, { goodQty: 0 }], truncated: false })).toBe(
      1000,
    );
  });

  it('못 받았거나 한 쪽을 넘겼으면 모른다 — 일부만 더한 값을 내지 않는다', () => {
    expect(resultsGoodQty(undefined)).toBeNull();
    expect(resultsGoodQty({ items: [{ goodQty: 200 }], truncated: true })).toBeNull();
  });
});

describe('isPlanReached', () => {
  it('서버 판정이 정상·초과면 이르렀다', () => {
    expect(isPlanReached({ judgment: 'NORMAL', orderQty: 1000, resultsGood: null })).toBe(true);
    expect(isPlanReached({ judgment: 'OVER', orderQty: 1000, resultsGood: null })).toBe(true);
  });

  it('서버 판정이 낡아 미달로 남아도 실적 합이 지시 수량 이상이면 이르렀다', () => {
    expect(isPlanReached({ judgment: 'UNDER', orderQty: 1000, resultsGood: 1000 })).toBe(true);
    expect(isPlanReached({ judgment: undefined, orderQty: 1000, resultsGood: 1005 })).toBe(true);
  });

  it('둘 다 미달이거나 모르면 이르지 않았다 — 마지막 LOT 이 덜 들어간 경우', () => {
    expect(isPlanReached({ judgment: 'UNDER', orderQty: 1000, resultsGood: 990 })).toBe(false);
    expect(isPlanReached({ judgment: 'UNDER', orderQty: 1000, resultsGood: null })).toBe(false);
    expect(isPlanReached({ judgment: null, orderQty: undefined, resultsGood: 1000 })).toBe(false);
  });
});

describe('lotExcessQty', () => {
  it('LOT 기준 수량보다 많이 친 만큼을 낸다', () => {
    expect(lotExcessQty(1000, 200)).toBe(800);
    expect(lotExcessQty(205, 200)).toBe(5);
  });

  it('넘지 않았거나 모르면 null', () => {
    expect(lotExcessQty(200, 200)).toBeNull();
    expect(lotExcessQty(180, 200)).toBeNull();
    expect(lotExcessQty(null, 200)).toBeNull();
    expect(lotExcessQty(300, undefined)).toBeNull();
    expect(lotExcessQty(300, 0)).toBeNull();
  });
});

describe('진단 기록', () => {
  afterEach(() => {
    globalThis.localStorage.clear();
    Reflect.deleteProperty(window, 'pop');
  });

  const facts = {
    workOrderId: 20,
    lotId: 77,
    statusCode: 'IN_PROGRESS',
    orderQty: 1000,
    serverGoodQty: 1000,
    judgment: 'NORMAL',
    resultsGood: null,
    step: 'input',
    closeMode: true,
    closeEarly: false,
  };

  it('이름=값 을 늘어놓고 모르는 값은 - 로 적는다', () => {
    expect(formatFlowDiag(facts)).toBe(
      'production-flow workOrderId=20 lotId=77 statusCode=IN_PROGRESS orderQty=1000 serverGoodQty=1000 judgment=NORMAL resultsGood=- step=input closeMode=true closeEarly=false',
    );
  });

  it('셸이 있으면 단말 파일로 보낸다', () => {
    const append = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window, 'pop', { configurable: true, value: { diag: { append } } });

    appendFlowDiag('production-flow a=1', new Date('2026-12-08T06:20:19.000Z'));

    expect(append).toHaveBeenCalledWith('2026-12-08T06:20:19.000Z production-flow a=1');
    expect(globalThis.localStorage.getItem('pop.production-flow.diag')).toBeNull();
  });

  it('셸이 없으면(브라우저 · 옛 설치본) 단말 저장소에 최근 50줄만 남긴다', () => {
    for (let index = 0; index < 55; index += 1) {
      appendFlowDiag(`line ${String(index)}`, new Date('2026-12-08T00:00:00.000Z'));
    }

    const kept = JSON.parse(
      globalThis.localStorage.getItem('pop.production-flow.diag') ?? '[]',
    ) as string[];
    expect(kept).toHaveLength(50);
    expect(kept[0]).toBe('2026-12-08T00:00:00.000Z line 5');
    expect(kept.at(-1)).toBe('2026-12-08T00:00:00.000Z line 54');
  });
});
