import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { ScannerAdapter } from './scanner';
import { useScanField } from './use-scan-field';

const Probe = ({
  onScan,
  scanner,
  applied,
}: {
  onScan: (v: string) => void;
  scanner?: ScannerAdapter;
  applied?: string | null;
}) => {
  const field = useScanField({ onScan, scanner, applied });
  return (
    <>
      <input aria-label="스캔" ref={field.ref} />
      <button type="button">다른 곳</button>
      <input aria-label="수량" />
      <button type="button" onClick={field.openManual}>
        직접 입력
      </button>
      <button type="button" onClick={field.submitManual}>
        찾기
      </button>
      <p>{field.manual ? '손 입력 중' : '스캔 대기'}</p>
      {field.pending === null ? null : (
        <>
          <p>{`되물음 ${field.pending}`}</p>
          <button type="button" onClick={field.acceptPending}>
            바꾸기
          </button>
          <button type="button" onClick={field.dismissPending}>
            그대로
          </button>
        </>
      )}
    </>
  );
};

const hide = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: hidden ? 'hidden' : 'visible',
  });
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('스캔 필드 결선', () => {
  it('붙는 순간 포커스를 가져간다', () => {
    render(<Probe onScan={vi.fn()} />);

    expect(screen.getByLabelText('스캔')).toHaveFocus();
  });

  it('직접 입력을 열면 소프트 키보드를 받는다', async () => {
    const user = userEvent.setup();
    render(<Probe onScan={vi.fn()} />);

    expect(screen.getByLabelText('스캔')).toHaveAttribute('inputmode', 'none');

    await user.click(screen.getByRole('button', { name: '직접 입력' }));

    expect(screen.getByLabelText('스캔')).toHaveAttribute('inputmode', 'text');
    expect(screen.getByText('손 입력 중')).toBeTruthy();
  });

  it('손으로 적은 것을 스캔값과 같은 길로 넘긴다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} />);

    await user.click(screen.getByRole('button', { name: '직접 입력' }));
    await user.type(screen.getByLabelText('스캔'), 'SYN-LOT-0010');
    await user.click(screen.getByRole('button', { name: '찾기' }));

    expect(onScan).toHaveBeenCalledWith('SYN-LOT-0010');
    expect(screen.getByText('스캔 대기')).toBeTruthy();
  });

  it('손으로 넘긴 뒤에도 다음 스캔을 온전히 받는다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} />);

    await user.click(screen.getByRole('button', { name: '직접 입력' }));
    await user.type(screen.getByLabelText('스캔'), 'ABC');
    await user.click(screen.getByRole('button', { name: '찾기' }));
    onScan.mockClear();

    await user.type(screen.getByLabelText('스캔'), 'XYZ');

    await waitFor(() => {
      expect(onScan).toHaveBeenCalledWith('XYZ');
    });
  });

  it('직접 입력 중에 스캔이 오면 손 입력을 접는다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} />);

    await user.click(screen.getByRole('button', { name: '직접 입력' }));
    expect(screen.getByText('손 입력 중')).toBeTruthy();

    await user.type(screen.getByLabelText('스캔'), 'SYN-LOT-0011{Enter}');

    expect(onScan).toHaveBeenCalledWith('SYN-LOT-0011');
    expect(screen.getByText('스캔 대기')).toBeTruthy();
    expect(screen.getByLabelText('스캔')).toHaveAttribute('inputmode', 'none');
  });

  it('스캔값을 그대로 넘긴다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} />);

    await user.type(screen.getByLabelText('스캔'), 'SYN-LOT-0001{Enter}');

    expect(onScan).toHaveBeenCalledWith('SYN-LOT-0001');
  });

  it('넘긴 뒤 입력 칸이 비워진다', async () => {
    const user = userEvent.setup();
    render(<Probe onScan={vi.fn()} />);

    const field = screen.getByLabelText('스캔');
    await user.type(field, 'SYN-LOT-0002{Enter}');

    expect(field).toHaveValue('');
  });

  it('포커스가 아무 데도 가지 않고 빠지면 되돌린다', async () => {
    render(<Probe onScan={vi.fn()} />);

    screen.getByLabelText('스캔').blur();

    await vi.waitFor(() => {
      expect(screen.getByLabelText('스캔')).toHaveFocus();
    });
  });

  it('단추를 누른 뒤에는 스캔 칸이 포커스를 되찾는다', async () => {
    const user = userEvent.setup();
    render(<Probe onScan={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: '다른 곳' }));

    await waitFor(() => {
      expect(screen.getByLabelText('스캔')).toHaveFocus();
    });
  });

  it('글자를 넣는 칸으로 옮겨 간 포커스는 뺏지 않는다', async () => {
    const user = userEvent.setup();
    render(<Probe onScan={vi.fn()} />);

    await user.click(screen.getByLabelText('수량'));
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });

    expect(screen.getByLabelText('수량')).toHaveFocus();
  });

  it('포커스가 어디에도 없으면 스캔 칸이 되찾는다', async () => {
    render(<Probe onScan={vi.fn()} />);
    const leaving = document.createElement('button');
    document.body.append(leaving);
    leaving.focus();
    leaving.remove();

    await waitFor(
      () => {
        expect(screen.getByLabelText('스캔')).toHaveFocus();
      },
      { timeout: 1500 },
    );
  });

  it('대화창이 열려 있는 동안에는 포커스를 되찾지 않는다', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Probe onScan={vi.fn()} />
        <dialog open aria-label="확인">
          <button type="button">확인</button>
        </dialog>
      </>,
    );

    await user.click(screen.getByRole('button', { name: '확인' }));
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });

    expect(screen.getByRole('button', { name: '확인' })).toHaveFocus();
  });

  it('Tab 으로 다음 컨트롤에 닿는다', async () => {
    const user = userEvent.setup();
    render(<Probe onScan={vi.fn()} />);

    await user.tab();

    expect(screen.getByRole('button', { name: '다른 곳' })).toHaveFocus();
  });

  it('연결한 어댑터를 쓴다', () => {
    const attach = vi.fn().mockReturnValue(() => {});
    const fake: ScannerAdapter = {
      getStatus: () => 'ready',
      onStatusChange: () => () => {},
      attach,
    };

    render(<Probe onScan={vi.fn()} scanner={fake} />);

    expect(attach).toHaveBeenCalledTimes(1);
  });

  it('사라질 때 어댑터 연결을 끊는다', () => {
    const detach = vi.fn();
    const fake: ScannerAdapter = {
      getStatus: () => 'ready',
      onStatusChange: () => () => {},
      attach: () => detach,
    };

    const { unmount } = render(<Probe onScan={vi.fn()} scanner={fake} />);
    unmount();

    expect(detach).toHaveBeenCalled();
  });
  it('잠금에서 돌아오면 스캔 칸이 포커스를 되찾는다', async () => {
    render(<Probe onScan={vi.fn()} />);
    const field = screen.getByLabelText('스캔');
    expect(field).toHaveFocus();

    hide(true);
    field.blur();
    expect(field).not.toHaveFocus();

    hide(false);

    await waitFor(() => {
      expect(field).toHaveFocus();
    });
  });

  it('가려져 있는 동안에는 포커스를 되돌리지 않는다', async () => {
    render(<Probe onScan={vi.fn()} />);
    const field = screen.getByLabelText('스캔');

    hide(true);
    field.blur();

    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });

    expect(field).not.toHaveFocus();
    hide(false);
  });

  it('포커스가 단추에 있어도 스캔이 닿는다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} />);

    screen.getByRole('button', { name: '다른 곳' }).focus();
    expect(screen.getByRole('button', { name: '다른 곳' })).toHaveFocus();

    await user.keyboard('SYN-LOT-0042{Enter}');

    expect(onScan).toHaveBeenCalledWith('SYN-LOT-0042');
  });

  it('다른 칸에 치는 글자는 가져오지 않는다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} />);

    const other = screen.getByLabelText('수량');
    await user.click(other);
    await user.keyboard('120');

    expect(other).toHaveValue('120');
    expect(onScan).not.toHaveBeenCalled();
    expect(screen.getByLabelText('스캔')).toHaveValue('');
  });

  it('이미 적용된 값이 있으면 바로 바꾸지 않고 되묻는다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} applied="SYN-LOT-0001" />);

    await user.type(screen.getByLabelText('스캔'), 'SYN-LOT-0002{Enter}');

    expect(onScan).not.toHaveBeenCalled();
    expect(screen.getByText('되물음 SYN-LOT-0002')).toBeTruthy();
  });

  it('되물은 값을 받으면 그때 넘긴다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} applied="SYN-LOT-0001" />);

    await user.type(screen.getByLabelText('스캔'), 'SYN-LOT-0002{Enter}');
    await user.click(screen.getByRole('button', { name: '바꾸기' }));

    expect(onScan).toHaveBeenCalledWith('SYN-LOT-0002');
    expect(screen.queryByText(/되물음/)).toBeNull();
  });

  it('되물은 값을 물리면 앞엣것이 남는다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} applied="SYN-LOT-0001" />);

    await user.type(screen.getByLabelText('스캔'), 'SYN-LOT-0002{Enter}');
    await user.click(screen.getByRole('button', { name: '그대로' }));

    expect(onScan).not.toHaveBeenCalled();
    expect(screen.queryByText(/되물음/)).toBeNull();
  });

  it('같은 값을 다시 읽으면 묻지 않는다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} applied="SYN-LOT-0001" />);

    await user.type(screen.getByLabelText('스캔'), 'SYN-LOT-0001{Enter}');

    expect(onScan).toHaveBeenCalledWith('SYN-LOT-0001');
    expect(screen.queryByText(/되물음/)).toBeNull();
  });

  it('적용된 값이 없으면 바로 넘긴다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<Probe onScan={onScan} />);

    await user.type(screen.getByLabelText('스캔'), 'SYN-LOT-0003{Enter}');

    expect(onScan).toHaveBeenCalledWith('SYN-LOT-0003');
  });

  it('되물은 값을 받을 때 한 번만 넘긴다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(
      <StrictMode>
        <Probe onScan={onScan} applied="SYN-LOT-0001" />
      </StrictMode>,
    );

    await user.type(screen.getByLabelText('스캔'), 'SYN-LOT-0002{Enter}');
    await user.click(screen.getByRole('button', { name: '바꾸기' }));

    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith('SYN-LOT-0002');
  });
  it('손 입력을 끝내면 포커스를 한 번 빼서 자판을 내린다', async () => {
    const user = userEvent.setup();
    render(<Probe onScan={vi.fn()} />);

    const field = screen.getByLabelText('스캔');
    const 흐름: string[] = [];
    field.addEventListener('blur', () => 흐름.push('빠짐'));
    field.addEventListener('focus', () => 흐름.push('돌아옴'));

    await user.click(screen.getByRole('button', { name: '직접 입력' }));
    흐름.length = 0;
    await user.type(field, 'ABC');
    await user.click(screen.getByRole('button', { name: '찾기' }));

    await waitFor(() => {
      expect(흐름).toContain('빠짐');
    });
    await waitFor(() => {
      expect(field).toHaveFocus();
    });
    expect(field).toHaveAttribute('inputmode', 'none');
  });
});

