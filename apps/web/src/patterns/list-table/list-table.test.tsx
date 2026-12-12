import type { Column } from '@crefle/web-ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ListTable, type ListTablePick } from './list-table';

interface Row {
  id: number;
  name: string;
  qty: number;
}

const ROWS: Row[] = [
  { id: 1, name: '합성 가', qty: 10 },
  { id: 2, name: '합성 나', qty: 20 },
  { id: 3, name: '합성 다', qty: 30 },
];

const STORAGE_KEY = 'omf-mes:test:list-table';

const columns = (onAction: (id: number) => void = () => undefined): Column<Row>[] => [
  { key: 'name', header: '이름' },
  { key: 'qty', header: '수량', width: '64px', align: 'end' },
  {
    key: 'action',
    header: '일',
    width: '80px',
    render: (row) => (
      <button
        type="button"
        onClick={() => {
          onAction(row.id);
        }}
      >
        {`${row.name} 일`}
      </button>
    ),
  },
];

const renderTable = (
  pick: Partial<ListTablePick<Row>> | null = {},
  extra: {
    onAction?: (id: number) => void;
    check?: { ids: string[]; onChange: (ids: string[]) => void };
    orderKey?: string;
  } = {},
) => {
  const onPick = vi.fn();
  const view = render(
    <ListTable
      label="합성 표"
      storageKey={STORAGE_KEY}
      columns={columns(extra.onAction)}
      rows={ROWS}
      getRowId={(row) => String(row.id)}
      {...(pick === null
        ? {}
        : {
            pick: {
              label: (row: Row) => `${row.name} 선택`,
              currentId: null,
              onPick,
              ...pick,
            },
          })}
      {...(extra.check === undefined ? {} : { check: extra.check })}
      {...(extra.orderKey === undefined ? {} : { orderKey: extra.orderKey })}
    />,
  );
  return { onPick, ...view };
};

afterEach(() => {
  window.localStorage.clear();
});

