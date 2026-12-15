import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it } from 'vitest';

import { withViMasterNames } from './vi-master-names';

const get = (path: string) => new Request(`http://api.test${path}`);
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { ETag: '"1"' } });

describe('withViMasterNames', () => {
  afterEach(() => setLocale('ko'));

  it('베트남어 화면에서 비어 있는 코드값 nameVi 만 채우고 codeName 은 그대로 둔다', async () => {
    setLocale('vi');
    const response = await withViMasterNames(
      get('/mdm/code-values?codeGroupCode=APP_USER_STATUS'),
      json({
        items: [
          { code: 'EMPLOYED', codeName: '재직', nameVi: null },
          { code: 'X', codeName: '기타', nameVi: 'Có sẵn' },
        ],
      }),
    );
    const body = (await response.json()) as {
      items: { codeName: string; nameVi: string | null }[];
    };
    expect(body.items[0]).toMatchObject({ codeName: '재직', nameVi: 'Đang làm việc' });
    expect(body.items[1]?.nameVi).toBe('Có sẵn');
    expect(response.headers.get('ETag')).toBe('"1"');
  });

  it('그룹 번호로 부른 코드값은 앞서 받은 그룹 목록으로 그룹을 찾는다', async () => {
    setLocale('vi');
    await withViMasterNames(
      get('/mdm/code-groups'),
      json({ items: [{ codeGroupId: 22, groupCode: 'APP_USER_STATUS' }] }),
    );
    const response = await withViMasterNames(
      get('/mdm/code-values?codeGroupId=22'),
      json({ items: [{ codeGroupId: 22, code: 'EMPLOYED', codeName: '재직' }] }),
    );
    expect(((await response.json()) as { items: { nameVi: string }[] }).items[0]?.nameVi).toBe(
      'Đang làm việc',
    );
  });

  it('알림 이벤트 이름을 코드로 바꾸고, 한국어 화면은 손대지 않는다', async () => {
    setLocale('vi');
    const vi = await withViMasterNames(
      get('/app/notification-events'),
      json({ items: [{ eventCode: 'WORK_ORDER_CLOSED', eventName: '생산 마감' }] }),
    );
    expect(((await vi.json()) as { items: { eventName: string }[] }).items[0]?.eventName).toBe(
      'Đóng sản xuất',
    );
    setLocale('ko');
    const original = json({ items: [{ eventCode: 'WORK_ORDER_CLOSED', eventName: '생산 마감' }] });
    expect(await withViMasterNames(get('/app/notification-events'), original)).toBe(original);
  });
});
