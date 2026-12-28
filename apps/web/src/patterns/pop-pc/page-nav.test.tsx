import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { PcPageNav, usePcPage } from './page-nav';

const nav = messages.screenPatterns.pageNav;

const Paged = ({ total, onChange }: { total: number; onChange: () => void }) => {
  const page = usePcPage('list', onChange);

  return (
    <>
      <output>{page.page}</output>
      <PcPageNav of={page} total={total} />
    </>
  );
};

it('마지막 쪽이 비면 고른 것을 풀지 않고 앞 쪽으로 옮긴다', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const { rerender } = render(<Paged total={201} onChange={onChange} />);

  await user.click(screen.getByRole('button', { name: nav.last }));
  expect(screen.getByRole('status')).toHaveTextContent('3');
  expect(onChange).toHaveBeenCalledTimes(1);

  rerender(<Paged total={200} onChange={onChange} />);
  expect(screen.getByRole('status')).toHaveTextContent('2');
  expect(onChange).toHaveBeenCalledTimes(1);
});
