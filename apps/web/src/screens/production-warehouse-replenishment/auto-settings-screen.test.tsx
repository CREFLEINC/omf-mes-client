import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AutoReplenishmentSettingsScreen } from './auto-settings-screen';
import { setupScreen, writesTo } from './test-fixtures';

const t = messages.productionWarehouseReplenishment;
const tt = t.runTime;
const ta = t.autoSettings;
const tc = t.runTimeConfirm;
const tr = t.runNow;
const B = 'SYN-PW-B 합성 생산창고 B';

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
  /* 공장 시각 2026-11-06 10:00 — 오늘 돈 창고가 없다. 「오늘 이미 실행」은 11-05 로 옮겨 본다(RUNS). */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-06T03:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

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

  it('고른 창고의 실행 시각을 지금보다 이르게 바꾸면 「1분 안에 실행」 확인 뒤 그 창고만 저장한다', async () => {
    const { user, writes } = setup(`${ROUTE}?ipw=7001`);
    const head = await detailHead();
    const save = screen.getByRole('button', { name: ta.warehouseSave(A) });
    expect(save).toBeDisabled();

    await user.click(head.getByRole('combobox', { name: tt.warehouseLabel(A) }));
    await user.click(await screen.findByRole('option', { name: tt.plantDefaultValue('01:00') }));

    await user.click(save);
    const dialog = within(await screen.findByRole('dialog', { name: tc.title }));
    expect(dialog.getByText(tc.runsSoon('01:00', '10:00'))).toBeInTheDocument();
    expect(writesTo(writes, 'PUT', '/replenishment-settings/warehouses/7001')).toHaveLength(0);

    await user.click(dialog.getByRole('button', { name: tc.confirm }));
    await waitFor(() =>
      expect(writesTo(writes, 'PUT', '/replenishment-settings/warehouses/7001')).toHaveLength(1),
    );
    expect(writesTo(writes, 'PUT', '/replenishment-settings/warehouses/7001')[0]?.body).toEqual({
      runTime: null,
      versionNo: 2,
    });
    expect(writesTo(writes, 'POST', '/app/operation-policies')).toHaveLength(0);
  });

  it('오늘 새 시각에 돌 창고면 확인 없이 바로 저장하고, 확인 창에서 [취소]하면 저장하지 않는다', async () => {
    const { user, writes } = setup(`${ROUTE}?ipw=7001`);
    const head = await detailHead();
    await user.click(head.getByRole('combobox', { name: tt.warehouseLabel(A) }));
    await user.click(await screen.findByRole('option', { name: '23:30' }));
    await user.click(screen.getByRole('button', { name: ta.warehouseSave(A) }));
    await waitFor(() =>
      expect(writesTo(writes, 'PUT', '/replenishment-settings/warehouses/7001')).toHaveLength(1),
    );
    expect(screen.queryByRole('dialog', { name: tc.title })).not.toBeInTheDocument();

    /* 하루 뒤로 돌려 B 의 정해진 시각 실행(11-05)이 「오늘」이 되게 한다. */
    vi.setSystemTime(new Date('2026-11-05T03:00:00Z'));
    await user.click(
      screen.getByRole('button', { name: ta.pickLabel('SYN-PW-B 합성 생산창고 B') }),
    );
    const headB = await detailHead();
    await user.click(
      headB.getByRole('combobox', { name: tt.warehouseLabel('SYN-PW-B 합성 생산창고 B') }),
    );
    await user.click(await screen.findByRole('option', { name: '23:30' }));
    await user.click(
      screen.getByRole('button', { name: ta.warehouseSave('SYN-PW-B 합성 생산창고 B') }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: tc.title }));
    expect(dialog.getByText(tc.ranToday('01:00', '23:30'))).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: tc.cancel }));
    expect(screen.queryByRole('dialog', { name: tc.title })).not.toBeInTheDocument();
    expect(writesTo(writes, 'PUT', '/replenishment-settings/warehouses/7002')).toHaveLength(0);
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
    /* 공장 기본을 따르는 창고 B 는 오늘 아직 안 돌았고 02:30 은 지금보다 이르다. */
    const dialog = within(await screen.findByRole('dialog', { name: tc.title }));
    expect(dialog.getByText(tc.plantRunsSoon(1, '10:00'))).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: tc.confirm }));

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

  it('[지금 실행]은 확인 창에서 [실행]을 눌러야 그 창고 하나를 돌린다', async () => {
    const { user, writes } = setup(`${ROUTE}?ipw=7001`);
    await detailHead();
    await user.click(screen.getByRole('button', { name: tr.actionLabel(A) }));
    const dialog = within(await screen.findByRole('dialog', { name: tr.title }));
    expect(dialog.getByText(tr.lead(A))).toBeInTheDocument();
    expect(writesTo(writes, 'POST', '/warehouses/7001:run')).toHaveLength(0);

    await user.click(dialog.getByRole('button', { name: tr.confirm }));
    await waitFor(() => expect(writesTo(writes, 'POST', '/warehouses/7001:run')).toHaveLength(1));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: tr.title })).not.toBeInTheDocument(),
    );
  });

  it('오늘 이미 돈 창고는 확인 창의 [저장 후 지금 실행]으로 저장한 뒤 이어서 돌린다', async () => {
    vi.setSystemTime(new Date('2026-11-05T03:00:00Z'));
    const { user, writes } = setup(`${ROUTE}?ipw=7002`);
    const head = await detailHead();
    await user.click(head.getByRole('combobox', { name: tt.warehouseLabel(B) }));
    await user.click(await screen.findByRole('option', { name: '23:30' }));
    await user.click(screen.getByRole('button', { name: ta.warehouseSave(B) }));
    const dialog = within(await screen.findByRole('dialog', { name: tc.title }));
    await user.click(dialog.getByRole('button', { name: tc.saveAndRun }));

    await waitFor(() => expect(writesTo(writes, 'POST', '/warehouses/7002:run')).toHaveLength(1));
    const order = writes.map((write) => `${write.method} ${write.url.pathname}`);
    expect(order.findIndex((line) => line.endsWith('/warehouses/7002'))).toBeLessThan(
      order.findIndex((line) => line.endsWith('/warehouses/7002:run')),
    );
  });

  it('지금보다 이른 시각 확인 창에는 [저장 후 지금 실행]이 없다 — 저장만으로 곧 돈다', async () => {
    const { user } = setup(`${ROUTE}?ipw=7001`);
    const head = await detailHead();
    await user.click(head.getByRole('combobox', { name: tt.warehouseLabel(A) }));
    await user.click(await screen.findByRole('option', { name: '08:00' }));
    await user.click(screen.getByRole('button', { name: ta.warehouseSave(A) }));
    const dialog = within(await screen.findByRole('dialog', { name: tc.title }));
    expect(dialog.queryByRole('button', { name: tc.saveAndRun })).not.toBeInTheDocument();
  });
});
