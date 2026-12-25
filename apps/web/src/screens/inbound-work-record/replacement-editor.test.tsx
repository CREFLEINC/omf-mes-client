import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { READY, ROUTE, detailOf, workRecordStub, type StubOptions } from './fixtures';
import type { ReplacementCandidate } from './forward-contract';
import { InboundWorkRecordScreen } from './screen';
import { allocatableQtyOf, allocatedQtyOf, checkReplacements } from './types';

const t = messages.inboundWorkRecord;
const tr = t.replacement;

const candidate = (overrides: Partial<ReplacementCandidate> = {}): ReplacementCandidate => ({
  goodsIssueId: 71,
  goodsIssueNo: 'GI-SYN-0071',
  issuedAt: '2026-12-20T02:00:00.000Z',
  returnPlanCode: 'EXCHANGE',
  replacementExpected: true,
  nonconformanceId: 31,
  nonconformanceNo: 'NC-SYN-0031',
  returnedQty: 60,
  thisLotQty: 0,
  maxQty: 60,
  withoutPo: false,
  ...overrides,
});

describe('교환품 수량 계산', () => {
  const lot = {
    receivedQty: 100,
    returnedQty: 20,
    unallocatedQty: 0,
    uomCode: 'EA',
    replacements: [
      {
        goodsIssueId: 71,
        goodsIssueNo: 'GI-SYN-0071',
        returnPlanCode: null,
        nonconformanceId: null,
        nonconformanceNo: null,
        qty: 10,
        auto: true,
        withoutPo: true,
      },
    ],
  };

  it('P/O 연결 한도에서 반품 수량과 P/O 없이 받는 교환 수량을 뺀다', () => {
    expect(allocatableQtyOf(lot)).toBe(70);
    expect(allocatedQtyOf(lot)).toBe(70);
  });

  it('P/O 없이 받는 교환품을 늘려 P/O 연결 자리가 모자라면 막는다', () => {
    const line = candidate({ withoutPo: true });

    expect(checkReplacements([line], { 71: '10' }, lot)).toEqual([]);
    expect(checkReplacements([line], { 71: '15' }, lot)).toEqual([
      { goodsIssueId: null, text: tr.overAllocated('70', '65', 'EA') },
    ]);
  });

  it('연결 가능 수량과 입하 수량을 넘으면 막는다', () => {
    const lines = [candidate(), candidate({ goodsIssueId: 72, goodsIssueNo: 'GI-SYN-0072' })];

    expect(checkReplacements(lines, { 71: '61', 72: '0' }, lot)).toEqual([
      { goodsIssueId: 71, text: tr.overLimit('GI-SYN-0071', '61', '60', 'EA') },
    ]);
    expect(checkReplacements(lines, { 71: '60', 72: '60' }, lot)).toEqual([
      { goodsIssueId: null, text: tr.overReceived('120', '100', 'EA') },
    ]);
  });
});

const setup = (options: StubOptions) => {
  const stub = workRecordStub({
    rows: [{ ...READY, returnedQty: 0, replacements: [] }],
    ...options,
  });
  renderWithProviders(
    <SessionProvider>
      <InboundWorkRecordScreen />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch: stub.fetch,
      route: `${ROUTE}&open=${String(READY.inboundLotId)}`,
    },
  );
  return { ...stub, user: userEvent.setup() };
};

const editQty = async (user: ReturnType<typeof userEvent.setup>, qty: string) => {
  const section = await screen.findByRole('region', { name: tr.title });
  await user.click(within(section).getByRole('button', { name: tr.edit }));
  const input = within(section).getByRole('textbox', { name: tr.qtyLabel('GI-SYN-0071') });
  await user.clear(input);
  await user.type(input, qty);
  return section;
};

describe('W-01-16 교환품 수정', () => {
  it('0 인 반품은 빼고 버전과 함께 전체를 보낸다', async () => {
    const { user, recorded } = setup({
      replacementCandidates: () => [
        candidate(),
        candidate({ goodsIssueId: 72, goodsIssueNo: 'GI-SYN-0072' }),
      ],
      putReplacements: () =>
        jsonResponse(detailOf({ ...READY, versionNo: 5, returnedQty: 0, replacements: [] })),
    });

    const section = await editQty(user, '40');
    expect(screen.getByRole('button', { name: t.detail.editMatch })).toBeDisabled();
    await user.click(within(section).getByRole('button', { name: tr.save }));

    expect(await screen.findByText(tr.saved(READY.inboundLotNo))).toBeVisible();
    const put = recorded.find((call) => call.method === 'PUT');
    expect(put?.url.pathname).toBe('/logistics/inbound-lots/9001/replacements');
    expect(put?.body).toEqual({
      versionNo: READY.versionNo,
      replacements: [{ goodsIssueId: 71, qty: 40 }],
    });
  });

  it('서버가 거절하면 서버 문구를 보이고 입력을 남긴다', async () => {
    const { user } = setup({
      replacementCandidates: () => [candidate()],
      putReplacements: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'replacements',
                code: 'RANGE',
                message: 'P/O 배정을 먼저 줄이세요.',
              },
            ],
          },
          { status: 400 },
        ),
    });

    const section = await editQty(user, '40');
    await user.click(within(section).getByRole('button', { name: tr.save }));

    expect(await within(section).findByText('P/O 배정을 먼저 줄이세요.')).toBeVisible();
    expect(within(section).getByRole('textbox')).toHaveValue('40');
  });
});
