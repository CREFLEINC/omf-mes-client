import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CutHint } from './cut-hint';

describe('CutHint', () => {
  it('팝업 안에서는 팝업에 가려지지 않도록 팝업 안에 힌트를 띄운다', () => {
    render(
      <dialog open aria-label="팝업">
        <CutHint text="힌트" always delay={0}>
          칸
        </CutHint>
      </dialog>,
    );
    fireEvent.mouseEnter(screen.getByText('칸'));
    expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('tooltip'));
  });

  it('팝업 밖에서는 화면 맨 위에 힌트를 띄운다', () => {
    render(
      <CutHint text="힌트" always delay={0}>
        칸
      </CutHint>,
    );
    fireEvent.mouseEnter(screen.getByText('칸'));
    expect(screen.getByRole('tooltip').parentElement).toBe(document.body);
  });
});
