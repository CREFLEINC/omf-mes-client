import { describe, expect, it } from 'vitest';

import { createApiClient } from './client';
import { getItem } from './item-batch';

const setup = (respond?: () => Response) => {
  const urls: URL[] = [];
  const { client } = createApiClient({
    baseUrl: 'http://api.test',
    fetch: (request) => {
      const url = new URL(request.url);
      urls.push(url);
      const ids = (url.searchParams.get('itemIds') ?? '').split(',').filter(Boolean).map(Number);
      const codes = (url.searchParams.get('itemCodes') ?? '').split(',').filter(Boolean);
      const items = [...new Set([...ids, ...codes.map((code) => Number(code.slice(2)))])]
        .filter((itemId) => itemId < 900)
        .map((itemId) => ({
          itemId,
          itemCode: `C-${String(itemId)}`,
          itemName: `품목 ${String(itemId)}`,
          itemSpec: `규격 ${String(itemId)}`,
        }));
      return Promise.resolve(respond?.() ?? Response.json({ items }));
    },
  });
  return { client, urls };
};

describe('getItem', () => {
  it('같은 순간에 찾는 품목은 번호와 코드를 섞어도 요청 하나로 받는다', async () => {
    const { client, urls } = setup();

    const results = await Promise.all([1, 'C-2', 1].map((key) => getItem(client, key)));

    expect(results.map((result) => result.data?.item.erpSpec)).toEqual([
      '규격 1',
      '규격 2',
      '규격 1',
    ]);
    expect(urls.map((url) => [...url.searchParams])).toEqual([
      [
        ['itemIds', '1'],
        ['itemCodes', 'C-2'],
      ],
    ]);
    await getItem(client, 3);
    expect(urls).toHaveLength(2);
  });

  it('100가지를 넘으면 나눠 묻는다', async () => {
    const { client, urls } = setup();

    const results = await Promise.all(
      Array.from({ length: 101 }, (_, index) => getItem(client, index + 1)),
    );

    expect(results.map((result) => result.data?.item.itemId)).toEqual(
      Array.from({ length: 101 }, (_, index) => index + 1),
    );
    expect(urls.map((url) => url.searchParams.get('itemIds')?.split(',').length)).toEqual([100, 1]);
  });

  it('없는 품목만 404 이고, 요청이 실패하면 모두 그 실패를 받는다', async () => {
    const missing = setup();
    const [found, absent] = await Promise.all([
      getItem(missing.client, 1),
      getItem(missing.client, 999),
    ]);
    expect([found.response.status, absent.response.status, absent.data]).toEqual([
      200,
      404,
      undefined,
    ]);

    const broken = setup(() => Response.json({ message: '오류' }, { status: 500 }));
    const failed = await Promise.all([getItem(broken.client, 1), getItem(broken.client, 2)]);
    expect(failed.map((result) => [result.response.status, result.error])).toEqual([
      [500, { message: '오류' }],
      [500, { message: '오류' }],
    ]);
  });
});
