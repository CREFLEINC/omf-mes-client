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
const processScope = t.scope.entry(t.scope.processId, 'PRC-301 · 가상 프레스');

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

describe('W-05-01 ③ — 끝낼 수 있는 정책', () => {
  it('끝이 없는 정책은 상세의 종료 단추가 열린다', async () => {
    renderScreen();

    const button = await endButtonOf(itemScope);

    await waitFor(() => expect(button).toBeEnabled());
  });

  it('이미 끝난 정책의 단추는 잠기고 사유가 붙는다', async () => {
    renderScreen();

    const button = await endButtonOf(processScope);

    expect(button).toBeDisabled();
    expect(within(detail()).getByText(te.alreadyEnded)).toBeInTheDocument();
  });

  it('목록 줄에는 종료 단추가 없다', async () => {
    renderScreen();
    await within(pane()).findByRole('button', { name: t.board.pick(itemScope) });

    expect(within(pane()).queryByRole('button', { name: te.action })).toBeNull();
    expect(within(pane()).queryByRole('button', { name: te.label(itemScope) })).toBeNull();
  });
});

describe('W-05-01 ③ — 끝내는 창', () => {
  it('지우는 것이 아니라고 말하고 그 이유까지 담는다', async () => {
    renderScreen();
    await openEnd();

    expect(dialog().getByText(te.notDeleted)).toBeInTheDocument();
    expect(dialog().getByText(te.target(itemScope))).toBeInTheDocument();
  });

  it('끝낸 뒤 무엇이 적용되는지 단정하지 않는다', async () => {
    renderScreen();
    await openEnd();

    expect(dialog().getByText(te.afterNote)).toBeInTheDocument();

    const text = screen.getByRole('dialog').textContent ?? '';

    expect(text).not.toContain('삭제');
  });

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

  it('고치면 그 사유가 사라진다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await openEnd();
    await user.click(dialog().getByRole('button', { name: te.action }));
    expect(dialog().getByText(te.dateRequired)).toBeInTheDocument();

    await pickDate(user, dialog().getByLabelText(te.dateLabel), '2026-06-30');

    expect(dialog().queryByText(te.dateRequired)).not.toBeInTheDocument();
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

  it('성공하면 창이 닫힌다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await openEnd();

    await pickDate(user, dialog().getByLabelText(te.dateLabel), '2026-06-30');
    await user.click(dialog().getByRole('button', { name: te.action }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('실패하면 창이 남고 이유가 선다', async () => {
    const user = userEvent.setup();
    const writes: Request[] = [];

    renderScreen({
      writes,
      writeStatus: 400,
      writeBody: {
        errors: [{ scope: 'screen', code: 'INVALID', message: '지금은 끝낼 수 없습니다.' }],
      },
    });
    await openEnd();

    await pickDate(user, dialog().getByLabelText(te.dateLabel), '2026-06-30');
    await user.click(dialog().getByRole('button', { name: te.action }));

    expect(await screen.findByText('지금은 끝낼 수 없습니다.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('앞서 실패한 저장의 배너가 다음 창에 남지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen({
      writeStatus: 400,
      writeBody: {
        errors: [{ scope: 'screen', code: 'INVALID', message: '지금은 끝낼 수 없습니다.' }],
      },
    });
    await openEnd();

    await pickDate(user, dialog().getByLabelText(te.dateLabel), '2026-06-30');
    await user.click(dialog().getByRole('button', { name: te.action }));
    expect(await screen.findByText('지금은 끝낼 수 없습니다.')).toBeInTheDocument();

    await user.click(dialog().getByRole('button', { name: messages.common.cancel }));
    await user.click(within(detail()).getByRole('button', { name: te.action }));
    await screen.findByRole('dialog');

    expect(screen.queryByText('지금은 끝낼 수 없습니다.')).not.toBeInTheDocument();
  });

  it('다시 열면 앞서 고른 날이 남지 않는다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await openEnd();

    await pickDate(user, dialog().getByLabelText(te.dateLabel), '2026-06-30');
    await user.click(dialog().getByRole('button', { name: messages.common.cancel }));
    await user.click(within(detail()).getByRole('button', { name: te.action }));
    await screen.findByRole('dialog');

    expect(dialog().getByLabelText(te.dateLabel)).toHaveTextContent(messages.common.selectDate);
  });
});

describe('W-05-01 ③ — 끝낸 뒤 목록', () => {
  it('바뀐 상태를 다시 받아 그린다', async () => {
    const user = userEvent.setup();
    let ended = false;
    const custom: StubRoute[] = [
      {
        match: (request) =>
          request.method === 'PUT' && isPath(request, '/app/operation-policies/9003'),
        respond: () => {
          ended = true;

          return jsonResponse(
            makeRatio(9003, 0.25, {
              itemId: 21,
              effectiveFrom: '2026-03-01',
              effectiveTo: '2026-06-30',
            }),
          );
        },
      },
      {
        match: (request) => isPath(request, '/app/operation-policies'),
        respond: () =>
          jsonResponse(
            ratioListResponse([
              makeRatio(9003, 0.25, {
                itemId: 21,
                effectiveFrom: '2026-03-01',
                ...(ended ? { effectiveTo: '2026-06-30' } : {}),
              }),
            ]),
          ),
      },
      ...routes({}),
    ];

    renderWithProviders(
      <SessionProvider>
        <ShotConversionScreen />
      </SessionProvider>,
      { session: null, fetch: createStubFetch(custom) },
    );
    await openEnd();

    await pickDate(user, dialog().getByLabelText(te.dateLabel), '2026-06-30');
    await user.click(dialog().getByRole('button', { name: te.action }));

    await waitFor(() =>
      expect(within(detail()).getByRole('button', { name: te.action })).toBeDisabled(),
    );
    expect(within(pane()).getByText('2026-06-30')).toBeInTheDocument();
  });
});

describe('W-05-01 ③ — 끝내다 충돌하면', () => {
  it('다시 불러올 자리를 준다', async () => {
    const user = userEvent.setup();

    renderScreen({
      writeStatus: 409,
      writeBody: { conflictCause: 'user', message: '다른 사용자가 먼저 고쳤습니다.' },
    });
    await openEnd();

    await pickDate(user, dialog().getByLabelText(te.dateLabel), '2026-06-30');
    await user.click(dialog().getByRole('button', { name: te.action }));

    expect(
      await dialog().findByRole('button', { name: messages.conflict.reloadAction }),
    ).toBeInTheDocument();
  });
});
