import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SETTINGS, setupScreen } from './test-fixtures';

const t = messages.productionWarehouseReplenishment;
const tp = t.progress;
const td = t.detail;

const BASE = '/production/warehouse-replenishment';

describe('W-02-12 생산 창고 보충 — 화면 틀', () => {
  it('US1-8 생산 창고가 없는 공장은 목록 대신 안내를 보이고 요청을 받지 않는다', async () => {
    setupScreen({ settings: { ...SETTINGS, warehouses: [] } });

    expect(await screen.findByText(t.noProductionWarehouse.title)).toBeInTheDocument();
    expect(screen.getByText(t.noProductionWarehouse.description)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: tp.addTarget })).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: t.noProductionWarehouse.action }),
    ).toBeInTheDocument();
  });

  it('세 보기를 한 목록으로 — 업무 구분 단추 없이 조회 상자 · 요청 목록 · 오른쪽 빈 상세로 연다', async () => {
    setupScreen();

    expect(await screen.findByRole('table', { name: tp.listLabel })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '업무 구분' })).toBeNull();
    const detail = within(screen.getByRole('region', { name: td.label }));
    expect(detail.getByText(td.pickTitle)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: tp.addTarget })).toBeInTheDocument();
  });

  it('옛 관리 품목 보기 주소(?view=items)는 조건을 들고 자동 보충 설정 탭으로 넘긴다', async () => {
    const { router } = setupScreen({
      route: `${BASE}?view=items&ipw=7001&below=1`,
      dataRouter: true,
    });

    await waitFor(() =>
      expect(router?.state.location.pathname).toBe('/production/warehouse-replenishment-settings'),
    );
    expect(router?.state.location.search).toBe('?ipw=7001&below=1');
  });

  it('옛 진행 보기 주소(?view=progress&id=)는 목록에서 그 요청을 고른 채로 연다', async () => {
    const { router } = setupScreen({ route: `${BASE}?view=progress&id=2`, dataRouter: true });

    await waitFor(() => expect(router?.state.location.search).toBe('?id=2'));
    const detail = within(await screen.findByRole('region', { name: td.label }));
    expect(await detail.findByRole('heading', { name: 'SYN-MIR-02' })).toBeInTheDocument();
  });

  it('옛 도착 대기 보기 주소(?view=arrival&aw=)는 「도착 대기만」과 생산 창고 조건으로 연다', async () => {
    const { router } = setupScreen({ route: `${BASE}?view=arrival&aw=7001`, dataRouter: true });

    await waitFor(() => {
      const params = new URLSearchParams(router?.state.location.search);
      expect(params.get('view')).toBeNull();
      expect(params.get('unr')).toBe('1');
      expect(params.get('pw')).toBe('7001');
    });
    expect(await screen.findByRole('checkbox', { name: tp.filters.unreceived })).toBeChecked();
  });

  it('옛 요청 보기 주소(?view=request)는 오른쪽 칸에 보충 요청 작성 양식을 연다', async () => {
    const { router } = setupScreen({ route: `${BASE}?view=request`, dataRouter: true });

    await waitFor(() => expect(router?.state.location.search).toBe('?new=1'));
    expect(await screen.findByRole('heading', { name: t.request.title })).toBeInTheDocument();
  });
});
