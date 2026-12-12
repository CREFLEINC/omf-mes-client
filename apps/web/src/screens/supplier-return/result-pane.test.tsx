import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { goodsIssue, goodsIssueLineFixtures, INTERNAL_IDS } from './fixtures';
import { ResultPane, type ResultLineSummary } from './result-pane';
import { toReturnResultView, type ReturnResultView } from './types';

const t = messages.supplierReturn;

const ITEM_LABEL = 'SAMPLE-ITEM-01 · 합성 품목 가';
const LOT_LABEL = 'LOT-2026-900010';

const LINES: ResultLineSummary[] = [
  { ordinal: 1, item: ITEM_LABEL, lot: LOT_LABEL, qty: '30 SAMPLE-EA' },
  { ordinal: 2, item: '알 수 없음', lot: 'LOT-2026-900011', qty: '5 SAMPLE-EA' },
];

const result = (overrides: Partial<ReturnResultView> = {}): ReturnResultView => ({
  ...toReturnResultView(goodsIssue(), goodsIssueLineFixtures),
  ...overrides,
});

const renderPane = (overrides: Partial<ReturnResultView> = {}, lines = LINES) =>
  render(<ResultPane result={result(overrides)} lines={lines} />);

const pane = (): HTMLElement => screen.getByRole('status', { name: t.result.label });

describe('ResultPane — 화면이 확인한 것만 말한다', () => {
  it('반품 전표 번호와 상태 코드를 낸다', () => {
    renderPane();

    expect(pane()).toHaveTextContent('GI-2026-950001');
    expect(pane()).toHaveTextContent('SAMPLE_GI_STATUS_A');
  });

  it('상태 코드가 무엇이든 문구가 달라지지 않는다', () => {
    renderPane({ statusCode: 'SAMPLE_GI_STATUS_B' });

    expect(pane()).toHaveTextContent('SAMPLE_GI_STATUS_B');
    expect(pane()).toHaveTextContent(t.result.created);
    expect(pane().textContent ?? '').not.toContain('전기 완료');
  });

  it('값의 출처를 밝히는 설명문을 두지 않는다', () => {
    renderPane();

    expect(pane()).not.toHaveTextContent('서버가 준 값을 그대로');
    expect(pane()).not.toHaveTextContent('서버가 되돌려 준 반품 전표의 내용');
  });

  it('재고 차감을 말하지 않고 확인하지 않았다고 밝힌다', () => {
    renderPane();

    expect(screen.getByText(t.result.notConfirmed)).toBeInTheDocument();
    expect(pane().textContent ?? '').not.toContain('재고가 차감');
  });

  it('전기 요청을 함께 보냈다는 데까지만 말한다', () => {
    renderPane();

    expect(screen.getByText(t.result.created)).toBeInTheDocument();
  });

  it('서버가 준 줄을 그대로 그린다', () => {
    renderPane();

    expect(pane()).toHaveTextContent(t.result.linePair(ITEM_LABEL, LOT_LABEL, '30 SAMPLE-EA'));
    expect(pane()).toHaveTextContent(
      t.result.linePair('알 수 없음', 'LOT-2026-900011', '5 SAMPLE-EA'),
    );
  });

  it('줄이 하나뿐이면 하나만 그린다', () => {
    renderPane({}, [LINES[0] as ResultLineSummary]);

    expect(pane()).toHaveTextContent(t.result.linePair(ITEM_LABEL, LOT_LABEL, '30 SAMPLE-EA'));
    expect(pane().textContent ?? '').not.toContain('LOT-2026-900011');
  });

  it.each([
    [true, t.result.erpQueued],
    [false, t.result.erpNotQueued],
    [null, t.result.erpUnknown],
  ])('ERP 적재 여부가 %s면 그 갈래의 문구를 낸다', (erpMessageQueued, expected) => {
    renderPane({ erpMessageQueued });

    expect(screen.getByText(expected)).toBeInTheDocument();
    expect(pane().textContent ?? '').not.toContain('전송 완료');
  });

  it('응답에 ERP 키가 없으면 모른다고 말한다', () => {
    render(
      <ResultPane
        result={toReturnResultView(
          { ...goodsIssue(), erpMessageQueued: undefined },
          goodsIssueLineFixtures,
        )}
        lines={LINES}
      />,
    );

    expect(screen.getByText(t.result.erpUnknown)).toBeInTheDocument();
  });

  it('내부 번호를 내지 않는다', () => {
    const { container } = renderPane();

    expect(container.textContent ?? '').toContain(ITEM_LABEL);
    expect(container.textContent ?? '').toContain('GI-2026-950001');

    for (const id of INTERNAL_IDS) {
      expect(container.textContent ?? '').not.toContain(id);
    }
  });

  it('결과가 살아 있는 영역으로 알려진다', () => {
    renderPane();

    expect(pane()).toBeInTheDocument();
  });
});
