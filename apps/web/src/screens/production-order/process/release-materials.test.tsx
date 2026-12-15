import { useState } from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { messages } from '@omf-mes/i18n';
import {
  ReleaseMaterials,
  materialCheckOf,
  useReleaseMaterials,
  stockQuantity,
  normalizedRate,
  editableRate,
  type MaterialRequirement,
} from './release-materials';
const c = messages.erpWorkOrderFlow.process.release.checks;
const row: MaterialRequirement = {
  bomComponentId: 1,
  itemId: 2,
  itemCode: 'SYN-RESIN',
  itemName: '시험 자재',
  bomQty: 367,
  bomUomId: 1,
  bomUomCode: 'GR',
  stockUomId: 2,
  stockUomCode: 'KG',
  stockUomScale: 3,
  stockQty: 0.367,
  conversionSource: 'COMMON',
  conversionRate: 1000,
  confirmationRequired: true,
};
const Harness = () => {
  const review = useReleaseMaterials([{ workOrderId: 1, workOrderNo: 'SYN-WO' }], true);
  return (
    <>
      <ReleaseMaterials review={review} />
      <button disabled={!review.ready}>배포</button>
      <output aria-label="배포 본문">{JSON.stringify(review.confirmations)}</output>
    </>
  );
};
describe('자재 환산 확인', () => {
  it('선택한 자재만 표시하되 다른 작업지시 입력과 전체 검증은 보존한다', async () => {
    const user = userEvent.setup();
    const Selected = () => {
      const [id, setId] = useState(1);
      const review = useReleaseMaterials(
        [
          { workOrderId: 1, workOrderNo: 'SYN-WO-1' },
          { workOrderId: 2, workOrderNo: 'SYN-WO-2' },
        ],
        true,
      );
      return (
        <>
          <button onClick={() => setId(id === 1 ? 2 : 1)}>다른 작업지시</button>
          <ReleaseMaterials review={review} workOrderId={id} />
          <button disabled={!review.ready}>전체 배포</button>
        </>
      );
    };
    renderWithProviders(<Selected />, {
      fetch: async () =>
        jsonResponse({
          items: [{ ...row, conversionSource: 'NONE', conversionRate: null, stockQty: null }],
        }),
    });
    const input = await screen.findByRole('textbox', { name: /환산 비율/ });
    await user.type(input, '2');
    expect(screen.getByRole('button', { name: '전체 배포' })).toBeDisabled();
    expect(screen.queryByRole('region', { name: 'SYN-WO-2 자재 소요' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '다른 작업지시' }));
    await user.type(await screen.findByRole('textbox', { name: /환산 비율/ }), '3');
    expect(screen.getByRole('button', { name: '전체 배포' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: '다른 작업지시' }));
    expect(screen.getByRole('textbox', { name: /환산 비율/ })).toHaveValue('2');
  });
  it('재고 단위 자릿수로 정확히 올리고 입력 비율을 8자리 반올림한다', () => {
    expect(stockQuantity(367, 1000, 3)).toBe('0.367');
    expect(stockQuantity(0.4, 1000, 3)).toBe('0.001');
    expect(stockQuantity(1, 3, 0)).toBe('1');
    expect(normalizedRate('0.000000004')).toBeNull();
    expect(normalizedRate('0.000000005')).toBe(0.00000001);
    expect(editableRate(row)).toBe(false);
    expect(editableRate({ ...row, bomUomCode: 'PC', stockUomCode: 'EA' })).toBe(true);
    expect(editableRate({ ...row, conversionSource: 'ITEM' })).toBe(false);
  });
  it('등록된 환산 비율은 별도 확인 없이 배포 본문에 반영한다', async () => {
    renderWithProviders(<Harness />, { fetch: async () => jsonResponse({ items: [row] }) });
    expect(await screen.findByText('0.367 KG')).toBeVisible();
    expect(screen.getByRole('button', { name: '배포' })).toBeEnabled();
    expect(screen.getByLabelText('배포 본문')).toHaveTextContent('"confirmed":true');
    expect(screen.queryByRole('button', { name: /수량 확인/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 조회' })).not.toBeInTheDocument();
  });
  it('환산이 없으면 유효한 비율 입력 후 배포하고 입력을 지우면 배포를 막는다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, {
      fetch: async () =>
        jsonResponse({
          items: [{ ...row, conversionSource: 'NONE', conversionRate: null, stockQty: null }],
        }),
    });
    const input = await screen.findByRole('textbox', { name: 'SYN-WO SYN-RESIN 환산 비율' });
    expect(screen.getByRole('button', { name: '배포' })).toBeDisabled();
    await user.type(input, '1000');
    expect(screen.getByText('0.367 KG')).toBeVisible();
    expect(screen.getByRole('button', { name: '배포' })).toBeEnabled();
    expect(screen.getByLabelText('배포 본문')).toHaveTextContent('"conversionRate":1000');
    expect(screen.getByLabelText('배포 본문')).toHaveTextContent('"confirmed":true');
    await user.clear(input);
    expect(screen.getByRole('button', { name: '배포' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('환산 비율을 확인해 주세요.');
  });
  it('0 입력 오류는 입력란 밖에 표시하고 단위와 확인 버튼 배치를 유지한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, {
      fetch: async () =>
        jsonResponse({
          items: [{ ...row, conversionSource: 'NONE', conversionRate: null, stockQty: null }],
        }),
    });
    const input = await screen.findByRole('textbox', { name: /환산 비율/ });
    await user.type(input, '0');
    const error = screen.getByRole('alert');
    expect(error).toHaveTextContent('환산 비율에 0을 입력할 수 없습니다.');
    expect(input).toHaveAttribute('aria-describedby', error.id);
    expect(error.closest('.release-material-rate')).toBeNull();
    expect(screen.getByRole('button', { name: '배포' })).toBeDisabled();
  });
  it('소수 자릿수가 많은 소요량과 환산 비율도 생략하지 않는다', async () => {
    renderWithProviders(<Harness />, {
      fetch: async () =>
        jsonResponse({
          items: [
            {
              ...row,
              bomQty: 0.00000001,
              stockQty: 1.234567,
              stockUomScale: 6,
              conversionRate: 0.00012345,
              conversionSource: 'ITEM',
            },
          ],
        }),
    });
    expect(await screen.findByText('0.00000001 GR')).toBeVisible();
    expect(screen.getByText('1.234567 KG')).toBeVisible();
    expect(screen.getByText('0.00012345')).toBeVisible();
  });
  it('환산 출처는 도움말에만 표시한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { fetch: async () => jsonResponse({ items: [row] }) });
    expect(await screen.findByRole('heading', { name: '자재 소요량 확인' })).toBeVisible();
    const help = await screen.findByRole('button', { name: 'SYN-WO SYN-RESIN 환산 비율 도움말' });
    expect(screen.queryByText('공통 환산')).not.toBeInTheDocument();
    await user.hover(help);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '단위 사이에 정해진 기본 환산 비율',
    );
  });
  it('환산 미등록 표시는 입력 전까지만 보이고 입력 후에는 비율만 표시한다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, {
      fetch: async () =>
        jsonResponse({
          items: [{ ...row, conversionSource: 'NONE', conversionRate: null, stockQty: null }],
        }),
    });
    expect(await screen.findByText('환산 비율 미등록')).toBeVisible();
    await user.type(screen.getByRole('textbox', { name: /환산 비율/ }), '2');
    expect(screen.queryByText('환산 비율 미등록')).not.toBeInTheDocument();
    expect(screen.queryByText('직접 입력한 비율')).not.toBeInTheDocument();
  });
  it('자재 확인 결과 — 환산 비율을 넣기 전에는 확인 필요, 넣으면 이상 없음, 자재가 없으면 대상 없음', async () => {
    const user = userEvent.setup();
    const Check = () => {
      const review = useReleaseMaterials(
        [
          { workOrderId: 1, workOrderNo: 'SYN-WO-1' },
          { workOrderId: 2, workOrderNo: 'SYN-WO-2' },
        ],
        true,
      );
      return (
        <>
          <ReleaseMaterials plain review={review} workOrderId={1} />
          <output aria-label="확인 결과">
            {JSON.stringify([materialCheckOf(review, 1), materialCheckOf(review, 2)])}
          </output>
        </>
      );
    };
    renderWithProviders(<Check />, {
      fetch: async (request: Request) =>
        jsonResponse({
          items: request.url.includes('/work-orders/1/')
            ? [{ ...row, conversionSource: 'NONE', conversionRate: null, stockQty: null }]
            : [],
        }),
    });
    const result = (): unknown => JSON.parse(screen.getByLabelText('확인 결과').textContent ?? '');
    const input = await screen.findByRole('textbox', { name: /환산 비율/ });
    expect(result()).toEqual([
      { state: 'warn', summary: [c.materialKinds(1)], alerts: [c.materialRate(1)] },
      { state: 'none', summary: [c.materialNone] },
    ]);
    expect(screen.queryByRole('heading', { name: '자재 소요량 확인' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'SYN-WO-1' })).toBeNull();
    await user.type(input, '2');
    expect(result()).toEqual([
      { state: 'ok', summary: [c.materialKinds(1)], alerts: [] },
      { state: 'none', summary: [c.materialNone] },
    ]);
  });
  it('조회 실패 시 배포를 허용하지 않는다', async () => {
    renderWithProviders(<Harness />, { fetch: async () => jsonResponse({}, { status: 500 }) });
    await screen.findByText('자재 소요를 조회하지 못했습니다. 다시 조회해 주세요.');
    expect(screen.getByRole('button', { name: '다시 조회' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '배포' })).toBeDisabled();
  });
  it('공장·W/O 수량이 있으면 W/O 수량 기준 가용 수량과 판정을 보이고 배포는 막지 않는다', async () => {
    const requests: unknown[] = [];
    const Availability = () => {
      const review = useReleaseMaterials(
        [{ workOrderId: 1, workOrderNo: 'SYN-WO', plantId: 7, orderQty: 10 }],
        true,
      );
      return <ReleaseMaterials review={review} />;
    };
    renderWithProviders(<Availability />, {
      fetch: async (req: Request) => {
        if (req.method === 'POST') {
          requests.push(await req.json());
          return jsonResponse({
            items: [
              {
                bomComponentId: 1,
                quantity: 10,
                itemId: 2,
                itemCode: 'SYN-RESIN',
                itemName: '시험 자재',
                requiredQty: 367,
                bomUomCode: 'GR',
                stockUomCode: 'KG',
                requiredStockQty: 0.367,
                availableQty: 0.2,
                plannedIssueQty: 5.41,
                statusCode: 'SHORT',
              },
            ],
          });
        }
        return jsonResponse({ items: [row] });
      },
    });
    expect(await screen.findByText('부족')).toBeVisible();
    expect(screen.getByRole('cell', { name: '0.2 KG' })).toBeVisible();
    expect(screen.getByRole('columnheader', { name: '앞선 요청' })).toBeVisible();
    expect(screen.getByRole('cell', { name: '5.41 KG' })).toBeVisible();
    expect(requests).toEqual([{ plantId: 7, lines: [{ bomComponentId: 1, quantity: 10 }] }]);
  });
});
