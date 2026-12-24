import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import type { SelectedLotSnapshot } from './candidate-model';
import { AffectedProductionLotsSection, MaterialDefectPane } from './material-defect-pane';

const LOT: SelectedLotSnapshot = {
  lotId: 8101,
  lotNo: 'MLOT-8101',
  itemId: 3001,
  versionNo: 4,
  uomId: 1,
  lotStatusCode: 'NORMAL',
};

type PostMode = 'ok' | 'reject' | 'fail-8102-once' | 'hang-8102';

const SelectionHarness = ({ initial }: { initial: SelectedLotSnapshot[] }) => {
  const [selection, setSelection] = useState(initial);
  return (
    <>
      <button type="button" onClick={() => setSelection((current) => current.slice(0, -1))}>
        마지막 선택 풀기
      </button>
      <MaterialDefectPane selection={selection} isLocked={false} />
      <AffectedProductionLotsSection selection={selection} />
    </>
  );
};

const renderPane = (
  selection: SelectedLotSnapshot[],
  detailUomId: number | null = 7,
  rejectLot = false,
  postMode: PostMode = rejectLot ? 'reject' : 'ok',
) => {
  const writes: Request[] = [];
  let failed8102 = false;
  const stubFetch: StubFetch = async (request) => {
    const path = new URL(request.url).pathname;

    if (path === '/quality/defect-codes') {
      return jsonResponse({
        items: [
          { defectCodeId: 11, defectCode: 'D-SCR', defectName: '긁힘', parentDefectCodeId: null },
        ],
        page: { page: 1, size: 200, total: 1 },
      });
    }
    if (path === '/trace/lots/8101/affected-production-lots') {
      return jsonResponse({
        basis: 'WORK_ORDER_ESTIMATE',
        workOrders: [{ workOrderId: 41, workOrderNo: 'WO-41' }],
        items: [
          {
            lotId: 90,
            lotNo: 'PLOT-90',
            itemId: 7,
            statusCode: 'INSPECTION_PENDING',
            workOrderId: 41,
            workOrderNo: 'WO-41',
          },
        ],
      });
    }
    if (path === '/trace/lots/8101') {
      return jsonResponse({
        lot: {
          lotId: 8101,
          lotNo: 'MLOT-8101',
          itemId: 3001,
          lotTypeCode: 'PRODUCTION',
          statusCode: 'NORMAL',
          initialQty: 50,
          uomId: detailUomId,
          sourceTypeCode: 'WORK_ORDER',
          sourceId: 41,
        },
      });
    }
    if (path === '/mdm/code-values') {
      return jsonResponse({
        items: [
          { codeValueId: 22, code: 'INSPECTION_PENDING', codeName: '검사 대기', isActive: true },
        ],
        page: { page: 1, size: 100, total: 1 },
      });
    }
    if (request.method === 'POST' && path === '/quality/defect-records' && postMode !== 'ok') {
      const body = (await request.clone().json()) as { lotId: number };
      if (postMode === 'hang-8102' && body.lotId === 8102) {
        writes.push(request.clone());
        return new Promise<Response>(() => undefined);
      }
      if (postMode === 'fail-8102-once' && body.lotId === 8102 && !failed8102) {
        failed8102 = true;
        writes.push(request.clone());
        return jsonResponse({ message: 'synthetic' }, { status: 503 });
      }
    }
    if (request.method === 'POST' && path === '/quality/defect-records' && postMode === 'reject') {
      writes.push(request.clone());
      return jsonResponse(
        {
          errors: [
            {
              scope: 'field',
              field: 'lotId',
              code: 'INVALID',
              message: '투입 기록이 없는 LOT 입니다.',
            },
          ],
        },
        { status: 400 },
      );
    }
    if (request.method === 'POST' && path === '/quality/defect-records') {
      writes.push(request.clone());
      return jsonResponse({ defectRecordId: 1 }, { status: 201 });
    }

    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  renderWithProviders(<SelectionHarness initial={selection} />, { fetch: stubFetch });

  return { writes };
};

type User = ReturnType<typeof userEvent.setup>;

const fillRow = async (
  user: User,
  qty: string,
  lotNo = 'MLOT-8101',
  description?: string,
): Promise<void> => {
  const code = await screen.findByRole('combobox', { name: `${lotNo} 불량 유형` });
  await waitFor(() => expect(code).toBeEnabled());
  await user.click(code);
  await user.click(await screen.findByRole('option', { name: 'D-SCR · 긁힘' }));
  await user.type(screen.getByRole('textbox', { name: `${lotNo} 불량 수량` }), qty);
  if (description !== undefined)
    await user.type(screen.getByRole('textbox', { name: `${lotNo} 불량 내용` }), description);
};

const confirmDefect = async (user: User, count = 1): Promise<void> => {
  const submit = screen.getByRole('button', { name: '불량 등록' });
  await waitFor(() => expect(submit).toBeEnabled());
  await user.click(submit);
  const confirm = await screen.findByRole('dialog', {
    name: `불량 내역 ${String(count)}건을 등록하시겠습니까?`,
  });
  await user.click(within(confirm).getByRole('button', { name: '불량 등록' }));
};

describe('MaterialDefectPane (W-03-03)', () => {
  it('입력이 없으면 [불량 등록]이 잠기고, 확인 화면의 [수정]으로는 등록하지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderPane([LOT]);
    expect(await screen.findByRole('button', { name: '불량 등록' })).toBeDisabled();
    await fillRow(user, '2');
    const submit = screen.getByRole('button', { name: '불량 등록' });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    const confirm = await screen.findByRole('dialog', {
      name: '불량 내역 1건을 등록하시겠습니까?',
    });
    expect(within(confirm).getByText('MLOT-8101')).toBeVisible();
    expect(within(confirm).getByText('D-SCR · 긁힘')).toBeVisible();
    await user.click(within(confirm).getByRole('button', { name: '수정' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('textbox', { name: 'MLOT-8101 불량 수량' })).toHaveValue('2');
    expect(writes).toHaveLength(0);
  });

  it('목록에 단위가 없으면 LOT 상세의 단위로 불량을 기록한다', async () => {
    const user = userEvent.setup();
    const { uomId: _omit, ...withoutUom } = LOT;
    const { writes } = renderPane([withoutUom]);
    await fillRow(user, '2');
    await confirmDefect(user);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await writes[0]?.json()).toMatchObject({ lotId: 8101, uomId: 7, defectQty: 2 });
  });

  it('자재 불량을 계정 세션으로 기록한다 — 사번 헤더를 싣지 않는다', async () => {
    const user = userEvent.setup();
    const { writes } = renderPane([LOT]);
    await fillRow(user, '2');
    await confirmDefect(user);

    await waitFor(() => expect(writes).toHaveLength(1));
    const [record] = writes;
    expect(record?.headers.get('X-Worker-No')).toBeNull();
    expect(await record?.json()).toMatchObject({
      sourceCode: 'MATERIAL',
      lotId: LOT.lotId,
      defectCodeId: 11,
      defectQty: 2,
      uomId: 1,
    });
  });

  it('기록이 성공하면 줄을 비우고 「등록 완료 1건」을 보인다', async () => {
    const user = userEvent.setup();
    const { writes } = renderPane([LOT]);
    await fillRow(user, '5', 'MLOT-8101', '찍힘');
    await confirmDefect(user);

    await waitFor(() => expect(screen.getByText('등록 완료 1건')).toBeVisible());
    expect(screen.getByRole('textbox', { name: 'MLOT-8101 불량 수량' })).toHaveValue('');
    expect(await screen.findByText('등록되었습니다.')).toBeInTheDocument();
    expect(await writes[0]?.clone().json()).toMatchObject({ defectDescription: '찍힘' });
    expect(writes).toHaveLength(1);
    expect(screen.getByRole('button', { name: '불량 등록' })).toBeDisabled();
  });

  it('여러 LOT — 바닥 [불량 등록] 한 번으로 입력한 줄을 모두 등록한다', async () => {
    const user = userEvent.setup();
    const second = { ...LOT, lotId: 8102, lotNo: 'MLOT-8102' };
    const { writes } = renderPane([LOT, second]);

    await fillRow(user, '2', 'MLOT-8101');
    await fillRow(user, '3', 'MLOT-8102');
    expect(writes).toHaveLength(0);
    await confirmDefect(user, 2);

    await waitFor(() => expect(writes).toHaveLength(2));
    const bodies = await Promise.all(writes.map((request) => request.json()));
    expect(bodies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ lotId: 8101, defectQty: 2 }),
        expect.objectContaining({ lotId: 8102, defectQty: 3 }),
      ]),
    );
    await waitFor(() => expect(screen.getAllByText('등록 완료 1건')).toHaveLength(2));
    expect(await screen.findAllByText('등록되었습니다.')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '불량 등록' })).toBeDisabled();
  });

  it('빈 줄은 보내지 않고, 확인 화면에 등록하지 않는 LOT 수를 알린다', async () => {
    const user = userEvent.setup();
    const { writes } = renderPane([LOT, { ...LOT, lotId: 8102, lotNo: 'MLOT-8102' }]);
    await fillRow(user, '2', 'MLOT-8102');
    const submit = screen.getByRole('button', { name: '불량 등록' });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    const confirm = await screen.findByRole('dialog', {
      name: '불량 내역 1건을 등록하시겠습니까?',
    });
    expect(within(confirm).getByText('MLOT-8102')).toBeVisible();
    expect(within(confirm).queryByText('MLOT-8101')).toBeNull();
    await user.click(within(confirm).getByRole('button', { name: '불량 등록' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(await writes[0]?.json()).toMatchObject({ lotId: 8102 });
  });

  it('여러 LOT 중 실패한 LOT 만 남고, 다시 누르면 그 LOT 만 같은 내용 · 같은 멱등 키로 보낸다', async () => {
    const user = userEvent.setup();
    const { writes } = renderPane(
      [LOT, { ...LOT, lotId: 8102, lotNo: 'MLOT-8102' }],
      7,
      false,
      'fail-8102-once',
    );
    await fillRow(user, '2', 'MLOT-8101');
    await fillRow(user, '3', 'MLOT-8102');
    await confirmDefect(user, 2);

    await waitFor(() => expect(screen.getByText('등록 완료 1건')).toBeVisible());
    expect(screen.getByRole('textbox', { name: 'MLOT-8102 불량 수량' })).toHaveValue('3');
    await confirmDefect(user, 1);

    await waitFor(() => expect(screen.getAllByText('등록 완료 1건')).toHaveLength(2));
    const tries = writes.filter((request) => request.url.includes('defect-records'));
    const bodies = await Promise.all(tries.map((request) => request.clone().json()));
    const for8102 = tries.filter((_, index) => (bodies[index] as { lotId: number }).lotId === 8102);
    expect(for8102).toHaveLength(2);
    expect(for8102[0]?.headers.get('Idempotency-Key')).toBe(
      for8102[1]?.headers.get('Idempotency-Key'),
    );
    const sent8102 = bodies.filter((body) => (body as { lotId: number }).lotId === 8102);
    expect(sent8102[0]).toEqual(sent8102[1]);
  });
});
