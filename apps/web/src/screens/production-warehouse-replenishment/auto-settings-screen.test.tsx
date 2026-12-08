import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AutoReplenishmentSettingsScreen } from './auto-settings-screen';
import { setupScreen, writesTo } from './test-fixtures';

const t = messages.productionWarehouseReplenishment;
const tt = t.runTime;
const ta = t.autoSettings;

const ROUTE = '/production/warehouse-replenishment-settings';
const A = 'SYN-PW-A 합성 생산창고 A';

const setup = (route = ROUTE) =>
  setupScreen({ route, screen: <AutoReplenishmentSettingsScreen />, dataRouter: true });

const warehouseRow = async (name: string) => {
  const table = within(await screen.findByRole('table', { name: ta.listLabel }));
  const row = table.getByText(name).closest('tr');
  if (row === null) throw new Error(`${name} 줄이 없다`);
  return within(row);
};

/** 고른 창고의 머리 격자 표(DetailHead 의 dl). */
const detailHead = async () =>
  within(await screen.findByLabelText(ta.detailLabel, { selector: 'dl' }));

describe('자동 보충 설정 탭 — 입고 관리 짜임(안 A)', () => {
  it('왼쪽은 생산 창고마다 실행 시각, 고르기 전 오른쪽은 고르라는 안내 — 고르면 주소(ipw)에 남고 그 창고 상세가 선다', async () => {
    const { user, router } = setup();

    expect((await warehouseRow(A)).getByText('07:00')).toBeInTheDocument();
    expect((await warehouseRow('SYN-PW-B 합성 생산창고 B')).getByText('01:00')).toBeInTheDocument();
    expect(screen.getByText(ta.pickTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: ta.pickLabel(A) }));
    await waitFor(() => expect(router?.state.location.search).toBe('?ipw=7001'));
    const head = await detailHead();
    expect(head.getByText(A)).toBeInTheDocument();
    expect(head.getByRole('combobox', { name: tt.warehouseLabel(A) })).toHaveTextContent('07:00');
    /* 관리 품목은 고른 창고의 것이 아래에 선다. */
    expect(await screen.findByRole('table', { name: t.items.listLabel })).toBeInTheDocument();
  });

  it('고른 창고의 실행 시각을 바꾸면 「오늘 이미 실행했으면 내일부터」 안내 뒤 그 창고만 저장한다', async () => {
    const { user, writes } = setup(`${ROUTE}?ipw=7001`);
    const head = await detailHead();
    const save = screen.getByRole('button', { name: ta.warehouseSave(A) });
    expect(save).toBeDisabled();

    await user.click(head.getByRole('combobox', { name: tt.warehouseLabel(A) }));
    await user.click(await screen.findByRole('option', { name: tt.plantDefaultValue('01:00') }));
    expect(screen.getByText(tt.changedNote)).toBeInTheDocument();

    await user.click(save);
    await waitFor(() =>
      expect(writesTo(writes, 'PUT', '/replenishment-settings/warehouses/7001')).toHaveLength(1),
    );
    expect(writesTo(writes, 'PUT', '/replenishment-settings/warehouses/7001')[0]?.body).toEqual({
      runTime: null,
      versionNo: 2,
    });
    expect(writesTo(writes, 'POST', '/app/operation-policies')).toHaveLength(0);
  });

  it('공장 기본 시각은 조회 상자 오른쪽 끝에서 고쳐 저장한다 — 창고 시각은 건드리지 않는다', async () => {
    const { user, writes } = setup();
    const filters = within(await screen.findByRole('region', { name: ta.filterLabel }));

    expect(filters.getByRole('combobox', { name: tt.plantDefault })).toHaveTextContent('01:00');
    const save = filters.getByRole('button', { name: ta.plantSave });
    expect(save).toBeDisabled();

    await user.click(filters.getByRole('combobox', { name: tt.plantDefault }));
    await user.click(await screen.findByRole('option', { name: '02:30' }));
    await user.click(save);

    await waitFor(() =>
      expect(writesTo(writes, 'POST', '/app/operation-policies')).toHaveLength(1),
    );
    expect(writesTo(writes, 'POST', '/app/operation-policies')[0]?.body).toMatchObject({
      policyCode: 'REPLENISHMENT_RUN_TIME',
      plantId: 8401,
      valueText: '02:30',
    });
    expect(writesTo(writes, 'PUT', '/replenishment-settings/warehouses/7001')).toHaveLength(0);
    expect(writesTo(writes, 'PUT', '/replenishment-settings/warehouses/7002')).toHaveLength(0);
  });
});