const PadProbe = ({ onScan, initial = '7' }: { onScan: (v: string) => void; initial?: string }) => {
  const field = useScanField({ onScan });
  const [qty, setQty] = useState(initial);

  return (
    <>
      <input aria-label="스캔" ref={field.ref} />
      <input
        aria-label="출고 수량"
        inputMode="none"
        value={qty}
        onChange={(event) => {
          setQty(event.target.value);
        }}
      />
    </>
  );
};

const TwoScanProbe = ({
  onLot,
  onLocation,
}: {
  onLot: (v: string) => void;
  onLocation: (v: string) => void;
}) => {
  const lot = useScanField({ onScan: onLot });
  const location = useScanField({ onScan: onLocation });

  return (
    <>
      <input aria-label="LOT 스캔" ref={lot.ref} />
      <input aria-label="위치 스캔" ref={location.ref} />
      <button type="button">다른 곳</button>
    </>
  );
};

const pressAt = (key: string, at: number) => {
  const target = document.activeElement;
  if (!(target instanceof HTMLInputElement)) throw new Error('입력 칸에 포커스가 없습니다');

  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'timeStamp', { value: at });

  if (fireEvent(target, event) && key.length === 1) {
    fireEvent.input(target, { target: { value: target.value + key } });
  }
};

describe('숫자판 칸에 포커스가 있을 때의 스캔', () => {
  it('수량 칸에 포커스가 있어도 스캔이 스캔 칸으로 간다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<PadProbe onScan={onScan} />);

    const qty = screen.getByLabelText('출고 수량');
    await user.click(qty);
    expect(qty).toHaveFocus();

    await user.keyboard('RM-1001|12.5|260731|SUP-001|0001{Enter}');

    expect(onScan).toHaveBeenCalledWith('RM-1001|12.5|260731|SUP-001|0001');
    expect(qty).toHaveValue('7');
    expect(screen.getByLabelText('스캔')).toHaveFocus();
  });

  it('숫자로 시작하는 LOT 도 앞 숫자까지 스캔 칸으로 옮기고 수량을 되돌린다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<PadProbe onScan={onScan} />);

    const qty = screen.getByLabelText('출고 수량');
    await user.click(qty);
    await user.keyboard('10427|12.5|260731|SUP-001|0001{Enter}');

    expect(onScan).toHaveBeenCalledWith('10427|12.5|260731|SUP-001|0001');
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(qty).toHaveValue('7');
  });

  it('화면이 느려 키 처리가 밀려도 스캔 앞 숫자를 수량에 남기지 않는다', () => {
    const onScan = vi.fn();
    render(<PadProbe onScan={onScan} />);

    const qty = screen.getByLabelText<HTMLInputElement>('출고 수량');
    qty.focus();
    let handledAt = 1000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => handledAt);

    [...'10427|A'].forEach((key, index) => {
      handledAt += 150;
      pressAt(key, 1000 + index * 5);
    });
    pressAt('Enter', 1040);
    clock.mockRestore();

    expect(onScan).toHaveBeenCalledWith('10427|A');
    expect(qty).toHaveValue('7');
  });

  it('숫자만 있는 바코드도 수량이 아니라 스캔으로 받는다', () => {
    const onScan = vi.fn();
    render(<PadProbe onScan={onScan} />);

    const qty = screen.getByLabelText<HTMLInputElement>('출고 수량');
    qty.focus();
    [...'8801234567890'].forEach((key, index) => pressAt(key, 1000 + index * 5));
    pressAt('Enter', 1070);

    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith('8801234567890');
    expect(qty).toHaveValue('7');
  });

  it('손으로 친 숫자 뒤의 Enter 는 스캔으로 보지 않는다', () => {
    const onScan = vi.fn();
    render(<PadProbe onScan={onScan} initial="" />);

    const qty = screen.getByLabelText<HTMLInputElement>('출고 수량');
    qty.focus();
    [...'120'].forEach((key, index) => pressAt(key, 1000 + index * 90));
    pressAt('Enter', 1270);

    expect(onScan).not.toHaveBeenCalled();
    expect(qty).toHaveValue('120');
  });

  it('수량 칸에 숫자만 들어오면 그대로 둔다', async () => {
    const user = userEvent.setup();
    const onScan = vi.fn();
    render(<PadProbe onScan={onScan} initial="" />);

    const qty = screen.getByLabelText('출고 수량');
    await user.click(qty);
    await user.keyboard('30');

    expect(qty).toHaveValue('30');
    expect(qty).toHaveFocus();
    expect(onScan).not.toHaveBeenCalled();
  });

  it('스캔 칸이 둘이면 포커스가 있는 칸이 받고 다른 칸은 가져가지 않는다', async () => {
    const user = userEvent.setup();
    const onLot = vi.fn();
    const onLocation = vi.fn();
    render(<TwoScanProbe onLot={onLot} onLocation={onLocation} />);

    await user.click(screen.getByLabelText('위치 스캔'));
    await user.keyboard('77HK-Z01{Enter}');

    expect(onLocation).toHaveBeenCalledWith('77HK-Z01');
    expect(onLot).not.toHaveBeenCalled();
  });

  it('스캔 칸이 둘이면 단추를 누른 뒤 마지막에 쓴 스캔 칸이 포커스를 되찾는다', async () => {
    const user = userEvent.setup();
    render(<TwoScanProbe onLot={vi.fn()} onLocation={vi.fn()} />);

    await user.click(screen.getByLabelText('LOT 스캔'));
    await user.click(screen.getByRole('button', { name: '다른 곳' }));

    await waitFor(() => {
      expect(screen.getByLabelText('LOT 스캔')).toHaveFocus();
    });
  });
});