describe('ListTable', () => {
  it('첫 열을 고르기 단추로 감싸고 줄 어디를 눌러도 그 줄을 고른다', async () => {
    const user = userEvent.setup();
    const { onPick } = renderTable();

    expect(screen.getByRole('button', { name: '합성 가 선택' })).toHaveClass('row-pick');
    await user.click(screen.getByText('20'));

    expect(onPick).toHaveBeenCalledWith(ROWS[1]);
  });

  it('줄 안의 다른 단추를 누르면 줄을 고르지 않는다', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    const { onPick } = renderTable({}, { onAction });

    await user.click(screen.getByRole('button', { name: '합성 나 일' }));

    expect(onAction).toHaveBeenCalledWith(2);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('고른 줄은 aria-current 로 표시하고 다시 누르면 고르기를 푼다', async () => {
    const user = userEvent.setup();
    const onUnpick = vi.fn();
    const { onPick } = renderTable({ currentId: '3', onUnpick });

    const current = screen.getByRole('button', { name: '합성 다 선택' });
    expect(current).toHaveAttribute('aria-current', 'true');
    await user.click(current);

    expect(onUnpick).toHaveBeenCalledOnce();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('columnKey 로 고르기 단추를 둘 열을 정하고 canPick 이 거짓인 줄은 단추를 두지 않는다', () => {
    renderTable({ columnKey: 'qty', canPick: (row) => row.id !== 2 });

    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByRole('button', { name: '합성 가 선택' })).toHaveTextContent('10');
    expect(within(rows[1]!).queryByRole('button', { name: '합성 나 선택' })).toBeNull();
  });

  it('↑↓ 로 고르기 단추 사이를 옮기고 Enter 로 고른다', async () => {
    const user = userEvent.setup();
    const { onPick } = renderTable();

    screen.getByRole('button', { name: '합성 가 선택' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { name: '합성 나 선택' })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('button', { name: '합성 가 선택' })).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(onPick).toHaveBeenCalledWith(ROWS[0]);
  });

  it('체크 칸을 누르면 체크만 바뀌고 줄을 고르지 않는다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { onPick } = renderTable({}, { check: { ids: [], onChange } });

    const firstCell = screen.getAllByRole('row')[1]!.querySelector('td')!;
    await user.click(within(firstCell).getByRole('checkbox'));
    await user.click(firstCell);

    expect(onChange).toHaveBeenCalledWith(['1']);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('열 머리에 폭 조절 손잡이와 순서 이동 손잡이를 둔다', () => {
    const { container } = renderTable(null);

    expect(container.querySelectorAll('thead .col-resizer')).toHaveLength(3);
    expect(container.querySelectorAll('thead [data-col-grip]')).toHaveLength(3);
  });

  it('저장된 열 순서와 열 폭을 storageKey 로 읽는다', () => {
    window.localStorage.setItem(`${STORAGE_KEY}:order`, JSON.stringify(['qty', 'name', 'action']));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ qty: 120 }));
    const { container } = renderTable(null);

    const headers = [...container.querySelectorAll('thead th')].map((th) => th.textContent);
    expect(headers[0]).toContain('수량');
    expect(container.querySelector('col')?.style.width).toContain('120px');
  });

  it('role 을 link 로 주면 고르기 단추를 링크로 알린다', () => {
    renderTable({ role: 'link' });

    expect(screen.getByRole('link', { name: '합성 가 선택' })).toHaveClass('row-pick');
  });

  it('isCurrent 로 여러 줄을 함께 고른 줄로 표시한다', () => {
    renderTable({ isCurrent: (row) => row.id !== 2 });

    expect(screen.getByRole('button', { name: '합성 가 선택' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('button', { name: '합성 나 선택' })).not.toHaveAttribute(
      'aria-current',
    );
    expect(screen.getByRole('button', { name: '합성 다 선택' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('앞 고정 열은 순서 이동과 폭 조절에서 빠지고 줄을 누르면 그 열의 체크 칸을 누른다', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const { container } = render(
      <ListTable
        label="합성 표"
        storageKey={STORAGE_KEY}
        columns={columns()}
        rows={ROWS}
        getRowId={(row) => String(row.id)}
        lead={{
          toggleOnRowClick: true,
          column: {
            key: 'pick',
            header: '고름',
            width: '44px',
            render: (row) => (
              <input
                type="checkbox"
                aria-label={`${row.name} 고름`}
                disabled={row.id === 2}
                onChange={() => {
                  onToggle(row.id);
                }}
              />
            ),
          },
        }}
      />,
    );

    expect(container.querySelectorAll('thead [data-col-grip]')).toHaveLength(3);
    expect(container.querySelectorAll('thead .col-resizer')).toHaveLength(3);
    await user.click(screen.getByText('10'));
    await user.click(screen.getByText('20'));

    expect(onToggle).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('앞 고정 열과 고르기를 함께 쓰면 앞 열 칸을 눌러도 줄을 고르지 않는다', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(
      <ListTable
        label="합성 표"
        storageKey={STORAGE_KEY}
        columns={columns()}
        rows={ROWS}
        getRowId={(row) => String(row.id)}
        pick={{ currentId: null, onPick }}
        lead={{ column: { key: 'mark', header: '표시', width: '44px', render: () => '·' } }}
      />,
    );

    await user.click(screen.getAllByText('·')[0]!);
    expect(onPick).not.toHaveBeenCalled();
    await user.click(screen.getByText('10'));
    expect(onPick).toHaveBeenCalledWith(ROWS[0]);
  });

  it('orderKey 를 주면 열 순서를 그 키에서 읽는다', () => {
    window.localStorage.setItem('합성:순서', JSON.stringify(['action', 'name', 'qty']));
    const { container } = renderTable(null, { orderKey: '합성:순서' });

    expect(container.querySelector('thead th')?.textContent).toContain('일');
  });
});
