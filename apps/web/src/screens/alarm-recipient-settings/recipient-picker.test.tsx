import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { RecipientPicker } from './recipient-picker';

const t = messages.alarmRecipientSettings;

const candidate = (id: number, departmentName = '합성 부서') => ({
  appUserId: id,
  loginId: `syn.c${String(id)}`,
  userName: `후보 ${String(id)}`,
  departmentName,
  hasPhone: true,
});

const CANDIDATES = [61, 62, 63, 64].map((id) => candidate(id));

const DEPARTMENTS = [
  { departmentId: 7001, departmentCode: 'D-SYN', departmentName: '합성 부서' },
  { departmentId: 7002, departmentCode: 'D-QC', departmentName: '품질 부서' },
].map((row) => ({ ...row, parentDepartmentId: null, businessUnitId: null, isActive: true }));

const renderPicker = (
  props: { max?: number; existing?: number[]; candidates?: ReturnType<typeof candidate>[] } = {},
) => {
  const items = props.candidates ?? CANDIDATES;
  const onAdd = vi.fn();
  renderWithProviders(
    <RecipientPicker
      open
      existingIds={new Set(props.existing ?? [])}
      onAdd={onAdd}
      onClose={() => undefined}
      {...(props.max === undefined ? {} : { max: props.max })}
    />,
    {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/mdm/departments',
          respond: () =>
            jsonResponse({
              items: DEPARTMENTS,
              page: { page: 1, size: 100, total: DEPARTMENTS.length },
            }),
        },
        {
          match: (request) =>
            new URL(request.url).pathname === '/app/notification-settings/recipient-candidates',
          respond: () => jsonResponse({ items, page: { page: 1, size: 200, total: items.length } }),
        },
      ]),
    },
  );
  return { onAdd };
};

const box = (id: number) => screen.getByRole('checkbox', { name: `후보 ${String(id)} 선택` });

describe('RecipientPicker — 상한(D-11)', () => {
  it('US2-3 상한을 주면 남은 자리를 알리고, 차면 남은 체크를 잠근다', async () => {
    const user = userEvent.setup();
    const { onAdd } = renderPicker({ max: 5, existing: [61, 62, 63] });

    await screen.findByText('후보 64');
    expect(screen.queryByRole('checkbox', { name: '후보 61 선택' })).toBeNull();
    const existingRow = screen.getByText('후보 61').closest('tr');
    expect(existingRow).not.toBeNull();
    expect(within(existingRow as HTMLElement).getByText(t.values.alreadyAdded)).toBeInTheDocument();

    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('button', { name: t.actions.addPick })).toBeDisabled();

    await user.click(box(64));
    expect(box(64)).toBeEnabled();

    await user.click(dialog.getByRole('button', { name: '1명 추가' }));
    expect(onAdd).toHaveBeenCalledWith([expect.objectContaining({ appUserId: 64 })]);
  });
});

describe('RecipientPicker — 부서 · 쪽 이동 · 닫기', () => {
  it('쪽을 넘겨도 고른 사람이 남고, 「N명 추가」가 모두 더한다', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 12 }, (_, index) => candidate(101 + index));
    const { onAdd } = renderPicker({ candidates: many });
    const nav = messages.screenPatterns.pageNav;

    await screen.findByText('후보 101');
    expect(screen.getByText(nav.total(12))).toBeInTheDocument();
    expect(screen.getByText(nav.position(1, 2))).toBeInTheDocument();
    expect(screen.queryByText('후보 111')).toBeNull();
    await user.click(box(101));

    await user.click(screen.getByRole('button', { name: nav.next }));
    expect(screen.getByText(nav.position(2, 2))).toBeInTheDocument();
    await user.click(box(111));
    expect(screen.getByRole('button', { name: '2명 추가' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: nav.first }));
    expect(box(101)).toBeChecked();

    await user.click(screen.getByRole('button', { name: '2명 추가' }));
    expect(onAdd).toHaveBeenCalledWith([
      expect.objectContaining({ appUserId: 101 }),
      expect.objectContaining({ appUserId: 111 }),
    ]);
  });

  it('닫기(X) 단추가 없고 [취소] · Esc 로 닫는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <RecipientPicker open existingIds={new Set()} onAdd={vi.fn()} onClose={onClose} />,
      {
        fetch: createStubFetch([
          {
            match: () => true,
            respond: () => jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
          },
        ]),
      },
    );

    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.queryByRole('button', { name: messages.common.close })).toBeNull();
    expect(dialog.queryByRole('button', { name: '닫기' })).toBeNull();
    await user.click(dialog.getByRole('button', { name: t.actions.cancel }));
    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
