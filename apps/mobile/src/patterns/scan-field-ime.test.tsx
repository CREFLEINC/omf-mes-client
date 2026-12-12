import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useScanField } from './use-scan-field';

const Field = () => {
  const scanField = useScanField({ onScan: () => undefined });

  return <input ref={scanField.ref} aria-label="스캔" />;
};

describe('스캔 칸의 입력 수단', () => {
  it('소프트 키보드를 부르지 않는다', () => {
    render(<Field />);

    expect(screen.getByLabelText('스캔').inputMode).toBe('none');
  });
});
