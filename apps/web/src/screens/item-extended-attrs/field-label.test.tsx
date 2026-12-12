import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FieldLabel } from './field-label';

const renderLabel = (required: boolean) =>
  render(
    <>
      <FieldLabel htmlFor="target" label="유효기한(일)" required={required} />
      <input id="target" />
    </>,
  );

describe('FieldLabel', () => {
  it('라벨이 컨트롤을 가리킨다', () => {
    renderLabel(false);

    expect(screen.getByLabelText('유효기한(일)')).toHaveAttribute('id', 'target');
  });

  it('필수 표시가 접근성 이름을 흐리지 않는다', () => {
    renderLabel(true);

    expect(screen.getByLabelText('유효기한(일)')).toBeInTheDocument();
  });
});
