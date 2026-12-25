import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@omf-mes/i18n';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import {
  PLANT,
  PLANT2,
  A,
  B,
  C,
  P3,
  forwardTreeOf,
  lonelyTreeOf,
  newCalls,
  startsOf,
  traceStubRoutes,
  type TraceStubOptions,
} from '../../patterns/trace-tree/trace-fixtures';
import { createStubFetch, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { MaterialTraceScreen } from './screen';

const t = messages.traceTree;

const Location = () => {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};
const search = () => new URLSearchParams(screen.getByTestId('location').textContent?.split('?')[1]);

const setup = (
  route = '/production/material-trace',
  options: Partial<TraceStubOptions> = {},
  permissions = ['W-02-13', 'W-02-14'],
) => {
  const calls = newCalls();
  const lotNos: Record<number, string> = { 201: A.lot.lotNo, 202: B.lot.lotNo, 203: C.lot.lotNo };
  renderWithProviders(
    <SessionProvider>
      <MaterialTraceScreen />
      <Location />
    </SessionProvider>,
    {
      route,
      session: { ...SYNTHETIC_SESSION, scopes: [], permissions },
      fetch: createStubFetch(
        traceStubRoutes(
          {
            direction: 'FORWARD',
            recent: [A, B, C],
            lotNos,
            starts: {
              [A.lot.lotNo]: startsOf('MATERIAL_LOT_NO', A.lot.lotNo, [A]),
              [B.lot.lotNo]: startsOf('MATERIAL_LOT_NO', B.lot.lotNo, [B]),
              [C.lot.lotNo]: startsOf('MATERIAL_LOT_NO', C.lot.lotNo, [C]),
              'IL-1': startsOf('INBOUND_LOT_NO', 'IL-1', [A, C]),
              [P3.lot.lotNo]: startsOf('PRODUCT_LOT_NO', P3.lot.lotNo, [P3], {
                otherDirection: true,
              }),
            },
            tree: (lotId) =>
              lotId === C.lot.lotId
                ? lonelyTreeOf(lotId, C.lot.lotNo)
                : forwardTreeOf(lotId, lotId === B.lot.lotId ? B.lot.lotNo : A.lot.lotNo),
            ...options,
          },
          calls,
        ),
      ),
    },
  );
  return { calls, user: userEvent.setup() };
};

const listTable = () =>
  within(screen.getByRole('region', { name: t.list.pane })).getByRole('table');
const listRows = () => within(listTable()).getAllByRole('row').slice(1);
const scanBox = () => screen.getByLabelText(t.material.scanLabel);
const detail = () => screen.getByRole('region', { name: t.detail.pane });

describe('W-02-13 자재 기준 생산 추적', () => {
  it('Q3 · US1-1 A 를 스캔하면 목록이 A 하나로 바뀌고 골라져 계보 · 영향 제품 LOT 이 선다', async () => {
    const { calls, user } = setup();
    await waitFor(() => expect(listRows()).toHaveLength(3));
    await user.type(scanBox(), `${A.lot.lotNo}{Enter}`);

    await waitFor(() => expect(search().get('lot')).toBe(String(A.lot.lotId)));
    await waitFor(() => expect(listRows()).toHaveLength(1));
    expect(screen.getByText(t.list.scanTitle)).toBeInTheDocument();
    expect(
      screen.getByText(t.scan.added(t.matchedBy.MATERIAL_LOT_NO, A.lot.lotNo, 1, true)),
    ).toHaveClass('visually-hidden');
    expect(document.querySelector('.trace-tree-list-foot')).toBeNull();
    const tree = await within(detail()).findByRole('table', { name: t.tree.caption });
    expect(within(tree).getByText('WO-SYN-0002')).toBeInTheDocument();
    expect(within(tree).getByText('SH-SYN-0001')).toBeInTheDocument();
    expect(within(tree).getByText(t.tree.stages.SEMI_LOT)).toBeInTheDocument();
    const summary = within(detail()).getByLabelText(t.summary.label);
    expect(within(summary).getByText('SUP-A')).toBeInTheDocument();
    expect(within(summary).getByText('합격')).toBeInTheDocument();
    const end = within(detail()).getByRole('table', { name: t.material.endTitle });
    expect(within(end).getByText('고객 X')).toBeInTheDocument();
    expect(within(end).getByText('SH-SYN-0001')).toBeInTheDocument();
    expect(within(end).getByText('생산창고 (WH-P) / L-02')).toBeInTheDocument();
    expect(within(end).queryByTitle('PL-SYN-0001-A01')).toBeNull();
    expect(calls.trees).toHaveLength(1);
    expect(calls.trees[0]?.searchParams.get('lotId')).toBe(String(A.lot.lotId));
  });

  it('목록에서 다른 줄을 고르면 그 LOT 으로 다시 부른다', async () => {
    const { calls, user } = setup();
    await waitFor(() => expect(listRows()).toHaveLength(3));
    await user.click(listRows()[1] as HTMLElement);
    await waitFor(() =>
      expect(calls.trees.at(-1)?.searchParams.get('lotId')).toBe(String(B.lot.lotId)),
    );
    await user.click(listRows()[0] as HTMLElement);
    await waitFor(() =>
      expect(calls.trees.at(-1)?.searchParams.get('lotId')).toBe(String(A.lot.lotId)),
    );
  });

  it('Q19 · US1-5 접기 · 펴기는 다시 부르지 않고, 계보의 LOT 번호를 누르면 목록에 더해 고른다', async () => {
    const { calls, user } = setup(`/production/material-trace?lot=${String(A.lot.lotId)}`, {
      starts: {
        [A.lot.lotNo]: startsOf('MATERIAL_LOT_NO', A.lot.lotNo, [A]),
        'PL-SYN-0001-A01': startsOf('MATERIAL_LOT_NO', 'PL-SYN-0001-A01', [
          {
            ...A,
            lot: { ...A.lot, lotId: 301, lotNo: 'PL-SYN-0001-A01', lotTypeCode: 'PRODUCTION' },
          },
        ]),
      },
    });
    const tree = await within(detail()).findByRole('table', { name: t.tree.caption });
    const before = calls.trees.length;
    await user.click(within(tree).getByRole('button', { name: t.tree.collapse('WO-SYN-0001') }));
    expect(within(tree).queryByText('SH-SYN-0001')).toBeNull();
    await user.click(within(tree).getByRole('button', { name: t.tree.expand('WO-SYN-0001') }));
    expect(within(tree).getByText('SH-SYN-0001')).toBeInTheDocument();
    expect(calls.trees).toHaveLength(before);

    await user.click(within(tree).getByRole('button', { name: 'PL-SYN-0001-A01' }));
    await waitFor(() => expect(search().get('lot')).toBe('301'));
    expect(listRows()).toHaveLength(2);
  });

  it('Q7 공급사 + 기간 조건(주소) — 「150개 중 100개」, [더 보기]가 다음 쪽을 붙인다', async () => {
    const page = (n: number) =>
      Array.from({ length: n === 1 ? 100 : 50 }, (_, index) => ({
        ...A,
        lot: {
          ...A.lot,
          lotId: 1000 + (n - 1) * 100 + index,
          lotNo: `L-${String(n)}-${String(index)}`,
        },
        sortDateKind: 'INBOUND' as const,
      }));
    const { calls, user } = setup(
      '/production/material-trace?partner=7&from=2026-10-26&to=2026-11-24',
      {
        condition: page,
        conditionTotal: 150,
      },
    );
    await waitFor(() => expect(listRows()).toHaveLength(100));
    expect(screen.getByText(t.list.ofTotal(100, 150))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.list.more(50, 50) }));
    await waitFor(() => expect(listRows()).toHaveLength(150));
    expect(calls.lists.at(-1)?.searchParams.get('page')).toBe('2');
    expect(search().has('lot')).toBe(false);
  });

  it('US4-1 [엑셀 다운로드]는 지금 목록의 LOT 을 서버에 보낸다', async () => {
    const { calls, user } = setup();
    await waitFor(() => expect(listRows()).toHaveLength(3));
    await user.click(screen.getByRole('button', { name: t.export }));
    await waitFor(() => expect(calls.exports).toHaveLength(1));
    const body = (await calls.exports[0]?.clone().json()) as {
      lotIds: number[];
      plantId: number;
      language: string;
    };
    expect(body.lotIds).toEqual([A.lot.lotId, B.lot.lotId, C.lot.lotId]);
    expect(body.plantId).toBe(8401);
    expect(body.language).toBe('ko');
  });

  it('Q21 · SC-005 여러 공장 계정이 공장 없이 ?lot= 으로 들어오면 그 LOT 의 공장으로 연다', async () => {
    const { calls } = setup(`/production/material-trace?lot=${String(B.lot.lotId)}`, {
      plants: [PLANT, PLANT2],
      lotPlants: { [B.lot.lotId]: PLANT2.plantId },
    });
    await waitFor(() => expect(search().get('plant')).toBe(String(PLANT2.plantId)));
    await waitFor(() => expect(calls.trees.length).toBeGreaterThan(0));
    expect(
      calls.trees.every((url) => url.searchParams.get('plantId') === String(PLANT2.plantId)),
    ).toBe(true);
    expect(within(listTable()).getByText(B.lot.lotNo)).toBeInTheDocument();
  });
});
