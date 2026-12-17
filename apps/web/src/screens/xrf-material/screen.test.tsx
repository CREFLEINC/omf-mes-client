import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { XrfMaterialScreen } from './screen';

const t = messages.xrfMaterial;
const tf = t.form;

const material = (
  id: number,
  code: string,
  name: string,
  limits: [string, number][],
  isActive = true,
) => ({
  xrfMaterialId: id,
  materialCode: code,
  materialName: name,
  nameVi: null,
  isActive,
  limits: limits.map(([elementCode, upperLimitPpm]) => ({ elementCode, upperLimitPpm })),
});

const MATERIALS = [
  material(2, 'METAL-BRASS-ZINC', '금속 · BRASS-ZINC', [
    ['Cr', 700],
    ['Cd', 70],
    ['Sb', 1000],
  ]),
  material(1, 'RESIN-PE', '수지 · PE', [
    ['Cr', 700],
    ['S', 10000],
  ]),
];

const ELEMENTS = ['Cr', 'Cl', 'S', 'Br', 'Cd', 'Hg', 'Pb', 'Sn', 'Sb', 'As'].map((code, index) => ({
  code,
  codeName: code,
  nameVi: null,
  isActive: true,
  displayOrder: (index + 1) * 10,
}));

interface Write {
  method: string;
  path: string;
  body: unknown;
  headers: Headers;
}

const setup = (options: { respondWrite?: (path: string) => Response | undefined } = {}) => {
  const writes: Write[] = [];
  const listQueries: URL[] = [];
  const pathOf = (request: Request) => new URL(request.url).pathname;
  const page = (items: unknown[]) => ({ items, page: { page: 1, size: 200, total: items.length } });

  const routes: StubRoute[] = [
    {
      match: (r) => r.method === 'GET' && pathOf(r) === '/mdm/code-values',
      respond: () => jsonResponse(page(ELEMENTS)),
    },
    {
      match: (r) => r.method === 'GET' && pathOf(r) === '/quality/xrf-materials',
      respond: (r) => {
        listQueries.push(new URL(r.url));
        return jsonResponse(page(MATERIALS));
      },
    },
    {
      match: (r) => r.method === 'GET' && /^\/quality\/xrf-materials\/\d+$/.test(pathOf(r)),
      respond: (r) =>
        jsonResponse(
          MATERIALS.find((each) => String(each.xrfMaterialId) === pathOf(r).split('/').at(-1)),
          { headers: { ETag: '3' } },
        ),
    },
    {
      match: (r) => r.method !== 'GET' && pathOf(r).startsWith('/quality/xrf-materials'),
      respond: async (r) => {
        const text = await r.clone().text();
        const body: unknown = text === '' ? null : JSON.parse(text);
        writes.push({ method: r.method, path: pathOf(r), body, headers: r.headers });
        const override = options.respondWrite?.(pathOf(r));
        if (override !== undefined) return override;
        return jsonResponse(
          { ...MATERIALS[1], xrfMaterialId: 9, ...(body as object) },
          { status: pathOf(r) === '/quality/xrf-materials' ? 201 : 200 },
        );
      },
    },
  ];

  renderWithProviders(<XrfMaterialScreen />, {
    fetch: createStubFetch(routes),
    route: '/master-data/xrf-materials',
    dataRouter: true,
    session: { ...SYNTHETIC_SESSION, permissions: ['W-06-27'] },
  });

  return { user: userEvent.setup(), writes, listQueries };
};

type User = ReturnType<typeof userEvent.setup>;

const list = async () => within(await screen.findByRole('table', { name: t.tableLabel }));

const pick = async (user: User, code: string) => {
  await user.click((await list()).getByRole('button', { name: code }));
  await screen.findByRole('table', { name: t.detail.limitsLabel });
};

