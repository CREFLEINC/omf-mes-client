import { describe, expect, it, vi } from 'vitest';

import {
  EVERY_PAGE_LIMIT,
  PAGES_TOGETHER,
  isTotalCapped,
  readEveryPage,
  readPagesTogether,
} from './every-page';

const pagesOf = (total: number, size: number) =>
  vi.fn((page: number) => {
    const start = (page - 1) * size;
    const count = Math.max(0, Math.min(size, total - start));

    return Promise.resolve({
      items: Array.from({ length: count }, (_, index) => start + index),
      page: { total },
    });
  });

describe('readEveryPage — 목록을 끝까지 읽되 끝없이 읽지는 않는다', () => {
  it('전체 건수에 닿을 때까지 쪽을 차례로 읽는다', async () => {
    const read = pagesOf(450, 200);

    const result = await readEveryPage(read);

    expect(read.mock.calls.map(([page]) => page)).toEqual([1, 2, 3]);
    expect(result.rows).toHaveLength(450);
    expect(result).toMatchObject({ total: 450, complete: true });
  });

  it('한 쪽으로 끝나면 한 번만 묻는다', async () => {
    const read = pagesOf(3, 200);

    await readEveryPage(read);

    expect(read).toHaveBeenCalledTimes(1);
  });

  it('서버가 세다 멈춘 건수만큼 읽었으면 다 읽은 것으로 보지 않는다', async () => {
    const result = await readEveryPage(() =>
      Promise.resolve({ items: [1, 2], page: { total: 2, totalCapped: true } }),
    );

    expect(result).toEqual({ rows: [1, 2], total: 2, complete: false });
  });

  it('빈 목록은 한 번 묻고 다 읽은 것으로 본다', async () => {
    const result = await readEveryPage(pagesOf(0, 200));

    expect(result).toEqual({ rows: [], total: 0, complete: true });
  });

  it('서버가 전체 건수보다 일찍 빈 쪽을 주면 멈추고 덜 읽었다고 알린다', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce({ items: [1, 2], page: { total: 10 } })
      .mockResolvedValueOnce({ items: [], page: { total: 10 } });

    const result = await readEveryPage(read);

    expect(read).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ total: 10, complete: false });
  });

  it(`${String(EVERY_PAGE_LIMIT)}쪽을 넘기지 않고, 넘치면 덜 읽었다고 알린다`, async () => {
    const read = pagesOf(1_000_000, 200);

    const result = await readEveryPage(read);

    expect(read).toHaveBeenCalledTimes(EVERY_PAGE_LIMIT);
    expect(result.rows).toHaveLength(EVERY_PAGE_LIMIT * 200);
    expect(result.complete).toBe(false);
  });

  it('전체 건수가 계속 늘어나는 고장 난 응답에도 멈춘다', async () => {
    let asked = 0;
    const read = vi.fn(() => {
      asked += 1;

      return Promise.resolve({ items: [asked], page: { total: asked + 1 } });
    });

    await readEveryPage(read, 7);

    expect(read).toHaveBeenCalledTimes(7);
  });

  it('읽다가 실패하면 그 오류를 그대로 올린다', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce({ items: [1], page: { total: 5 } })
      .mockRejectedValueOnce(new Error('offline'));

    await expect(readEveryPage(read)).rejects.toThrow('offline');
  });
});

describe('isTotalCapped', () => {
  it('서버가 세기를 멈췄다고 알린 쪽 정보만 가려낸다', () => {
    expect(isTotalCapped({ total: 1000, totalCapped: true })).toBe(true);
    expect(isTotalCapped({ total: 1000 })).toBe(false);
  });
});

describe('readPagesTogether', () => {
  it('첫 쪽 뒤로는 여러 쪽을 함께 읽고, 답이 온 순서와 상관없이 쪽 순서로 돌려준다', async () => {
    const pages = pagesOf(2100, 200);
    let running = 0;
    let most = 0;
    const read = vi.fn(async (page: number) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, page % 2 === 0 ? 4 : 0));
      running -= 1;

      return pages(page);
    });

    const result = await readPagesTogether(read);

    expect(read).toHaveBeenCalledTimes(11);
    expect(most).toBe(PAGES_TOGETHER);
    expect(result.rows).toEqual(Array.from({ length: 2100 }, (_, index) => index));
    expect(result.complete).toBe(true);
  });

  it('50쪽이 넘어도 끝까지 읽는다', async () => {
    const result = await readPagesTogether(pagesOf(10_749, 200));

    expect(result.rows).toHaveLength(10_749);
    expect(result.complete).toBe(true);
  });

  it('빈 목록이면 한 번만 묻는다', async () => {
    const read = pagesOf(0, 200);

    expect((await readPagesTogether(read)).rows).toEqual([]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('한 쪽이라도 실패하면 실패로 알린다', async () => {
    const pages = pagesOf(1000, 200);

    await expect(
      readPagesTogether((page) => (page === 3 ? Promise.reject(new Error('끊김')) : pages(page))),
    ).rejects.toThrow('끊김');
  });
});
