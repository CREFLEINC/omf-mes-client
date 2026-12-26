import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { demandWorkOrder, setupScreen } from './test-fixtures';

const t = messages.productionWarehouseReplenishment;
const tp = t.progress;
const td = t.detail;

const listTable = async () => within(await screen.findByRole('table', { name: tp.listLabel }));
const rowOf = async (no: string) => {
  const found = (await listTable()).getByRole('button', { name: tp.pickLabel(no) }).closest('tr');
  if (found === null) throw new Error(`${no} 줄이 없다`);
  return within(found);
};
const listQueries = (gets: readonly URL[]) =>
  gets.filter((url) => url.pathname === '/logistics/material-issue-requests');
const detailRegion = () => within(screen.getByRole('region', { name: td.label }));

describe('W-02-12 생산 창고 보충 — 창고 보충 요청 목록', () => {
  it('FR-023 요청마다 구분 칩 · 생산 창고 · 품목 수 · 수령 n/m · 상태 칩 · 요청일을 보이고, 창고 보충 요청만 묻는다', async () => {
    const { gets } = setupScreen();

    const auto = await rowOf('SYN-MIR-01');
    expect(auto.getByText(t.origin.AUTO)).toBeInTheDocument();
    expect(auto.getByText(t.status.RELEASED)).toBeInTheDocument();
    expect(auto.getAllByText(t.common.none).length).toBeGreaterThan(0);

    const progressing = await rowOf('SYN-MIR-02');
    expect(progressing.getByText(t.origin.DIRECT)).toBeInTheDocument();
    expect(progressing.getByText(tp.receipt(1, 2))).toBeInTheDocument();
    expect(progressing.getByText(t.status.IN_PROGRESS)).toBeInTheDocument();

    const other = await rowOf('SYN-MIR-03');
    expect(other.getByText('SYN-PW-B 합성 생산창고 B')).toBeInTheDocument();
    expect(other.getByText(tp.itemCount(2))).toBeInTheDocument();

    expect((await rowOf('SYN-MIR-04')).getByText(t.status.CLOSED)).toBeInTheDocument();
    expect((await rowOf('SYN-MIR-05')).getByText(t.status.DONE)).toBeInTheDocument();
    expect((await rowOf('SYN-MIR-06')).getByText(t.status.CANCELLED)).toBeInTheDocument();

    const [query] = listQueries(gets);
    expect(query?.searchParams.get('requestTypeCode')).toBe('REPLENISHMENT');
    expect(query?.searchParams.get('plantId')).toBe('8401');
    expect(query?.searchParams.has('hasUnreceivedIssue')).toBe(false);
  });

  it('끝나지 않은 긴급 요청에만 긴급을 보인다', async () => {
    setupScreen();

    expect((await rowOf('SYN-MIR-01')).getByText(messages.common.urgent)).toBeInTheDocument();
    for (const no of ['SYN-MIR-02', 'SYN-MIR-05']) {
      expect((await rowOf(no)).queryByText(messages.common.urgent)).toBeNull();
    }
  });

  it('조건: 구분 라디오 · 상태 확인칸이 계약 조건으로 나간다 — 상태는 replenishmentStatus(마감 = REMAINDER_CLOSED)로 서버가 거른다', async () => {
    const { user, gets } = setupScreen();
    await listTable();

    await user.click(
      within(screen.getByRole('radiogroup', { name: tp.filters.origin })).getByRole('radio', {
        name: t.origin.AUTO,
      }),
    );
    await waitFor(() =>
      expect(listQueries(gets).at(-1)?.searchParams.get('replenishmentOriginCode')).toBe('AUTO'),
    );

    for (const status of [t.status.RELEASED, t.status.CLOSED]) {
      await user.click(
        within(screen.getByRole('group', { name: tp.filters.status })).getByRole('checkbox', {
          name: status,
        }),
      );
    }
    await waitFor(() =>
      expect(listQueries(gets).at(-1)?.searchParams.getAll('replenishmentStatus').join(',')).toBe(
        'DISPATCHED,REMAINDER_CLOSED',
      ),
    );
    expect(listQueries(gets).at(-1)?.searchParams.has('displayStatus')).toBe(false);
  });

  it('「도착 대기만」을 켜면 받지 않은 출고가 있는 요청만 서버에 묻고 주소에 남긴다', async () => {
    const { user, gets, router } = setupScreen({ dataRouter: true });
    await listTable();

    await user.click(screen.getByRole('checkbox', { name: tp.filters.unreceived }));

    await waitFor(() =>
      expect(listQueries(gets).at(-1)?.searchParams.get('hasUnreceivedIssue')).toBe('true'),
    );
    expect(new URLSearchParams(router?.state.location.search).get('unr')).toBe('1');
    expect(await rowOf('SYN-MIR-02')).toBeDefined();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: tp.pickLabel('SYN-MIR-01') }),
      ).not.toBeInTheDocument(),
    );
  });

  it('C-6 「초기화」는 조건이 처음 값과 다를 때만 보이고, 누르면 구분 · 상태 · 도착 대기만까지 비운다', async () => {
    const { user, gets } = setupScreen();
    await listTable();
    const filters = within(screen.getByRole('region', { name: tp.filters.label }));

    expect(filters.queryByRole('button', { name: t.common.reset })).toBeNull();

    await user.click(
      within(screen.getByRole('radiogroup', { name: tp.filters.origin })).getByRole('radio', {
        name: t.origin.AUTO,
      }),
    );
    await user.click(screen.getByRole('checkbox', { name: tp.filters.unreceived }));
    await waitFor(() =>
      expect(listQueries(gets).at(-1)?.searchParams.get('hasUnreceivedIssue')).toBe('true'),
    );
    await user.click(filters.getByRole('button', { name: t.common.reset }));

    await waitFor(() =>
      expect(listQueries(gets).at(-1)?.searchParams.has('replenishmentOriginCode')).toBe(false),
    );
    expect(listQueries(gets).at(-1)?.searchParams.has('hasUnreceivedIssue')).toBe(false);
    expect(filters.queryByRole('button', { name: t.common.reset })).toBeNull();
  });

  it('줄을 누르면 오른쪽에 그 요청 상세, 고른 줄을 다시 누르면 고르기가 풀린다', async () => {
    const { user } = setupScreen();

    await user.click((await listTable()).getByRole('button', { name: tp.pickLabel('SYN-MIR-02') }));
    expect(await detailRegion().findByRole('heading', { name: 'SYN-MIR-02' })).toBeInTheDocument();

    await user.click((await listTable()).getByRole('button', { name: tp.pickLabel('SYN-MIR-02') }));
    expect(await detailRegion().findByText(td.pickTitle)).toBeInTheDocument();
  });

  it('목록 제목 줄 [+ 보충 요청]은 오른쪽 칸을 작성 양식으로 바꾸고, [취소]하면 비운다', async () => {
    const { user, router } = setupScreen({ dataRouter: true });
    await listTable();

    await user.click(screen.getByRole('button', { name: tp.addTarget }));
    const form = within(await screen.findByRole('region', { name: t.request.title }));
    expect(form.getByRole('heading', { name: t.request.title })).toBeInTheDocument();
    expect(new URLSearchParams(router?.state.location.search).get('new')).toBe('1');

    await user.click(form.getByRole('button', { name: t.request.cancel }));
    expect(await detailRegion().findByText(td.pickTitle)).toBeInTheDocument();
    expect(new URLSearchParams(router?.state.location.search).has('new')).toBe(false);
  });

  it('자재를 쓸 W/O 의 생산라인을 생산라인 열에 한 번씩 보인다', async () => {
    setupScreen({
      demand: {
        request: [
          demandWorkOrder(1, 'SYN-L2'),
          demandWorkOrder(2, 'SYN-L1'),
          demandWorkOrder(3, 'SYN-L2'),
        ],
        line: [],
      },
    });

    expect(
      (await listTable()).getByRole('columnheader', { name: tp.columns.productionLine }),
    ).toBeInTheDocument();
    expect((await rowOf('SYN-MIR-01')).getByText('SYN-L2, SYN-L1')).toBeInTheDocument();
  });
});
