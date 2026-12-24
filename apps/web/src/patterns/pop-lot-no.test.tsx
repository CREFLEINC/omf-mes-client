import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PopLotNo } from './pop-lot-no';

describe('PopLotNo', () => {
  it('짧은 번호와 전체 번호를 함께 보인다', () => {
    render(<PopLotNo lotNo="M00000320261216000105QZC4A8SQPKAJU-S1" />);

    expect(screen.getByText('1216-105-S1')).toBeInTheDocument();
    expect(screen.getByText('M00000320261216000105QZC4A8SQPKAJU-S1')).toBeInTheDocument();
  });

  it('형식이 다른 번호는 전체를 한 번만 보인다', () => {
    const lotNo = 'SYN0509-00016|1200|261217|1|0030-S1';
    const { container } = render(<PopLotNo lotNo={lotNo} />);

    expect(screen.getByText(lotNo)).toBeInTheDocument();
    expect(container.textContent).toBe(lotNo);
  });
});
