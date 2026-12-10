import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../test/api-harness';
import { AutoReplenishmentSettingsScreen } from './auto-settings-screen';
import { SETTINGS, setupScreen, writesTo, type SetupOptions } from './test-fixtures';

const t = messages.productionWarehouseReplenishment;
const ta = t.autoSettings;
const tz = t.auto;
const th = t.history;

const ROUTE = '/production/warehouse-replenishment-settings';
const A = 'SYN-PW-A 합성 생산창고 A';
const B = 'SYN-PW-B 합성 생산창고 B';

const setup = (route: string, options: SetupOptions = {}) =>
  setupScreen({ route, screen: <AutoReplenishmentSettingsScreen />, ...options });

const detailHead = async () =>
  within(await screen.findByLabelText(ta.detailLabel, { selector: 'dl' }));

const listRow = async (name: string) => {
  const table = within(await screen.findByRole('table', { name: ta.listLabel }));
  const row = table.getByText(name).closest('tr');
  if (row === null) throw new Error(`${name} 줄이 없다`);
  return within(row);
};

describe('자동 보충 켜고 끄기 (사용자 결정 2026-12-10)', () => {
  /* 공장 시각 2026-11-06 10:00. B 는 공장 기본 01:00 이라 오늘 시각이 이미 지났다. */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-06T03:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('목록 「자동 보충」 열에 창고마다 켜짐 · 꺼짐', async () => {
    setup(ROUTE);
    expect((await listRow(A)).getByText(tz.on)).toBeInTheDocument();
    expect((await listRow(B)).getByText(tz.off)).toBeInTheDocument();
  });

  it('오늘 시각이 지난 창고를 켜면 두 가지 중 고른다 — 처음은 「지금 한 번 실행하고 내일부터」', async () => {
    const { user, writes } = setup(`${ROUTE}?ipw=7002`);
    const head = await detailHead();
    await user.click(head.getByRole('switch', { name: tz.switchLabel(B) }));

    const dialog = within(await screen.findByRole('dialog', { name: tz.onTitle(B) }));
    expect(dialog.getByRole('radio', { name: new RegExp(tz.startNow('01:00')) })).toBeChecked();
    expect(writesTo(writes, 'PUT', '/warehouses/7002/auto')).toHaveLength(0);

    await user.click(dialog.getByRole('button', { name: tz.confirmOn }));
    await waitFor(() => expect(writesTo(writes, 'PUT', '/warehouses/7002/auto')).toHaveLength(1));
    expect(writesTo(writes, 'PUT', '/warehouses/7002/auto')[0]?.body).toEqual({
      enabled: true,
      start: 'NOW',
      versionNo: 1,
    });
  });

  it('「내일부터」를 고르면 TOMORROW 로 보낸다', async () => {
    const { user, writes } = setup(`${ROUTE}?ipw=7002`);
    await user.click((await detailHead()).getByRole('switch', { name: tz.switchLabel(B) }));
    const dialog = within(await screen.findByRole('dialog', { name: tz.onTitle(B) }));
    await user.click(dialog.getByRole('radio', { name: new RegExp(tz.startTomorrow('01:00')) }));
    await user.click(dialog.getByRole('button', { name: tz.confirmOn }));
    await waitFor(() => expect(writesTo(writes, 'PUT', '/warehouses/7002/auto')).toHaveLength(1));
    expect(writesTo(writes, 'PUT', '/warehouses/7002/auto')[0]?.body).toMatchObject({
      start: 'TOMORROW',
    });
    expect(await screen.findByText(tz.toastOnTomorrow)).toBeInTheDocument();
  });

  it('아직 시각 전이면 「오늘부터」로 켜고, 그사이 시각이 지나 서버가 거절하면 두 가지 고르기로 바꿔 새 키로 보낸다', async () => {
    let calls = 0;
    const { user, writes } = setup(`${ROUTE}?ipw=7002`, {
      settings: {
        ...SETTINGS,
        warehouses: SETTINGS.warehouses.map((row) =>
          row.warehouseId === 7002 ? { ...row, runTime: '23:30', effectiveRunTime: '23:30' } : row,
        ),
      },
      respondWrite: (_method, path) => {
        if (!path.endsWith('/auto')) return undefined;
        calls += 1;
        return calls === 1
          ? jsonResponse(
              { code: 'REPLENISHMENT_RUN_TIME_PASSED', message: 'passed' },
              { status: 409 },
            )
          : undefined;
      },
    });
    await user.click((await detailHead()).getByRole('switch', { name: tz.switchLabel(B) }));
    const first = within(await screen.findByRole('dialog', { name: tz.onTitle(B) }));
    expect(first.getByText(new RegExp(tz.onToday('23:30')))).toBeInTheDocument();
    expect(first.queryByRole('radio')).not.toBeInTheDocument();
    await user.click(first.getByRole('button', { name: tz.confirmOn }));

    const second = within(await screen.findByRole('dialog', { name: tz.onTitle(B) }));
    expect(
      await second.findByRole('radio', { name: new RegExp(tz.startNow('23:30')) }),
    ).toBeChecked();
    await user.click(second.getByRole('button', { name: tz.confirmOn }));
    await waitFor(() => expect(writesTo(writes, 'PUT', '/warehouses/7002/auto')).toHaveLength(2));
    const [sentFirst, sentSecond] = writesTo(writes, 'PUT', '/warehouses/7002/auto');
    expect(sentFirst?.body).toMatchObject({ start: 'TODAY' });
    expect(sentSecond?.body).toMatchObject({ start: 'NOW' });
    expect(sentSecond?.key).not.toBe(sentFirst?.key);
  });

  it('켜진 창고를 끄면 확인 뒤 start 없이 보낸다', async () => {
    const { user, writes } = setup(`${ROUTE}?ipw=7001`);
    await user.click((await detailHead()).getByRole('switch', { name: tz.switchLabel(A) }));
    const dialog = within(await screen.findByRole('dialog', { name: tz.offTitle(A) }));
    expect(dialog.getByText(tz.offLead('07:00'))).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: tz.confirmOff }));
    await waitFor(() => expect(writesTo(writes, 'PUT', '/warehouses/7001/auto')).toHaveLength(1));
    expect(writesTo(writes, 'PUT', '/warehouses/7001/auto')[0]?.body).toEqual({
      enabled: false,
      versionNo: 2,
    });
    expect(await screen.findByText(tz.toastOff)).toBeInTheDocument();
  });

  it('서버 비상 스위치가 꺼져 있으면 상세 위에 알리고 켜진 창고에 「서버에서 꺼짐」', async () => {
    setup(`${ROUTE}?ipw=7001`, { settings: { ...SETTINGS, serverEnabled: false } });
    expect(await screen.findByText(tz.serverOffBanner)).toBeInTheDocument();
    expect((await listRow(A)).getByText(tz.serverOff)).toBeInTheDocument();
    expect((await listRow(B)).queryByText(tz.serverOff)).not.toBeInTheDocument();
  });

  it('[기록 보기]는 실행 줄과 켜고 끈 줄을 함께 보인다', async () => {
    const { user } = setup(`${ROUTE}?ipw=7001`, {
      warehouseHistory: [
        {
          kind: 'SETTING',
          at: '2026-11-06T02:40:00Z',
          userName: '관리자',
          replenishmentRunId: null,
          triggerCode: null,
          status: null,
          createdRequestCount: null,
          checkedItemCount: null,
          errorText: null,
          changeCode: 'AUTO_ON',
          startCode: 'TOMORROW',
          autoFrom: '2026-11-07',
          runTimeBefore: null,
          runTimeAfter: null,
        },
        {
          kind: 'RUN',
          at: '2026-11-05T18:00:00Z',
          userName: null,
          replenishmentRunId: 31,
          triggerCode: 'SCHEDULED',
          status: 'DONE',
          createdRequestCount: 0,
          checkedItemCount: 3,
          errorText: null,
          changeCode: null,
          startCode: null,
          autoFrom: null,
          runTimeBefore: null,
          runTimeAfter: null,
        },
      ],
    });
    await detailHead();
    await user.click(screen.getByRole('button', { name: t.runs.showLogLabel(A) }));
    const table = within(await screen.findByRole('table', { name: th.listLabel }));
    expect(table.getByText(th.autoOn.TOMORROW)).toBeInTheDocument();
    expect(table.getByText(th.done(0))).toBeInTheDocument();
    expect(table.getByText(th.kinds.SCHEDULED)).toBeInTheDocument();
  });
});
