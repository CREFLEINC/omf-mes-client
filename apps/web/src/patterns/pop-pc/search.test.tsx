import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { PcSearchField } from './search';

const Search = () => {
  const [value, setValue] = useState('');

  return (
    <PcSearchField
      label="검색"
      placeholder=""
      value={value}
      onChange={setValue}
      onSubmit={() => undefined}
    />
  );
};

it('조회한 뒤 칸을 누르고 다시 스캔하면 앞 코드 뒤에 붙지 않고 바뀐다', async () => {
  const user = userEvent.setup();
  render(<Search />);
  const box = screen.getByRole('textbox', { name: '검색' });

  await user.type(box, 'SYN-1{Enter}');
  await user.click(box);
  await user.keyboard('SYN-2');
  expect(box).toHaveValue('SYN-2');

  await user.click(box);
  await user.keyboard('-A');
  expect(box).toHaveValue('SYN-2-A');
});
