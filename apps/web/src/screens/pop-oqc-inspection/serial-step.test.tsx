import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { deferred } from '../../test/deferred';
import type { SerialRow } from '../oqc-inspection/serials';
import { PopSerialDialog } from './serial-step';

type OqcSerialScan = components['schemas']['OqcSerialScan'];

const t = messages.oqcInspection.serials;
const pop = messages.popOqcInspection.serial;

const scan: OqcSerialScan = {
  serialNumberId: 11,
  serialNo: 'SN-0011',
  itemId: 7,
  itemCode: 'AAR4',
  itemName: '오토 리와인더',
  lotId: 50,
  lotNo: 'L-50',
  pickedRequests: [
    {
      inspectionRequestId: 1,
      inspectionRequestNo: 'IRQ-1',
      shipmentRequestId: 30,
      statusCode: 'IN_PROGRESS',
    },
  ],
};

const Harness = ({ onSubmit }: { onSubmit: () => void }) => {
  const [rows, setRows] = useState<SerialRow[]>([]);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <PopSerialDialog
        inspectionRequestId={1}
        itemId={7}
        rows={rows}
        onChange={setRows}
        disabled={false}
        onClose={() => undefined}
      />
    </form>
  );
};

describe('POP 시리얼 검사 기록 창', () => {
  it('스캔(Enter)하면 한 줄이 붙고 판정 폼은 제출되지 않는다 — NG 로 바꿀 수 있다', async () => {
    const stubFetch: StubFetch = async (request) =>
      new URL(request.url).pathname === '/quality/oqc-serials/SN-0011'
        ? jsonResponse(scan)
        : jsonResponse({ message: '없음' }, { status: 404 });
    const onSubmit = vi.fn();
    renderWithProviders(<Harness onSubmit={onSubmit} />, { fetch: stubFetch });
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(t.scanLabel), 'SN-0011{Enter}');

    expect(await screen.findByText('SN-0011')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: t.ng }));
    expect(screen.getByRole('button', { name: t.ng })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(pop.count(1, 1))).toBeInTheDocument();
  });

  it('조회하는 사이 스캔한 시리얼을 순서대로 모두 붙이고 실패하면 처리하지 못한 번호를 남긴다', async () => {
    const asked: string[] = [];
    const first = deferred<undefined>();
    const failing = deferred<undefined>();
    const stubFetch: StubFetch = async (request) => {
      const serialNo = new URL(request.url).pathname.split('/').at(-1) ?? '';
      asked.push(serialNo);
      if (serialNo === 'SN-1') await first.promise;
      if (serialNo === 'SN-4') {
        await failing.promise;
        return jsonResponse({}, { status: 500 });
      }
      return jsonResponse({ ...scan, serialNo, serialNumberId: Number(serialNo.slice(3)) });
    };
    renderWithProviders(<Harness onSubmit={vi.fn()} />, { fetch: stubFetch });
    const user = userEvent.setup();
    const field = screen.getByLabelText(t.scanLabel);

    await user.type(field, 'SN-1{Enter}SN-2{Enter}SN-3{Enter}');
    expect(asked).toEqual(['SN-1']);
    first.resolve(undefined);
    expect(await screen.findByText(pop.count(3, 0))).toBeInTheDocument();

    await user.type(field, 'SN-4{Enter}SN-5{Enter}');
    failing.resolve(undefined);
    expect(await screen.findByText(t.lookupFailed)).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByText(messages.popUniform.scan.missed(2, 'SN-4, SN-5')),
      ).toBeInTheDocument();
    });
  });
});
