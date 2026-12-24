import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SelectField } from './select-field';
import type { SelectOption } from './types';

const options: SelectOption[] = [
  { value: 'FIFO', label: 'FIFO' },
  { value: 'FEFO', label: 'FEFO' },
];

const renderField = (overrides: Partial<Parameters<typeof SelectField>[0]> = {}) => {
  const onChange = vi.fn<(value: string) => void>();

  render(
    <SelectField
      label="선출 정책"
      options={options}
      value="FIFO"
      onChange={onChange}
      {...overrides}
    />,
  );

  return { onChange, user: userEvent.setup() };
};

describe('SelectField', () => {
  it('선택지를 고르면 값을 알린다', async () => {
    const { onChange, user } = renderField();

    await user.click(screen.getByLabelText('선출 정책'));
    await user.click(screen.getByRole('option', { name: 'FEFO' }));

    expect(onChange).toHaveBeenCalledWith('FEFO');
  });
});
