import { fireEvent, screen, within } from '@testing-library/react';

export const expandAllNavGroups = (): void => {
  const sidebar = screen.queryByRole('navigation', { name: '주 메뉴' });

  if (sidebar === null) return;

  const toggles = within(sidebar).queryAllByRole('button', { expanded: false });

  if (toggles.length === 0) {
    throw new Error('접힌 묶음이 없습니다 — 사이드바 기본값이 전부 펼침으로 바뀌었습니까?');
  }

  for (const toggle of toggles) {
    fireEvent.click(toggle);
  }
};
