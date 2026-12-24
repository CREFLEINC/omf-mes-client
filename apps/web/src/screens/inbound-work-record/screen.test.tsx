import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { PLANT, READY, ROUTE, workRecordStub } from './fixtures';
import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { InboundWorkRecordScreen } from './screen';

const t = messages.inboundWorkRecord;

const setup = (route = ROUTE) => {
  const stub = workRecordStub();
  renderWithProviders(
    <SessionProvider>
      <InboundWorkRecordScreen />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch: stub.fetch,
      route,
    },
  );
  return { ...stub, user: userEvent.setup() };
};

const listTable = () => screen.findByRole('table', { name: t.list.label });
const rowOf = async (inboundLotNo: string) => {
  const table = await listTable();
  const cell = await within(table).findByRole('button', { name: t.list.open(inboundLotNo) });
  return cell.closest('tr') as HTMLElement;
};

describe('W-01-16 입고 마감 — 목록', () => {
  it('US8-1 새 흐름(ON_FINALIZE) 입하 LOT 만 묻는다 — 이전 데이터는 나오지 않는다', async () => {
    const { recorded } = setup();

    await rowOf(READY.inboundLotNo);
    const lists = recorded.filter((call) => call.url.pathname === '/logistics/inbound-lots');
    expect(lists).toHaveLength(1);
    for (const call of lists) {
      expect(call.url.searchParams.get('erpSendModeCode')).toBe('ON_FINALIZE');
      expect(call.url.searchParams.get('plantId')).toBe('8401');
      expect(call.url.searchParams.get('receivingDateFrom')).toBe('2026-11-01');
      expect(call.url.searchParams.get('receivingDateTo')).toBe('2026-11-12');
    }
  });
});

describe('W-01-16 입고 마감 — 조회 조건', () => {
  const PLANT_2 = { ...PLANT, plantId: 8402, plantCode: 'G2', plantName: '합성 2공장' };
  const setupPlants = (route = ROUTE) => {
    const stub = workRecordStub({ plants: [PLANT, PLANT_2] });
    renderWithProviders(
      <SessionProvider>
        <InboundWorkRecordScreen />
      </SessionProvider>,
      {
        session: SYNTHETIC_SESSION,
        fetch: stub.fetch,
        route,
      },
    );
    return { ...stub, user: userEvent.setup() };
  };

  it('공장이 여럿이어도 공장 칸 · 「조건 더보기」가 없고 첫 공장으로 조회한다', async () => {
    const { recorded } = setupPlants();

    await rowOf(READY.inboundLotNo);
    expect(screen.queryByRole('combobox', { name: '공장' })).toBeNull();
    expect(screen.queryByRole('button', { name: messages.common.filterMore.open })).toBeNull();
    expect(
      recorded
        .filter((call) => call.url.pathname === '/logistics/inbound-lots')
        .every((call) => call.url.searchParams.get('plantId') === '8401'),
    ).toBe(true);
  });
});
