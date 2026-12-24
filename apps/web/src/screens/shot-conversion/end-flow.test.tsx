import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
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
  ratioListResponse,
} from './fixtures';
import { pickDate } from '../../test/date-picker';
import { ShotConversionScreen } from './screen';
import type { OperationPolicy } from './types';

const t = messages.shotConversion;
const te = t.end;

const isPath = (request: Request, path: string): boolean => new URL(request.url).pathname === path;

const rows: OperationPolicy[] = [
  makeRatio(9003, 0.25, { itemId: 21, effectiveFrom: '2026-03-01' }),
  makeRatio(9004, 1, { processId: 31, effectiveTo: '2026-12-31' }),
];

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
    match: (request) => isPath(request, '/app/operation-policies/9003'),
    respond: (request) => {
      options.writes?.push(request);

      return options.writeStatus === undefined
        ? jsonResponse(makeRatio(9003, 0.25, { itemId: 21, effectiveTo: '2026-06-30' }))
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
    respond: () => jsonResponse(ratioListResponse(options.policies ?? rows)),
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
const detail = (): HTMLElement => screen.getByRole('region', { name: t.board.detailLabel });
const dialog = () => within(screen.getByRole('dialog'));

const itemScope = t.scope.entry(t.scope.itemId, 'ITM-201 · 가상 하우징');

const endButtonOf = async (scope: string): Promise<HTMLElement> => {
  const user = userEvent.setup();

  await user.click(await within(pane()).findByRole('button', { name: t.board.pick(scope) }));

  return within(detail()).findByRole('button', { name: te.action });
};

const openEnd = async (): Promise<void> => {
  const user = userEvent.setup();
  const button = await endButtonOf(itemScope);

  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await screen.findByRole('dialog');
};

const bodyOf = async (request: Request): Promise<Record<string, unknown>> =>
  (await request.clone().json()) as Record<string, unknown>;

const onlyWrite = (writes: readonly Request[]): Request => {
  const [first] = writes;

  if (first === undefined) throw new Error('나간 쓰기가 없습니다.');

  return first;
};

describe('W-05-01 ③ — 끝내는 창', () => {
  it('종료일을 고르지 않으면 막는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openEnd();
    await user.click(dialog().getByRole('button', { name: te.action }));

    expect(dialog().getByText(te.dateRequired)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('시작일보다 앞선 날은 그 시작일을 문구에 담아 막는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openEnd();

    await pickDate(user, dialog().getByLabelText(te.dateLabel), '2026-01-01');
    await user.click(dialog().getByRole('button', { name: te.action }));

    expect(dialog().getByText(te.dateBeforeStart('2026-03-01'))).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('취소하면 아무것도 나가지 않는다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openEnd();
    await user.click(dialog().getByRole('button', { name: messages.common.cancel }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });
});

describe('W-05-01 ③ — 끝낸다', () => {
  it('비율과 시작일을 그대로 두고 종료일만 바꾼다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openEnd();

    await pickDate(user, dialog().getByLabelText(te.dateLabel), '2026-06-30');
    await user.click(dialog().getByRole('button', { name: te.action }));

    await waitFor(() => expect(writes).toHaveLength(1));

    const request = onlyWrite(writes);

    expect(request.method).toBe('PUT');
    expect(await bodyOf(request)).toEqual({
      valueNumeric: 0.25,
      valueText: null,
      valueBoolean: null,
      effectiveFrom: '2026-03-01',
      effectiveTo: '2026-06-30',
    });
  });

  it('멱등 키와 잠금 토큰이 함께 실린다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({ writes });
    await openEnd();

    await pickDate(user, dialog().getByLabelText(te.dateLabel), '2026-06-30');
    await user.click(dialog().getByRole('button', { name: te.action }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(onlyWrite(writes).headers.get('Idempotency-Key')).not.toBeNull();
    expect(onlyWrite(writes).headers.get('If-Match')).toBe(POLICY_ETAG);
  });
});
