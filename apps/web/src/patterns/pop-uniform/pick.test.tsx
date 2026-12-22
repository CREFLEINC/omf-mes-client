import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PuLotNo, PuPickTile, PuTick, splitLotNo } from './pick';

describe('splitLotNo', () => {
  it('짧은 번호는 나누지 않는다', () => {
    expect(splitLotNo('SYN-LOT-0001')).toEqual(['SYN-LOT-0001']);
  });

  it('구분 기호가 있으면 가운데에 가까운 기호 뒤에서 나눈다', () => {
    expect(splitLotNo('SYN-ITEM-A|300|261117|100330|0001-S1')).toEqual([
      'SYN-ITEM-A|300|',
      '261117|100330|0001-S1',
    ]);
  });

  it('구분 기호가 없으면 뒷줄이 조금 길게 둘로 나눈다', () => {
    const [head, tail] = splitLotNo('M0000032026121700000218SYNTHETIC001');
    expect(head).toHaveLength(16);
    expect(`${head ?? ''}${tail ?? ''}`).toBe('M0000032026121700000218SYNTHETIC001');
  });
});

describe('PuLotNo', () => {
  it('두 줄로 나눠도 이어 읽으면 원래 번호다', () => {
    const lotNo = 'M0000032026121700000218SYNTHETIC001';
    render(<PuLotNo lotNo={lotNo} />);
    expect(screen.getByTitle(lotNo).textContent).toBe(lotNo);
  });
});

describe('선택 단추', () => {
  it('체크를 누르면 줄 누르기로 번지지 않는다', async () => {
    const onRow = vi.fn();
    const onToggle = vi.fn();
    render(
      <div onClick={onRow}>
        <PuTick checked={false} label="합성 선택" onToggle={onToggle} />
      </div>,
    );
    await userEvent.click(screen.getByRole('checkbox', { name: '합성 선택' }));
    expect(onToggle).toHaveBeenCalledOnce();
    expect(onRow).not.toHaveBeenCalled();
  });

  it('타일은 선택 상태를 알린다', () => {
    render(
      <PuPickTile checked label="합성 위치" onToggle={() => undefined}>
        A1
      </PuPickTile>,
    );
    expect(screen.getByRole('checkbox', { name: '합성 위치' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});
