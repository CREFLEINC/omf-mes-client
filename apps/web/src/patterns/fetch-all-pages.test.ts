import { describe, expect, it, vi } from 'vitest';

import {
  fetchAllPages,
  fetchNewestPages,
  MAX_PAGES,
  PAGE_SIZE,
  type PagedResponse,
} from './fetch-all-pages';

const server = (total: number, serverSize?: number) => {
  const calls: { page: number; size: number }[] = [];

  const fetchPage = (page: number, size: number): Promise<PagedResponse<number>> => {
    calls.push({ page, size });

    const applied = serverSize ?? size;
    const from = (page - 1) * applied;
    const items = Array.from(
      { length: Math.max(0, Math.min(applied, total - from)) },
      (_, i) => from + i,
    );

    return Promise.resolve({ items, page: { page, size: applied, total } });
  };

  return { calls, fetchPage };
};

describe('fetchAllPages', () => {
  it('한 쪽에 다 들어가면 한 번만 부른다', async () => {
    const { calls, fetchPage } = server(30);

    const result = await fetchAllPages(fetchPage);

    expect(result.items).toHaveLength(30);
    expect(calls).toHaveLength(1);
    expect(result.truncated).toBe(false);
  });

  it('여러 쪽이면 끝까지 받는다', async () => {
    const { calls, fetchPage } = server(936);

    const result = await fetchAllPages(fetchPage);

    expect(result.items).toHaveLength(936);
    expect(calls.map((call) => call.page)).toEqual([1, 2, 3, 4, 5]);
    expect(result.truncated).toBe(false);
  });

  it('요청하는 쪽 크기는 서버 상한과 같다', async () => {
    const { calls, fetchPage } = server(500);

    await fetchAllPages(fetchPage);

    expect(calls.every((call) => call.size === PAGE_SIZE)).toBe(true);
  });

  it('서버가 쪽 크기를 낮춰 적용해도 끝까지 받는다', async () => {
    const { calls, fetchPage } = server(300, 100);

    const result = await fetchAllPages(fetchPage);

    expect(result.items).toHaveLength(300);
    expect(calls.length).toBeGreaterThan(1);
    expect(result.truncated).toBe(false);
  });

  it('총계가 터무니없이 크면 쪽 수 상한에서 멈추고 잘림으로 알린다', async () => {
    const { calls, fetchPage } = server(1_000_000);

    const result = await fetchAllPages(fetchPage);

    expect(calls).toHaveLength(MAX_PAGES);
    expect(result.truncated).toBe(true);
  });

  it('빈 쪽이 오면 멈춘다', async () => {
    const fetchPage = vi
      .fn<(page: number, size: number) => Promise<PagedResponse<number>>>()
      .mockResolvedValueOnce({ items: [1, 2], page: { page: 1, size: 200, total: 999 } })
      .mockResolvedValue({ items: [], page: { page: 2, size: 200, total: 999 } });

    const result = await fetchAllPages(fetchPage);

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(result.items).toEqual([1, 2]);
    expect(result.truncated).toBe(true);
  });

  it('요청한 쪽과 다른 쪽이 오면 멈춘다', async () => {
    const fetchPage = vi
      .fn<(page: number, size: number) => Promise<PagedResponse<number>>>()
      .mockResolvedValueOnce({ items: [1, 2], page: { page: 1, size: 200, total: 999 } })
      .mockResolvedValue({ items: [1, 2], page: { page: 1, size: 200, total: 999 } });

    const result = await fetchAllPages(fetchPage);

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(result.items).toEqual([1, 2]);
    expect(result.truncated).toBe(true);
  });

  it('돌려주는 쪽 정보는 첫 쪽의 것이다 — 총계가 잘림 판정의 잣대다', async () => {
    const { fetchPage } = server(500);

    const result = await fetchAllPages(fetchPage);

    expect(result.page).toEqual({ page: 1, size: PAGE_SIZE, total: 500 });
  });

  it('쪽 크기와 상한을 부르는 쪽이 정할 수 있다', async () => {
    const { calls, fetchPage } = server(1_000);

    const result = await fetchAllPages(fetchPage, { size: 50, maxPages: 3 });

    expect(calls.map((call) => call.size)).toEqual([50, 50, 50]);
    expect(result.items).toHaveLength(150);
    expect(result.truncated).toBe(true);
  });
});

