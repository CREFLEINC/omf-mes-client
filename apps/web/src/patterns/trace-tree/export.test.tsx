import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messages } from '@omf-mes/i18n';
import { describe, expect, it, vi } from 'vitest';

import { TraceExportButton } from './export';
import type { ListEntry } from './lot-list-state';
import type { TraceLotRow } from './types';

const t = messages.traceTree;

const row = (lotId: number): TraceLotRow => ({
  lot: {
    lotId,
    lotNo: `LOT-${String(lotId)}`,
    lotTypeCode: 'PRODUCTION',
    statusCode: 'NORMAL',
    lifecycleStatusCode: 'ACTIVE',
  },
  item: { itemId: 1, code: 'ITEM-A', name: '품목 A' },
  qty: 1,
  uomCode: 'EA',
  partner: null,
  inboundLotNo: null,
  sortDate: null,
  sortDateKind: null,
});

const entry = (lotId: number, serialNo: string | null = null): ListEntry => ({
  row: row(lotId),
  source: null,
  serialNo,
});

const setup = (
  props: Partial<Parameters<typeof TraceExportButton>[0]> = {},
  run = vi.fn(() => Promise.resolve()),
) => {
  render(
    <TraceExportButton
      direction="FORWARD"
      entries={[entry(1), entry(2)]}
      total={null}
      run={run}
      {...props}
    />,
  );
  return run;
};

describe('엑셀 내보내기 단추', () => {
  it('US4-1 누르면 지금 목록의 LOT 으로 바로 받는다', async () => {
    const run = setup();
    await userEvent.click(screen.getByRole('button', { name: t.export }));
    expect(run).toHaveBeenCalledWith({ lotIds: [1, 2], serialNos: {} });
  });

  it('US4-2 조건 결과를 다 불러오지 않았으면 「지금 목록에 보이는 n개」 확인 뒤 받는다', async () => {
    const run = setup({ total: 150 });
    await userEvent.click(screen.getByRole('button', { name: t.export }));
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toHaveTextContent(t.exporting.body(2));
    expect(screen.getByRole('dialog')).toHaveTextContent(t.exporting.partial(2, 150));
    await userEvent.click(screen.getByRole('button', { name: t.exporting.confirm }));
    expect(run).toHaveBeenCalledTimes(1);
  });
});
