import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDate } from '../../test/date-picker';
import { DateField } from './date-field';

const renderField = (overrides: Partial<Parameters<typeof DateField>[0]> = {}) => {
  const onChange = vi.fn<(value: string) => void>();

  render(<DateField label="유효 시작" value="2026-05-10" onChange={onChange} {...overrides} />);

  return { onChange, user: userEvent.setup() };
};

describe('DateField', () => {
  it('날짜를 고르면 계약이 쓰는 형식 그대로 알린다', async () => {
    const { onChange, user } = renderField();

    await pickDate(user, screen.getByLabelText('유효 시작'), '2026-05-22');

    expect(onChange).toHaveBeenCalledWith('2026-05-22');
  });

  it('다른 달의 날짜도 그 달의 날짜로 알린다', async () => {
    const { onChange, user } = renderField();

    await pickDate(user, screen.getByLabelText('유효 시작'), '2026-07-03');

    expect(onChange).toHaveBeenCalledWith('2026-07-03');
  });
});