describe('XrfMaterialScreen — W-06-27 XRF 재질별 한도', () => {
  it('재질 목록에 코드 · 이름 · 원소 수를 보이고 처음에는 사용 중인 재질만 묻는다', async () => {
    const { listQueries } = setup();
    const rows = (await list()).getAllByRole('row').slice(1);

    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText('금속 · BRASS-ZINC')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('3')).toBeInTheDocument();
    expect(listQueries[0]?.searchParams.get('includeInactive')).toBe('false');
  });

  it('재질을 고르면 원소별 상한을 천 단위로 보인다', async () => {
    const { user } = setup();
    await pick(user, 'RESIN-PE');

    const limits = within(screen.getByRole('table', { name: t.detail.limitsLabel }));
    expect(limits.getByText('Cr')).toBeInTheDocument();
    expect(limits.getByText('10,000')).toBeInTheDocument();
  });

  it('등록 — 빈 줄은 막고, 다 채우면 원소와 숫자 상한을 보낸다', async () => {
    const { user, writes } = setup();
    await list();
    await user.click(screen.getByRole('button', { name: t.addTarget }));
    const dialog = within(await screen.findByRole('dialog', { name: tf.createTitle }));

    await user.click(dialog.getByRole('button', { name: messages.common.save }));
    expect(dialog.getAllByText(tf.required).length).toBeGreaterThan(0);
    expect(writes).toHaveLength(0);

    await user.type(dialog.getByRole('textbox', { name: /재질 코드/ }), 'RESIN-STRICT');
    await user.type(dialog.getByRole('textbox', { name: /재질명/ }), '수지 · 엄격');
    await user.click(dialog.getByRole('combobox', { name: tf.elementLabel(1) }));
    await user.click(await screen.findByRole('option', { name: 'Cd' }));
    await user.type(dialog.getByRole('textbox', { name: tf.ppmLabel(1) }), '5');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.method).toBe('POST');
    expect(writes[0]?.body).toEqual({
      materialCode: 'RESIN-STRICT',
      materialName: '수지 · 엄격',
      nameVi: null,
      limits: [{ elementCode: 'Cd', upperLimitPpm: 5 }],
    });
  });

  it('수정 — 한도 줄을 빼고 상한을 고치면 남은 줄 통째로 If-Match 와 함께 보낸다', async () => {
    const { user, writes } = setup();
    await pick(user, 'METAL-BRASS-ZINC');
    await user.click(screen.getByRole('button', { name: t.detail.edit }));
    const dialog = within(await screen.findByRole('dialog', { name: tf.editTitle }));

    await user.click(dialog.getByRole('button', { name: tf.limitRemove(2) }));
    const sb = dialog.getByRole('textbox', { name: tf.ppmLabel(2) });
    await user.clear(sb);
    await user.type(sb, '700');
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.method).toBe('PUT');
    expect(writes[0]?.path).toBe('/quality/xrf-materials/2');
    expect(writes[0]?.headers.get('If-Match')).toBe('3');
    expect((writes[0]?.body as { limits: unknown }).limits).toEqual([
      { elementCode: 'Cr', upperLimitPpm: 700 },
      { elementCode: 'Sb', upperLimitPpm: 700 },
    ]);
  });

  it('줄의 원소 고르기에는 다른 줄이 쓴 원소가 나오지 않는다', async () => {
    const { user } = setup();
    await pick(user, 'RESIN-PE');
    await user.click(screen.getByRole('button', { name: t.detail.edit }));
    const dialog = within(await screen.findByRole('dialog', { name: tf.editTitle }));

    await user.click(dialog.getByRole('combobox', { name: tf.elementLabel(1) }));
    expect(await screen.findByRole('option', { name: 'Cr' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Cl' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'S' })).toBeNull();
  });

  it('사용 중지는 확인 창을 거쳐 If-Match 와 함께 보낸다', async () => {
    const { user, writes } = setup();
    await pick(user, 'RESIN-PE');
    await user.click(screen.getByRole('button', { name: t.detail.deactivate }));
    const dialog = within(await screen.findByRole('dialog', { name: t.deactivate.title }));

    expect(dialog.getByText(t.deactivate.impact)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: t.deactivate.confirm }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.path).toBe('/quality/xrf-materials/1:deactivate');
    expect(writes[0]?.headers.get('If-Match')).toBe('3');
  });

  it('서버가 같은 코드라고 막으면 재질 코드 칸에 오류를 단다', async () => {
    const { user } = setup({
      respondWrite: () =>
        jsonResponse(
          {
            code: 'UNIQUE_VIOLATION',
            message: '이미 있는 재질 코드입니다.',
            errors: [{ field: 'materialCode', message: '이미 있는 재질 코드입니다.' }],
          },
          { status: 400 },
        ),
    });
    await pick(user, 'RESIN-PE');
    await user.click(screen.getByRole('button', { name: t.detail.edit }));
    const dialog = within(await screen.findByRole('dialog', { name: tf.editTitle }));
    await user.click(dialog.getByRole('button', { name: messages.common.save }));

    expect(await dialog.findByText('이미 있는 재질 코드입니다.')).toBeInTheDocument();
  });
});
