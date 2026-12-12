import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { declaredColWidth } from '../../test/col-width';
import { documentSuccessor, documentSuccessorFixtures } from './fixtures';
import { SCREEN_ROUTES, type ScreenRouteTable } from './screen-routes';
import { buildSuccessorColumns, SuccessorsPane } from './successors-pane';

const t = messages.documentProgress;

const filledRoutes: ScreenRouteTable = { 'SYN-SCREEN-02': '/logistics/synthetic-successor' };

const noop = (): void => undefined;

describe('buildSuccessorColumns — 열 구성과 폭', () => {
  const columns = buildSuccessorColumns(SCREEN_ROUTES, noop);

  it('세 열이다 — 유형 · 문서번호 · 수량', () => {
    expect(columns.map((column) => column.key)).toEqual([
      'successorTypeCode',
      'successorNo',
      'qty',
    ]);
  });

  it('열 수 있는 후속이 있으면 열기 열이 붙는다', () => {
    expect(
      buildSuccessorColumns(filledRoutes, noop, documentSuccessorFixtures).map(
        (column) => column.key,
      ),
    ).toEqual(['successorTypeCode', 'successorNo', 'qty', 'open']);
  });

  it('문서번호 열만 남는 폭을 받는다', () => {
    expect(
      columns.filter((column) => column.width === undefined).map((column) => column.key),
    ).toEqual(['successorNo']);
  });

  it('열기 열이 자기 손잡이 문면을 담는다', () => {
    const CHAR_WIDTH_PX = 7.5;
    const CELL_PADDING_PX = 32;
    const BUTTON_PADDING_PX = 24;
    const openColumn = buildSuccessorColumns(filledRoutes, noop, documentSuccessorFixtures).find(
      (column) => column.key === 'open',
    );

    expect(Number.parseInt(openColumn?.width ?? '0px', 10)).toBeGreaterThanOrEqual(
      t.successors.open.length * CHAR_WIDTH_PX + BUTTON_PADDING_PX + CELL_PADDING_PX,
    );
  });

  it('수량이 우측 정렬이다', () => {
    expect(columns.filter((column) => column.align === 'end').map((column) => column.key)).toEqual([
      'qty',
    ]);
  });

  it('선언한 폭이 렌더 산출물의 열 폭과 같다', () => {
    const { container } = render(
      <SuccessorsPane
        successors={documentSuccessorFixtures}
        routes={SCREEN_ROUTES}
        onOpen={noop}
      />,
    );
    const rendered = [...container.querySelectorAll('col')].map((col) =>
      declaredColWidth(col.style.width),
    );

    expect(rendered).toEqual(columns.map((column) => column.width ?? ''));
  });
});

describe('SuccessorsPane', () => {
  it('유형·번호·수량이 보인다', () => {
    render(
      <SuccessorsPane
        successors={documentSuccessorFixtures}
        routes={SCREEN_ROUTES}
        onOpen={noop}
      />,
    );

    expect(screen.getByText('SYN-GI-2026-0101')).toBeInTheDocument();
    expect(screen.getAllByText('출고')).toHaveLength(2);
    expect(screen.getByText('400')).toBeInTheDocument();
  });

  it('후속의 내부 번호가 화면에 나오지 않는다', () => {
    render(
      <SuccessorsPane
        successors={documentSuccessorFixtures}
        routes={SCREEN_ROUTES}
        onOpen={noop}
      />,
    );

    expect(screen.queryByText('9101')).not.toBeInTheDocument();
    expect(screen.queryByText('SYN-SCREEN-02')).not.toBeInTheDocument();
  });

  it('0건은 경고 톤이 아닌 문면으로 말한다', () => {
    render(<SuccessorsPane successors={[]} routes={SCREEN_ROUTES} onOpen={noop} />);

    expect(screen.getByText(t.successors.emptyTitle)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('표가 비어 있으면 열기 열도 사유 줄도 없다', () => {
    const { container } = render(
      <SuccessorsPane
        successors={documentSuccessorFixtures}
        routes={SCREEN_ROUTES}
        onOpen={noop}
      />,
    );

    expect(screen.queryByRole('button', { name: /열기$/u })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: t.successors.open })).not.toBeInTheDocument();
    expect(container.querySelector('p.field-note')).toBeNull();
  });

  it('표를 채우면 그 후속만 열기가 선다', () => {
    render(
      <SuccessorsPane successors={documentSuccessorFixtures} routes={filledRoutes} onOpen={noop} />,
    );

    expect(
      screen.getByRole('button', { name: t.actions.openSuccessor('SYN-GI-2026-0101') }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: t.actions.openSuccessor('SYN-GI-2026-0102') }),
    ).not.toBeInTheDocument();
  });

  it('열기를 누르면 표가 정한 주소를 화면에 넘긴다', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();

    render(
      <SuccessorsPane
        successors={documentSuccessorFixtures}
        routes={filledRoutes}
        onOpen={onOpen}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: t.actions.openSuccessor('SYN-GI-2026-0101') }),
    );

    expect(onOpen).toHaveBeenCalledWith('/logistics/synthetic-successor');
  });

  it('앞 줄이 사라져도 뒷줄의 DOM 노드가 그대로 남는다', () => {
    const { rerender } = render(
      <SuccessorsPane
        successors={documentSuccessorFixtures}
        routes={SCREEN_ROUTES}
        onOpen={noop}
      />,
    );
    const kept = screen.getByRole('row', { name: /SYN-GI-2026-0102/ });

    rerender(
      <SuccessorsPane
        successors={documentSuccessorFixtures.slice(1)}
        routes={SCREEN_ROUTES}
        onOpen={noop}
      />,
    );

    expect(screen.getByRole('row', { name: /SYN-GI-2026-0102/ })).toBe(kept);
  });

  it('번호가 같아도 유형이 다르면 다른 행이다', () => {
    const { rerender } = render(
      <SuccessorsPane
        successors={[
          documentSuccessor({ successorTypeCode: 'GOODS_ISSUE', successorId: 9101 }),
          documentSuccessor({ successorTypeCode: 'SYN_DOC_TYPE_D', successorId: 9101 }),
        ]}
        routes={SCREEN_ROUTES}
        onOpen={noop}
      />,
    );
    const kept = screen.getByRole('row', { name: /SYN_DOC_TYPE_D/ });

    rerender(
      <SuccessorsPane
        successors={[documentSuccessor({ successorTypeCode: 'SYN_DOC_TYPE_D', successorId: 9101 })]}
        routes={SCREEN_ROUTES}
        onOpen={noop}
      />,
    );

    expect(screen.getByRole('row', { name: /SYN_DOC_TYPE_D/ })).toBe(kept);
  });
});