describe('fetchNewestPages', () => {
  const LIMIT = PAGE_SIZE * MAX_PAGES;
  const self = (item: number): number => item;

  it('상한 안이면 앞쪽부터 끝까지 받는다', async () => {
    const { calls, fetchPage } = server(936);

    const result = await fetchNewestPages(fetchPage, self);

    expect(result.items).toHaveLength(936);
    expect(calls.map((call) => call.page)).toEqual([1, 2, 3, 4, 5]);
    expect(result.truncated).toBe(false);
  });

  it('상한과 같으면 앞쪽부터 받고 잘렸다고 하지 않는다', async () => {
    const { calls, fetchPage } = server(LIMIT);

    const result = await fetchNewestPages(fetchPage, self);

    expect(result.items).toHaveLength(LIMIT);
    expect(calls.map((call) => call.page)).toEqual(
      Array.from({ length: MAX_PAGES }, (_, index) => index + 1),
    );
    expect(result.truncated).toBe(false);
  });

  it('상한을 넘으면 마지막 쪽부터 거꾸로 받아 가장 뒤의 것만 남긴다', async () => {
    const { calls, fetchPage } = server(LIMIT + 100);

    const result = await fetchNewestPages(fetchPage, self);

    expect(calls.map((call) => call.page)).toEqual([
      1,
      ...Array.from({ length: MAX_PAGES }, (_, index) => MAX_PAGES + 1 - index),
    ]);
    expect(result.items).toHaveLength(LIMIT);
    expect(result.items[0]).toBe(100);
    expect(result.items.at(-1)).toBe(LIMIT + 99);
    expect(result.items).toEqual([...result.items].sort((left, right) => left - right));
    expect(result.truncated).toBe(true);
  });

  it('마지막 쪽이 덜 찼으면 한 쪽을 더 받아 상한을 채운다', async () => {
    const { calls, fetchPage } = server(LIMIT + 300);

    const result = await fetchNewestPages(fetchPage, self);

    expect(calls.map((call) => call.page)).toEqual([
      1,
      ...Array.from({ length: MAX_PAGES + 1 }, (_, index) => MAX_PAGES + 2 - index),
    ]);
    expect(result.items).toHaveLength(LIMIT);
    expect(result.items[0]).toBe(300);
    expect(result.items.at(-1)).toBe(LIMIT + 299);
  });

  it('받는 사이 줄이 밀려 같은 것이 두 번 와도 한 번만 남긴다', async () => {
    const shifted: Record<number, number[]> = { 1: [0, 1], 4: [6], 3: [5, 6], 2: [3, 4] };
    const asked: number[] = [];
    const fetchPage = (page: number): Promise<PagedResponse<number>> => {
      asked.push(page);

      return Promise.resolve({ items: shifted[page] ?? [], page: { page, size: 2, total: 7 } });
    };

    const result = await fetchNewestPages(fetchPage, self, { size: 2, maxPages: 2 });

    expect(asked).toEqual([1, 4, 3, 2]);
    expect(result.items).toEqual([3, 4, 5, 6]);
    expect(result.truncated).toBe(true);
  });

  it('서버가 쪽 크기를 낮춰 적용하면 그 크기로 마지막 쪽을 센다', async () => {
    const { calls, fetchPage } = server(3000, 100);

    const result = await fetchNewestPages(fetchPage, self);

    expect(calls[1]?.page).toBe(30);
    expect(result.items).toHaveLength(100 * MAX_PAGES);
    expect(result.items.at(-1)).toBe(2999);
    expect(result.truncated).toBe(true);
  });
});
