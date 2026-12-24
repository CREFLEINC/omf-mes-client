import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { plantToday } from '../../patterns/plant-time';
import { SessionProvider } from '../../patterns/session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { pickDate } from '../../test/date-picker';
import {
  POLICY_ETAG,
  businessUnitsResponse,
  effectiveResponse,
  enabledListResponse,
  isPolicyDetailPath,
  itemsResponse,
  makeRatio,
  moldListResponse,
  plantsResponse,
  policyCodeOf,
  policyIdOf,
  processesResponse,
  ratioItems,
  ratioListResponse,
} from './fixtures';
import { ShotConversionScreen } from './screen';
import type { OperationPolicy } from './types';

const t = messages.shotConversion;

const isPath = (request: Request, path: string): boolean => new URL(request.url).pathname === path;

interface Options {
  writes?: Request[];
  policies?: OperationPolicy[];
  writeStatus?: number;
  writeBody?: unknown;
}

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => request.method === 'GET' && isPolicyDetailPath(request),
    respond: (request) =>
      jsonResponse(makeRatio(policyIdOf(request), 0.25), { headers: { ETag: POLICY_ETAG } }),
  },
  {
    match: (request) => request.method === 'POST' && isPath(request, '/app/operation-policies'),
    respond: (request) => {
      options.writes?.push(request);

      return options.writeStatus === undefined
        ? jsonResponse(makeRatio(9100, 1), { status: 201 })
        : jsonResponse(options.writeBody ?? { errors: [] }, { status: options.writeStatus });
    },
  },
  {
    match: (request) => isPath(request, '/app/operation-policies/9003'),
    respond: (request) => {
      options.writes?.push(request);

      return options.writeStatus === undefined
        ? jsonResponse(makeRatio(9003, 0.5))
        : jsonResponse(options.writeBody ?? { errors: [] }, { status: options.writeStatus });
    },
  },
  {
    match: (request) =>
      isPath(request, '/app/operation-policies') &&
      policyCodeOf(request) === 'SHOT_CONVERSION_ENABLED',
    respond: () => jsonResponse(enabledListResponse()),
  },
  {
    match: (request) => isPath(request, '/app/operation-policies'),
    respond: () => jsonResponse(ratioListResponse(options.policies ?? ratioItems)),
  },
  {
    match: (request) => isPath(request, '/app/operation-policies/effective'),
    respond: () => jsonResponse(effectiveResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/molds'),
    respond: () => jsonResponse(moldListResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/items'),
    respond: () => jsonResponse(itemsResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/processes'),
    respond: () => jsonResponse(processesResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/plants'),
    respond: () => jsonResponse(plantsResponse()),
  },
  {
    match: (request) => isPath(request, '/mdm/business-units'),
    respond: () => jsonResponse(businessUnitsResponse()),
  },
];

const renderScreen = (options: Options = {}) =>
  renderWithProviders(
    <SessionProvider>
      <ShotConversionScreen />
    </SessionProvider>,
    { session: null, fetch: createStubFetch(routes(options)) },
  );

const pane = (): HTMLElement => screen.getByRole('region', { name: t.board.listLabel });

const clickEdit = async (
  user: ReturnType<typeof userEvent.setup>,
  scope: string,
): Promise<void> => {
  await user.click(await within(pane()).findByRole('button', { name: t.board.pick(scope) }));
  const detail = screen.getByRole('region', { name: t.board.detailLabel });
  const edit = await within(detail).findByRole('button', { name: t.board.edit });
  await waitFor(() => expect(edit).toBeEnabled());
  await user.click(edit);
};
const dialog = () => within(screen.getByRole('dialog'));

const openCreate = async (): Promise<void> => {
  const user = userEvent.setup();

  await within(pane()).findByText(t.scope.all);
  await user.click(screen.getByRole('button', { name: '정책' }));
  await screen.findByRole('dialog');
};

const bodyOf = async (request: Request): Promise<Record<string, unknown>> =>
  (await request.clone().json()) as Record<string, unknown>;

const onlyWrite = (writes: readonly Request[]): Request => {
  const [first] = writes;

  if (first === undefined) throw new Error('나간 쓰기가 없습니다.');

  return first;
};

describe('W-05-01 ② — 정책을 더한다', () => {
  it('유효 시작일이 오늘로 채워져 등록 요청에 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openCreate();

    await user.type(dialog().getByRole('textbox', { name: /비율/ }), '0.25');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((await bodyOf(onlyWrite(writes))).effectiveFrom).toBe(plantToday());
  });

  it('채워 둔 유효 시작일을 바꾸면 바꾼 날짜가 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openCreate();

    await user.type(dialog().getByRole('textbox', { name: /비율/ }), '0.25');
    await pickDate(user, dialog().getByLabelText(t.form.effectiveFrom), '2026-01-01');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect((await bodyOf(onlyWrite(writes))).effectiveFrom).toBe('2026-01-01');
  });

  it('비율 0 을 그 결과와 함께 막는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openCreate();

    await user.type(dialog().getByRole('textbox', { name: /비율/ }), '0');
    await pickDate(user, dialog().getByLabelText(t.form.effectiveFrom), '2026-01-01');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    expect(dialog().getByText(t.validation.ratioPositive)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('비율이 1 을 넘으면 경고하되 막지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openCreate();

    await user.type(dialog().getByRole('textbox', { name: /비율/ }), '4');
    expect(dialog().getByText(t.validation.ratioOverOne)).toBeInTheDocument();

    await pickDate(user, dialog().getByLabelText(t.form.effectiveFrom), '2026-01-01');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
  });

  it('종료일이 시작일보다 앞이면 막는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openCreate();

    await user.type(dialog().getByRole('textbox', { name: /비율/ }), '0.25');
    await pickDate(user, dialog().getByLabelText(t.form.effectiveFrom), '2026-06-01');
    await pickDate(user, dialog().getByLabelText(t.form.effectiveTo), '2026-01-01');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    expect(dialog().getByText(t.validation.periodOrder)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('고른 범위와 비율이 등록 요청에 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openCreate();

    await user.click(dialog().getByRole('combobox', { name: t.scope.itemId }));
    await user.click(await screen.findByRole('option', { name: 'ITM-201 · 가상 하우징' }));
    await user.type(dialog().getByRole('textbox', { name: /비율/ }), '0.25');
    await pickDate(user, dialog().getByLabelText(t.form.effectiveFrom), '2026-01-01');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));

    const body = await bodyOf(onlyWrite(writes));

    expect(body).toEqual({
      policyCode: 'SHOT_CONVERSION_RATIO',
      valueNumeric: 0.25,
      itemId: 21,
      processId: null,
      plantId: null,
      businessUnitId: null,
      effectiveFrom: '2026-01-01',
      effectiveTo: null,
    });
  });

  it('멱등 키가 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openCreate();

    await user.type(dialog().getByRole('textbox', { name: /비율/ }), '0.25');
    await pickDate(user, dialog().getByLabelText(t.form.effectiveFrom), '2026-01-01');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(onlyWrite(writes).headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('잠금 토큰을 싣지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openCreate();

    await user.type(dialog().getByRole('textbox', { name: /비율/ }), '0.25');
    await pickDate(user, dialog().getByLabelText(t.form.effectiveFrom), '2026-01-01');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(onlyWrite(writes).headers.get('If-Match')).toBeNull();
  });
});

describe('W-05-01 ② — 정책을 고친다', () => {
  const openEdit = async (): Promise<void> => {
    const user = userEvent.setup();

    await within(pane()).findByText(t.scope.all);
    await clickEdit(user, t.scope.entry(t.scope.itemId, 'ITM-201 · 가상 하우징'));
    await screen.findByRole('dialog');
  };

  it('쓰지 않는 값 칸을 비우도록 실어 보낸다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openEdit();

    await user.clear(dialog().getByRole('textbox', { name: /비율/ }));
    await user.type(dialog().getByRole('textbox', { name: /비율/ }), '0.5');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));

    const request = onlyWrite(writes);

    expect(request.method).toBe('PUT');
    expect(await bodyOf(request)).toEqual({
      valueNumeric: 0.5,
      valueText: null,
      valueBoolean: null,
      effectiveFrom: '2026-01-01',
      effectiveTo: null,
    });
  });
});

describe('W-05-01 ② — 낙관적 잠금', () => {
  it('수정에 상세가 준 잠금 토큰이 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await within(pane()).findByText(t.scope.all);
    await clickEdit(user, t.scope.entry(t.scope.itemId, 'ITM-201 · 가상 하우징'));
    await screen.findByRole('dialog');

    await user.clear(dialog().getByRole('textbox', { name: /비율/ }));
    await user.type(dialog().getByRole('textbox', { name: /비율/ }), '0.5');
    await user.click(dialog().getByRole('button', { name: messages.common.save }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(onlyWrite(writes).headers.get('If-Match')).toBe(POLICY_ETAG);
  });
});
