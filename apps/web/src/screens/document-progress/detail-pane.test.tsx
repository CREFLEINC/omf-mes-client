import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DetailPane } from './detail-pane';
import { documentProgress, documentProgressDetail } from './fixtures';
import { SCREEN_ROUTES, type ScreenRouteTable } from './screen-routes';

vi.mock('../../patterns/item-text');

const t = messages.documentProgress;

const filledRoutes: ScreenRouteTable = { 'SYN-SCREEN-01': '/logistics/synthetic-document' };

const noop = (): void => undefined;

const summaryOf = (): HTMLElement =>
  screen.getByRole('group', { name: t.detail.summary('SYN-GR-2026-0001') });

const NAMES = { statusName: (code: string) => code, subTypeName: (code: string) => code };

describe('DetailPane — 요약', () => {
  it('상세 응답의 값을 그린다', () => {
    render(
      <DetailPane
        detail={documentProgressDetail()}
        routes={SCREEN_ROUTES}
        onOpen={noop}
        {...NAMES}
      />,
    );

    const summary = summaryOf();

    expect(within(summary).getByText('SYN_STATUS_DETAIL')).toBeInTheDocument();
    expect(within(summary).getByText('SYN-GR-2026-0001')).toBeInTheDocument();
    expect(within(summary).getByText('입고')).toBeInTheDocument();
    expect(within(summary).getByText('2026-08-06')).toBeInTheDocument();
  });

  it('수량 셋이 함께 보인다', () => {
    render(
      <DetailPane
        detail={documentProgressDetail({
          progress: documentProgress({ plannedQty: 1200, processedQty: 800, remainingQty: 400 }),
        })}
        routes={SCREEN_ROUTES}
        onOpen={noop}
        {...NAMES}
      />,
    );

    const summary = summaryOf();

    expect(within(summary).getByText(t.detail.plannedQty)).toBeInTheDocument();
    expect(within(summary).getByText('1200')).toBeInTheDocument();
    expect(within(summary).getByText('800')).toBeInTheDocument();
    expect(within(summary).getByText('400')).toBeInTheDocument();
  });

  it('세부구분이 없으면 값 없음 표식을 낸다', () => {
    render(
      <DetailPane
        detail={documentProgressDetail({
          progress: documentProgress({ documentSubTypeCode: null }),
        })}
        routes={SCREEN_ROUTES}
        onOpen={noop}
        {...NAMES}
      />,
    );

    expect(within(summaryOf()).getAllByText(t.values.empty).length).toBeGreaterThan(0);
  });

  it('내부 번호가 화면에 나오지 않는다', () => {
    render(
      <DetailPane
        detail={documentProgressDetail()}
        routes={SCREEN_ROUTES}
        onOpen={noop}
        {...NAMES}
      />,
    );

    expect(screen.queryByText('9001')).not.toBeInTheDocument();
    expect(screen.queryByText('SYN-SCREEN-01')).not.toBeInTheDocument();
  });
});

describe('DetailPane — 문서 열기', () => {
  it('표가 비어 있으면 열기 단추도 안내 줄도 없다', () => {
    const { container } = render(
      <DetailPane
        detail={documentProgressDetail()}
        routes={SCREEN_ROUTES}
        onOpen={noop}
        {...NAMES}
      />,
    );

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(container.querySelector('p.field-note')).toBeNull();
  });

  it('표를 채우면 열기가 서고 주소를 화면에 넘긴다', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();

    render(
      <DetailPane
        detail={documentProgressDetail()}
        routes={filledRoutes}
        onOpen={onOpen}
        {...NAMES}
      />,
    );

    await user.click(screen.getByRole('button', { name: t.actions.openDocument }));

    expect(onOpen).toHaveBeenCalledWith('/logistics/synthetic-document');
  });

  it('화면 ID가 오지 않으면 표를 채워도 열기 단추가 없다', () => {
    render(
      <DetailPane
        detail={documentProgressDetail({ screenId: null })}
        routes={filledRoutes}
        onOpen={noop}
        {...NAMES}
      />,
    );

    expect(screen.queryByRole('button', { name: t.actions.openDocument })).not.toBeInTheDocument();
  });
});

describe('DetailPane — 아래 두 구획', () => {
  it('처리 경과와 후속 목록을 함께 낸다', () => {
    render(
      <DetailPane
        detail={documentProgressDetail()}
        routes={SCREEN_ROUTES}
        onOpen={noop}
        {...NAMES}
      />,
    );

    expect(screen.getByRole('table', { name: t.steps.caption })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: t.successors.caption })).toBeInTheDocument();
  });

  it('후속이 0건이어도 두 구획이 모두 선다', () => {
    render(
      <DetailPane
        detail={documentProgressDetail({ successors: [] })}
        routes={SCREEN_ROUTES}
        onOpen={noop}
        {...NAMES}
      />,
    );

    expect(screen.getByRole('table', { name: t.steps.caption })).toBeInTheDocument();
    expect(screen.getByText(t.successors.emptyTitle)).toBeInTheDocument();
  });
});

describe('DetailPane — 품목', () => {
  it('줄마다 품목코드 · 품목명 · 수량 · 단위를 낸다', () => {
    render(
      <DetailPane
        detail={documentProgressDetail()}
        routes={SCREEN_ROUTES}
        onOpen={noop}
        {...NAMES}
      />,
    );

    const table = screen.getByRole('table', { name: t.items.caption });
    const rows = within(table).getAllByRole('row').slice(1);

    expect(rows).toHaveLength(2);
    expect([...rows[1]!.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual([
      'SYN-ITEM-002',
      '합성 품목 B',
      '—',
      '200',
      '150',
      'KG',
    ]);
  });

  it('품목 줄이 없으면 빈 상태 문구를 낸다', () => {
    render(
      <DetailPane
        detail={documentProgressDetail({ items: [] })}
        routes={SCREEN_ROUTES}
        onOpen={noop}
        {...NAMES}
      />,
    );

    expect(screen.getByText(t.items.emptyTitle)).toBeInTheDocument();
  });
});
