import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it } from 'vitest';

import { registeredNameOf, withViMasterNames } from './vi-master-names';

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

  it('공정 목록은 등록된 베트남어 이름으로 바꾸고 원래 이름은 registeredName 에 둔다, 상세 조회는 손대지 않는다', async () => {
    setLocale('vi');
    const list = await withViMasterNames(
      get('/mdm/processes'),
      json({
        items: [
          { processId: 1, processName: '사출', nameVi: 'Ép phun' },
          { processId: 2, processName: '조립', nameVi: null },
        ],
      }),
    );
    const body = (await list.json()) as {
      items: { processName: string; registeredName?: string }[];
    };
    expect(body.items[0]).toMatchObject({ processName: 'Ép phun', registeredName: '사출' });
    expect(body.items[1]).toMatchObject({ processName: '조립' });
    const detail = json({ process: { processName: '사출', nameVi: 'Ép phun' } });
    expect(await withViMasterNames(get('/mdm/processes/1'), detail)).toBe(detail);
  });

  it('설비·라인 목록도 등록된 베트남어 이름으로 바꾸고, 단위는 코드로 바꾼다', async () => {
    setLocale('vi');
    const equipments = (await (
      await withViMasterNames(
        get('/mdm/equipments?page=1'),
        json({ items: [{ equipmentName: '사출기 1호', nameVi: 'Máy ép 1' }] }),
      )
    ).json()) as { items: { equipmentName: string; registeredName?: string }[] };
    expect(equipments.items[0]).toMatchObject({
      equipmentName: 'Máy ép 1',
      registeredName: '사출기 1호',
    });
    const lines = (await (
      await withViMasterNames(
        get('/mdm/production-lines'),
        json({ items: [{ lineName: 'A라인', nameVi: '' }] }),
      )
    ).json()) as { items: { lineName: string; registeredName?: string }[] };
    expect(lines.items[0]).toEqual({ lineName: 'A라인', nameVi: '' });
    const uoms = (await (
      await withViMasterNames(get('/mdm/uoms'), json({ items: [{ uomCode: 'EA', uomName: '개' }] }))
    ).json()) as { items: { uomName: string }[] };
    expect(uoms.items[0]?.uomName).toBe('Cái');
  });

  it('GET 이 아닌 요청·실패 응답·JSON 아닌 응답은 원래 응답을 그대로 돌려준다', async () => {
    setLocale('vi');
    const body = { items: [{ equipmentName: '사출기 1호', nameVi: 'Máy ép 1' }] };
    const post = json(body);
    expect(
      await withViMasterNames(
        new Request('http://api.test/mdm/equipments', { method: 'POST' }),
        post,
      ),
    ).toBe(post);
    const failed = new Response(JSON.stringify(body), { status: 500 });
    expect(await withViMasterNames(get('/mdm/equipments'), failed)).toBe(failed);
    const text = new Response('not json', { status: 200 });
    expect(await withViMasterNames(get('/mdm/equipments'), text)).toBe(text);
  });

  it('본문을 바꾸면 길이·압축 머리글은 넘기지 않는다', async () => {
    setLocale('vi');
    const response = await withViMasterNames(
      get('/mdm/uoms'),
      new Response(JSON.stringify({ items: [{ uomCode: 'EA', uomName: '개' }] }), {
        status: 200,
        headers: { 'Content-Length': '40', 'Content-Encoding': 'gzip', ETag: '"2"' },
      }),
    );
    expect(response.headers.get('content-length')).toBeNull();
    expect(response.headers.get('content-encoding')).toBeNull();
    expect(response.headers.get('ETag')).toBe('"2"');
  });

  it('그룹 목록을 아직 받지 못한 그룹 번호 조회는 원래 이름을 그대로 둔다', async () => {
    setLocale('vi');
    const body = (await (
      await withViMasterNames(
        get('/mdm/code-values?codeGroupId=987654'),
        json({
          items: [{ codeGroupId: 987654, code: 'EMPLOYED', codeName: '재직', nameVi: null }],
        }),
      )
    ).json()) as { items: { nameVi: string | null }[] };
    expect(body.items[0]?.nameVi).toBeNull();
  });

  it('registeredNameOf 는 원래 이름이 있으면 그것을, 없으면 받은 이름을 쓴다', () => {
    expect(registeredNameOf({ registeredName: '사출' }, 'Ép phun')).toBe('사출');
    expect(registeredNameOf({}, '사출')).toBe('사출');
  });
});
