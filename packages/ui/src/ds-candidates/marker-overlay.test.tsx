import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarkerOverlay, type OverlayMarker } from './marker-overlay';

const IMAGE_LABEL = '창고 도면';

const BOARD_RECT = { left: 40, top: 30, width: 200, height: 100 };

const MARKERS: OverlayMarker[] = [{ id: '7', x: 0.1, y: 0.2, label: 'A-01' }];

const TWO_MARKERS: OverlayMarker[] = [
  { id: '7', x: 0.1, y: 0.2, label: 'A-01' },
  { id: '8', x: 0.3, y: 0.4, label: 'A-02' },
];

const LOCKED_NOTE = '지금은 점을 찍거나 옮길 수 없습니다. 고르기는 됩니다.';

const stubRect = (element: HTMLElement): void => {
  element.getBoundingClientRect = (): DOMRect =>
    ({
      ...BOARD_RECT,
      right: BOARD_RECT.left + BOARD_RECT.width,
      bottom: BOARD_RECT.top + BOARD_RECT.height,
      x: BOARD_RECT.left,
      y: BOARD_RECT.top,
      toJSON: () => ({}),
    }) as DOMRect;
};

type BoardProps = ComponentProps<typeof MarkerOverlay>;

interface Harness {
  board: HTMLElement;
  pin: (label?: string) => HTMLElement;
  live: HTMLElement;
  update: (next: Partial<BoardProps>) => void;
  onPlace: ReturnType<typeof vi.fn>;
  onSelect: ReturnType<typeof vi.fn>;
  onMove: ReturnType<typeof vi.fn>;
}

const setup = (props: Partial<BoardProps> = {}): Harness => {
  const onPlace = vi.fn();
  const onSelect = vi.fn();
  const onMove = vi.fn();

  const view = (extra: Partial<BoardProps> = {}) => (
    <MarkerOverlay
      src="blob:map"
      imageLabel={IMAGE_LABEL}
      markers={MARKERS}
      onPlace={onPlace}
      onSelect={onSelect}
      onMove={onMove}
      {...props}
      {...extra}
    />
  );

  const { container, rerender } = render(view());

  const board = screen.getByRole('group', { name: IMAGE_LABEL });
  const live = container.querySelector<HTMLElement>('[aria-live="polite"]');

  if (live === null) throw new Error('낭독 영역이 서 있지 않습니다.');

  stubRect(board);

  return {
    board,
    live,
    pin: (label = 'A-01') => screen.getByRole('button', { name: label }),
    update: (next) => {
      rerender(view(next));
    },
    onPlace,
    onSelect,
    onMove,
  };
};

const press = (target: HTMLElement, clientX: number, clientY: number): void => {
  fireEvent.pointerDown(target, {
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    buttons: 1,
    clientX,
    clientY,
  });
};

/** ⚠ **`buttons` 를 반드시 준다** — jsdom 의 기본값은 0 이고, 그것은 「버튼을 뗐다」는 뜻이다. */
const moveTo = (target: HTMLElement, clientX: number, clientY: number): void => {
  fireEvent.pointerMove(target, {
    pointerId: 1,
    pointerType: 'mouse',
    buttons: 1,
    clientX,
    clientY,
  });
};

const hoverTo = (target: HTMLElement, clientX: number, clientY: number): void => {
  fireEvent.pointerMove(target, {
    pointerId: 1,
    pointerType: 'mouse',
    buttons: 0,
    clientX,
    clientY,
  });
};

const release = (target: HTMLElement, clientX: number, clientY: number): void => {
  fireEvent.pointerUp(target, { pointerId: 1, pointerType: 'mouse', clientX, clientY });
};

const touchDown = (
  target: HTMLElement,
  pointerId: number,
  clientX: number,
  clientY: number,
): void => {
  fireEvent.pointerDown(target, { pointerId, pointerType: 'touch', button: -1, clientX, clientY });
};

const touchMove = (
  target: HTMLElement,
  pointerId: number,
  clientX: number,
  clientY: number,
): void => {
  fireEvent.pointerMove(target, { pointerId, pointerType: 'touch', clientX, clientY });
};

const touchUp = (
  target: HTMLElement,
  pointerId: number,
  clientX: number,
  clientY: number,
): void => {
  fireEvent.pointerUp(target, { pointerId, pointerType: 'touch', clientX, clientY });
};

describe('MarkerOverlay — 놓기', () => {
  it('⭐ 빈 자리를 누르면 픽셀이 아니라 비율이 나간다', () => {
    const { board, onPlace } = setup();

    fireEvent.click(board, { clientX: 90, clientY: 55 });

    expect(onPlace).toHaveBeenCalledWith(0.25, 0.25);
  });

  it('⭐ 판 밖으로 나간 자리도 0~1 로 묶인다', () => {
    const { board, onPlace } = setup();

    fireEvent.click(board, { clientX: -40, clientY: 400 });

    expect(onPlace).toHaveBeenCalledWith(0, 1);
  });

  it('⛔ 표식을 누른 것은 놓기가 아니다 — 고르는 순간 점이 하나 더 생기면 안 된다', () => {
    const { pin, onPlace, onSelect } = setup();

    fireEvent.click(pin());

    expect(onSelect).toHaveBeenCalledWith('7');
    expect(onPlace).not.toHaveBeenCalled();
  });
});

describe('MarkerOverlay — 화살표로 밀기', () => {
  it('⭐ 한 번에 `step` 만큼 민다 — 마우스 없이도 옮길 수 있어야 한다', () => {
    const { pin, onMove } = setup();

    fireEvent.keyDown(pin(), { key: 'ArrowRight' });
    expect(onMove).toHaveBeenCalledWith('7', 0.11, 0.2);

    fireEvent.keyDown(pin(), { key: 'ArrowUp' });
    expect(onMove).toHaveBeenLastCalledWith('7', 0.1, 0.19);
  });

  it('⭐ `step` 은 밖에서 정한다', () => {
    const { pin, onMove } = setup({ step: 0.05 });

    fireEvent.keyDown(pin(), { key: 'ArrowDown' });

    expect(onMove).toHaveBeenCalledWith('7', 0.1, 0.25);
  });

  it('⛔ 판 밖으로는 못 민다 — 가장자리에서는 0·1 에 머문다', () => {
    const { pin, onMove } = setup({ markers: [{ id: '7', x: 0, y: 1, label: 'A-01' }] });

    fireEvent.keyDown(pin(), { key: 'ArrowLeft' });
    expect(onMove).toHaveBeenCalledWith('7', 0, 1);

    fireEvent.keyDown(pin(), { key: 'ArrowDown' });
    expect(onMove).toHaveBeenLastCalledWith('7', 0, 1);
  });

  it('화살표가 아닌 키는 건드리지 않는다', () => {
    const { pin, onMove } = setup();

    fireEvent.keyDown(pin(), { key: 'a' });

    expect(onMove).not.toHaveBeenCalled();
  });
});

describe('MarkerOverlay — 끌어 옮기기', () => {
  it('⛔ 2px 떨림은 이동이 아니다 — 고르려는 손이 점을 밀면 안 된다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 62, 50);
    release(marker, 62, 50);

    expect(onMove).not.toHaveBeenCalled();
  });

  it('⭐ 임계값을 넘으면 그때부터 매 이동이 나간다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 64, 50);
    expect(onMove).toHaveBeenCalledWith('7', 0.12, 0.2);

    moveTo(marker, 80, 80);
    expect(onMove).toHaveBeenLastCalledWith('7', 0.2, 0.5);
    expect(onMove).toHaveBeenCalledTimes(2);

    release(marker, 80, 80);
  });

  it('⭐ 마우스 임계값의 경계 — 딱 3px 은 드래그, 2.9px 과 대각선 2·2 는 아니다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 62.9, 50);
    expect(onMove).not.toHaveBeenCalled();

    moveTo(marker, 62, 52);
    expect(onMove).not.toHaveBeenCalled();

    press(marker, 60, 50);
    moveTo(marker, 63, 50);

    expect(onMove).toHaveBeenCalledWith('7', 0.115, 0.2);
  });

  it('⭐ 손가락의 6px 떨림은 드래그가 아니다 — 탭이 고르기로 남는다', () => {
    const { pin, onMove, onSelect } = setup();
    const marker = pin();

    touchDown(marker, 5, 60, 50);
    touchMove(marker, 5, 66, 50);
    touchUp(marker, 5, 66, 50);
    fireEvent.click(marker);

    expect(onMove).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith('7');
  });

  it('⭐ 손가락도 임계값을 넘으면 끌린다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    touchDown(marker, 5, 60, 50);
    touchMove(marker, 5, 70, 50);

    expect(onMove).toHaveBeenCalledWith('7', 0.15, 0.2);
  });

  it('⛔ 옮기고 손을 뗀 직후의 click 은 고르기가 아니다', () => {
    const { pin, onSelect } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 80, 80);
    release(marker, 80, 80);
    fireEvent.click(marker);

    expect(onSelect).not.toHaveBeenCalled();

    press(marker, 80, 80);
    release(marker, 80, 80);
    fireEvent.click(marker);

    expect(onSelect).toHaveBeenCalledWith('7');
  });

  it('⛔ 옮기다 놓은 자리가 판에 새어 새 점이 되지 않는다', () => {
    const { board, pin, onPlace } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 80, 80);
    release(marker, 80, 80);
    fireEvent.click(board, { clientX: 80, clientY: 80 });

    expect(onPlace).not.toHaveBeenCalled();
  });

  it('⛔ 터치 드래그 뒤 click 이 없어도 다음 판 누름이 씹히지 않는다', () => {
    const { board, pin, onPlace } = setup();
    const marker = pin();

    touchDown(marker, 5, 60, 50);
    touchMove(marker, 5, 80, 80);
    touchUp(marker, 5, 80, 80);

    touchDown(board, 6, 140, 80);
    touchUp(board, 6, 140, 80);
    fireEvent.click(board, { clientX: 140, clientY: 80 });

    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenCalledWith(0.5, 0.5);
  });

  it('⛔ `pointercancel` 로 끝난 드래그도 다음 판 누름을 먹지 않는다', () => {
    const { board, pin, onPlace } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 80, 80);
    fireEvent.pointerCancel(marker, { pointerId: 1, pointerType: 'mouse' });

    press(board, 140, 80);
    release(board, 140, 80);
    fireEvent.click(board, { clientX: 140, clientY: 80 });

    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenCalledWith(0.5, 0.5);
  });

  it('움직이지 않은 누름 뒤의 click 은 그대로 고르기다', () => {
    const { pin, onSelect } = setup();
    const marker = pin();

    press(marker, 60, 50);
    release(marker, 60, 50);
    fireEvent.click(marker);

    expect(onSelect).toHaveBeenCalledWith('7');
  });

  it('⛔ 오른쪽 버튼으로는 끌지 않는다 — 상황 메뉴를 부르다 점이 옮겨지면 안 된다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    fireEvent.pointerDown(marker, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 2,
      buttons: 2,
      clientX: 60,
      clientY: 50,
    });
    moveTo(marker, 80, 80);

    expect(onMove).not.toHaveBeenCalled();
  });

  it('⭐ 손가락은 버튼 번호를 따지지 않는다 — 터치는 `button: 0` 이 아니어도 끌린다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    touchDown(marker, 5, 60, 50);
    touchMove(marker, 5, 80, 80);

    expect(onMove).toHaveBeenCalledWith('7', 0.2, 0.5);
  });

  it('⛔ 이미 끌고 있으면 두 번째 손가락이 드래그를 빼앗지 않는다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    touchDown(marker, 5, 60, 50);
    touchDown(marker, 6, 100, 90);

    touchMove(marker, 5, 80, 80);
    expect(onMove).toHaveBeenCalledWith('7', 0.2, 0.5);

    touchMove(marker, 6, 140, 110);
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it('⭐ 제스처를 빼앗기면(`pointercancel`) 드래그가 끝난다 — 유령 이동이 남지 않는다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    press(marker, 60, 50);
    fireEvent.pointerCancel(marker, { pointerId: 1, pointerType: 'mouse' });
    moveTo(marker, 80, 80);

    expect(onMove).not.toHaveBeenCalled();
  });

  it('다른 포인터의 이동은 남의 드래그가 아니다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    press(marker, 60, 50);
    fireEvent.pointerMove(marker, { pointerId: 9, pointerType: 'touch', clientX: 80, clientY: 80 });

    expect(onMove).not.toHaveBeenCalled();
  });

  it('⛔ 끌던 표식이 아닌 이웃의 이동은 나가지 않는다', () => {
    const { pin, onMove } = setup({ markers: TWO_MARKERS });

    press(pin('A-01'), 60, 50);
    moveTo(pin('A-02'), 80, 80);

    expect(onMove).not.toHaveBeenCalled();
  });
});

describe('MarkerOverlay — 끝나지 못한 드래그', () => {
  it('⭐ 붙들기가 끊기면(`lostpointercapture`) 거기서 끝나고, 다음 드래그가 된다', () => {
    const { pin, live, onMove } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 80, 80);
    expect(onMove).toHaveBeenCalledTimes(1);

    fireEvent.lostPointerCapture(marker, { pointerId: 1, pointerType: 'mouse' });

    moveTo(marker, 100, 90);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(live.textContent).toBe('');

    press(marker, 60, 50);
    moveTo(marker, 80, 80);
    expect(onMove).toHaveBeenCalledTimes(2);
  });

  it('⭐ 버튼을 뗀 채 지나가는 마우스는 드래그를 버린다 — 커서를 따라오지 않는다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    press(marker, 60, 50);
    hoverTo(marker, 80, 80);

    expect(onMove).not.toHaveBeenCalled();

    press(marker, 60, 50);
    moveTo(marker, 80, 80);

    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith('7', 0.2, 0.5);
  });

  it('⭐ 마우스가 다시 누르면 묵은 드래그를 대신한다 — 임계값이 새 누름에서 다시 센다', () => {
    const { pin, onMove } = setup();
    const marker = pin();

    press(marker, 60, 50);
    press(marker, 100, 90);

    moveTo(marker, 101, 90);
    expect(onMove).not.toHaveBeenCalled();

    moveTo(marker, 105, 90);
    expect(onMove).toHaveBeenCalledWith('7', 0.325, 0.6);
  });

  it('⭐ 끌던 표식이 사라지면 다른 표식을 끌 수 있다', () => {
    const { pin, update, onMove } = setup({ markers: TWO_MARKERS });

    touchDown(pin('A-01'), 5, 60, 50);
    update({ markers: TWO_MARKERS.slice(1) });

    touchDown(pin('A-02'), 6, 100, 90);
    touchMove(pin('A-02'), 6, 120, 110);

    expect(onMove).toHaveBeenCalledWith('8', 0.4, 0.8);
  });

  it('⛔ 끌던 도중에 판이 잠기면 이동이 더 나가지 않는다', () => {
    const { pin, update, onMove } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 80, 80);
    expect(onMove).toHaveBeenCalledTimes(1);

    update({ readOnly: true });

    moveTo(marker, 100, 90);
    moveTo(marker, 120, 100);

    expect(onMove).toHaveBeenCalledTimes(1);
  });
});

describe('MarkerOverlay — 삼킬 click 의 시간창', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('⭐ 한참 뒤에 온 click 은 삼키지 않는다 — 늦게 오는 조작이 있다', () => {
    vi.useFakeTimers({ toFake: ['performance'] });

    const { pin, onSelect } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 80, 80);
    release(marker, 80, 80);

    vi.advanceTimersByTime(600);
    fireEvent.click(marker);

    expect(onSelect).toHaveBeenCalledWith('7');
  });
});

describe('MarkerOverlay — 잠긴 판', () => {
  it('⭐ 잠긴 사실이 판의 설명으로 전해진다', () => {
    const { board } = setup({ readOnly: true, describeReadOnly: LOCKED_NOTE });

    expect(board).toHaveAccessibleDescription(LOCKED_NOTE);
    expect(board).not.toHaveAttribute('aria-disabled');
    expect(board).not.toHaveAttribute('aria-readonly');
  });

  it('⛔ 문구를 받지 못하면 설명도 없다 — 부품이 제 말을 지어내지 않는다', () => {
    const { board } = setup({ readOnly: true });

    expect(board).not.toHaveAccessibleDescription();
  });

  it('잠기지 않은 판에는 잠금 설명이 붙지 않는다', () => {
    const { board } = setup({ describeReadOnly: LOCKED_NOTE });

    expect(board).not.toHaveAccessibleDescription();
  });

  it('⛔ 잠긴 동안에는 눌러도 점이 생기지 않고 끌어도 옮겨지지 않는다', () => {
    const { board, pin, onPlace, onMove } = setup({ readOnly: true });
    const marker = pin();

    fireEvent.click(board, { clientX: 90, clientY: 55 });
    fireEvent.keyDown(marker, { key: 'ArrowRight' });
    press(marker, 60, 50);
    moveTo(marker, 80, 80);
    release(marker, 80, 80);

    expect(onPlace).not.toHaveBeenCalled();
    expect(onMove).not.toHaveBeenCalled();
  });

  it('⭐ 잠겨도 고르기는 된다 — 읽기 전용이지 못 보는 것이 아니다', () => {
    const { pin, onSelect } = setup({ readOnly: true });

    fireEvent.click(pin());

    expect(onSelect).toHaveBeenCalledWith('7');
  });
});

describe('MarkerOverlay — 듣는 사람에게 보이는 판', () => {
  it('⭐ 판은 이름을 가진 묶음이다 — `application` 이 아니다', () => {
    const { board } = setup();

    expect(board).toHaveAttribute('role', 'group');
    expect(screen.queryByRole('application')).toBeNull();
  });

  it('⭐ 표식의 이름은 보이는 말과 같고, 자리는 설명으로 딸린다 — 기본값은 숫자뿐이다', () => {
    const { pin, live } = setup();

    expect(pin()).toHaveAccessibleName('A-01');
    expect(pin()).toHaveAccessibleDescription('10% / 20%');

    fireEvent.keyDown(pin(), { key: 'ArrowRight' });

    expect(live).toHaveTextContent('A-01: 11% / 20%');
  });

  it('⭐ 표식마다 제 자리 설명을 갖는다', () => {
    const { pin } = setup({ markers: TWO_MARKERS });

    expect(pin('A-01')).toHaveAccessibleDescription('10% / 20%');
    expect(pin('A-02')).toHaveAccessibleDescription('30% / 40%');
  });

  it('⭐ 문구는 밖에서 받는다 — 판이 한 나라 말을 품지 않는다', () => {
    const { pin, live } = setup({
      describePosition: (xPercent, yPercent) =>
        `Ngang ${String(xPercent)}%, dọc ${String(yPercent)}%`,
      describeMove: (label, xPercent, yPercent) =>
        `${label}: Ngang ${String(xPercent)}%, dọc ${String(yPercent)}%`,
    });

    expect(pin()).toHaveAccessibleDescription('Ngang 10%, dọc 20%');

    fireEvent.keyDown(pin(), { key: 'ArrowRight' });

    expect(live).toHaveTextContent('A-01: Ngang 11%, dọc 20%');
  });

  it('⭐ 드래그는 **끝에서 한 번만** 읽는다 — 이동마다 읽으면 낭독기가 폭주한다', () => {
    const { pin, live } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 64, 50);
    moveTo(marker, 80, 80);

    expect(live.textContent).toBe('');

    release(marker, 80, 80);

    expect(live).toHaveTextContent('A-01: 20% / 50%');
  });

  it('⛔ 임계값 안에서 끝난 누름은 아무 말도 하지 않는다', () => {
    const { pin, live } = setup();
    const marker = pin();

    press(marker, 60, 50);
    moveTo(marker, 62, 50);
    release(marker, 62, 50);

    expect(live.textContent).toBe('');
  });
});

describe('MarkerOverlay — 그림이 없을 때', () => {
  it('⭐ 안내와 표식이 «함께» 선다 — 도면을 받는 동안 편집 중인 점이 사라지면 안 된다', () => {
    const { pin } = setup({ src: undefined, placeholder: '도면을 올려 주세요.' });

    expect(screen.getByText('도면을 올려 주세요.')).toBeInTheDocument();
    expect(pin()).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('그림이 없어도 빈 자리를 눌러 점을 놓을 수 있다', () => {
    const { board, onPlace } = setup({ src: undefined, placeholder: '도면을 올려 주세요.' });

    fireEvent.click(board, { clientX: 140, clientY: 80 });

    expect(onPlace).toHaveBeenCalledWith(0.5, 0.5);
  });
});

describe('사각형 표식 — 크기 · 회전 손잡이', () => {
  const BOX: OverlayMarker = {
    id: '7',
    x: 0.5,
    y: 0.5,
    label: 'A-01',
    selected: true,
    width: 0.2,
    height: 0.2,
    rotation: 0,
  };

  const handle = (kind: 'resize' | 'rotate'): HTMLElement => {
    const found = document.querySelector<HTMLElement>(`[data-shape-handle="${kind}"]`);
    if (found === null) throw new Error(`${kind} 손잡이가 없습니다.`);
    return found;
  };

  it('비율 크기 · 회전으로 그린다', () => {
    const { pin } = setup({ markers: [{ ...BOX, rotation: 30 }] });

    expect(pin().style.width).toBe('20%');
    expect(pin().style.height).toBe('20%');
    expect(pin().style.transform).toBe('translate(-50%, -50%) rotate(30deg)');
  });

  it('⭐ 모서리 손잡이는 중심을 지킨 채 크기를 바꾼다 — 옮기기로 번지지 않는다', () => {
    const onShape = vi.fn();
    const { onMove } = setup({ markers: [BOX], onShape });

    press(handle('resize'), 160, 100);
    moveTo(handle('resize'), 170, 95);
    release(handle('resize'), 170, 95);

    expect(onShape).toHaveBeenLastCalledWith('7', { width: 0.3, height: 0.3, rotation: 0 });
    expect(onMove).not.toHaveBeenCalled();
  });

  it('⭐ 돌아간 표식은 그 축으로 잰다', () => {
    const onShape = vi.fn();
    setup({ markers: [{ ...BOX, rotation: 90 }], onShape });

    press(handle('resize'), 140, 100);
    moveTo(handle('resize'), 140, 110);

    expect(onShape).toHaveBeenLastCalledWith('7', { width: 0.3, height: 0.01, rotation: 90 });
  });

  it('회전 손잡이는 중심에서 포인터로 향하는 방향(위가 0도, 시계 방향) — Shift 는 15도씩', () => {
    const onShape = vi.fn();
    setup({ markers: [BOX], onShape });

    press(handle('rotate'), 140, 50);
    moveTo(handle('rotate'), 190, 80);
    expect(onShape).toHaveBeenLastCalledWith('7', { width: 0.2, height: 0.2, rotation: 90 });

    fireEvent.pointerMove(handle('rotate'), {
      pointerId: 1,
      pointerType: 'mouse',
      buttons: 1,
      shiftKey: true,
      clientX: 100,
      clientY: 60,
    });
    expect(onShape).toHaveBeenLastCalledWith('7', { width: 0.2, height: 0.2, rotation: 300 });
  });

  it('고르지 않았거나 잠긴 판에는 손잡이가 없다', () => {
    const onShape = vi.fn();
    const { update } = setup({ markers: [{ ...BOX, selected: false }], onShape });

    expect(document.querySelector('[data-shape-handle]')).toBeNull();

    update({ markers: [BOX], readOnly: true });
    expect(document.querySelector('[data-shape-handle]')).toBeNull();
  });
});

describe('사각형 표식 — 이름 줄바꿈 · 글자 맞추기', () => {
  const CELL: OverlayMarker = {
    id: '9',
    x: 0.5,
    y: 0.5,
    label: 'Z01-R001-L02-C03',
    width: 0.2,
    height: 0.2,
  };

  const PX_PER_FONT_PX = 10;
  const layout = {
    boxWidth: 200,
    boxHeight: 100,
    widthByLabel: new Map<string, number>(),
    extraWidth: 0,
  };
  const reflow = { count: 0, snapshot: '' };
  const labelState = (): string =>
    Array.from(document.querySelectorAll<HTMLElement>('.marker-overlay-pin-label'))
      .map((element) => `${element.style.fontSize}|${element.className}`)
      .join(',');
  const measured =
    (read: (element: HTMLElement) => number) =>
    (element: HTMLElement): number => {
      const now = labelState();

      if (now !== reflow.snapshot) {
        reflow.count += 1;
        reflow.snapshot = now;
      }

      return read(element);
    };
  const boxWidthOf = (element: HTMLElement): number =>
    layout.widthByLabel.get(element.getAttribute('aria-label') ?? '') ?? layout.boxWidth;
  const observed: { callback: ResizeObserverCallback | null; targets: Element[] } = {
    callback: null,
    targets: [],
  };
  const originals = new Map<string, PropertyDescriptor | undefined>();

  const fontPx = (element: HTMLElement): number =>
    Number.parseFloat(element.style.fontSize || '12');
  const isLabel = (element: HTMLElement): boolean =>
    element.classList.contains('marker-overlay-pin-label');
  const isBoxPin = (element: HTMLElement): boolean =>
    element.classList.contains('marker-overlay-box');

  const stubLayout = (name: string, read: (element: HTMLElement) => number): void => {
    originals.set(name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name));
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement) {
        return read(this);
      },
    });
  };

  beforeEach(() => {
    layout.boxWidth = 200;
    layout.boxHeight = 100;
    layout.widthByLabel = new Map();
    layout.extraWidth = 0;
    reflow.count = 0;
    reflow.snapshot = '';
    observed.callback = null;
    observed.targets = [];
    stubLayout(
      'scrollWidth',
      measured((el) => (isLabel(el) ? fontPx(el) * PX_PER_FONT_PX + layout.extraWidth : 0)),
    );
    stubLayout(
      'offsetHeight',
      measured((el) => (isLabel(el) ? fontPx(el) : 0)),
    );
    stubLayout(
      'clientWidth',
      measured((el) => (isBoxPin(el) ? boxWidthOf(el) : 0)),
    );
    stubLayout(
      'clientHeight',
      measured((el) => (isBoxPin(el) ? layout.boxHeight : 0)),
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          observed.callback = callback;
        }
        observe(target: Element) {
          observed.targets.push(target);
        }
        unobserve(target: Element) {
          observed.targets = observed.targets.filter((item) => item !== target);
        }
        disconnect() {
          observed.targets = [];
        }
      },
    );
  });

  afterEach(() => {
    for (const [name, descriptor] of originals) {
      if (descriptor === undefined) {
        Reflect.deleteProperty(HTMLElement.prototype, name);
      } else {
        Object.defineProperty(HTMLElement.prototype, name, descriptor);
      }
    }
    originals.clear();
    vi.unstubAllGlobals();
  });

  const labelOf = (pin: HTMLElement): HTMLElement => {
    const found = pin.querySelector<HTMLElement>('.marker-overlay-pin-label');
    if (found === null) throw new Error('이름 칸이 없습니다.');
    return found;
  };

  it('US2-6 ⭐ 이름은 `-` 뒤마다 줄바꿈 지점을 갖고, 접근 이름은 전체 코드 그대로다', () => {
    const { pin } = setup({ markers: [CELL] });
    const label = labelOf(pin('Z01-R001-L02-C03'));

    expect(label.innerHTML).toBe('Z01-<wbr>R001-<wbr>L02-<wbr>C03');
    expect(label.textContent).toBe('Z01-R001-L02-C03');
    expect(pin('Z01-R001-L02-C03')).toHaveAttribute('aria-label', 'Z01-R001-L02-C03');
  });

  it('US2-2 접근 이름을 따로 주면 그것이 버튼 이름이고, 보이는 글은 받은 글자 그대로다', () => {
    const { pin } = setup({
      markers: [{ ...CELL, label: 'A열 1번 랙', ariaLabel: 'Z01-R001 A열 1번 랙' }],
    });
    const label = labelOf(pin('Z01-R001 A열 1번 랙'));

    expect(label.textContent).toBe('A열 1번 랙');
    expect(label.innerHTML).toBe('A열 1번 랙');
  });

  it('US2-6 ⛔ 말줄임 규칙이 없다 — 이름 칸에 잘라 내는 모양이 붙지 않는다', () => {
    const { pin } = setup({ markers: [CELL] });
    const label = labelOf(pin('Z01-R001-L02-C03'));

    expect(label.style.textOverflow).toBe('');
    expect(label.style.overflow).toBe('');
  });

  it('US2-6 넘치지 않으면 12px 그대로다', () => {
    const { pin } = setup({ markers: [CELL] });
    const label = labelOf(pin('Z01-R001-L02-C03'));

    expect(label.style.fontSize).toBe('12px');
    expect(label).not.toHaveClass('marker-overlay-pin-label-overflow');
  });

  it('US2-6 ⭐ 넘치면 0.5px 씩 줄여 들어가는 크기에서 멈춘다', () => {
    layout.boxWidth = 95;
    const { pin } = setup({ markers: [CELL] });
    const label = labelOf(pin('Z01-R001-L02-C03'));

    expect(label.style.fontSize).toBe('9.5px');
    expect(label).not.toHaveClass('marker-overlay-pin-label-overflow');
  });

  it('US2-6 ⭐ 높이가 넘쳐도 줄인다', () => {
    layout.boxHeight = 10;
    const { pin } = setup({ markers: [CELL] });

    expect(labelOf(pin('Z01-R001-L02-C03')).style.fontSize).toBe('10px');
  });

  it('US2-6 ⭐ 최소 8px 에서 멈추고, 그래도 넘치면 자르지 않고 넘침 표시를 단다', () => {
    layout.boxWidth = 50;
    const { pin } = setup({ markers: [CELL] });
    const label = labelOf(pin('Z01-R001-L02-C03'));

    expect(label.style.fontSize).toBe('8px');
    expect(label).toHaveClass('marker-overlay-pin-label-overflow');
  });

  it('US2-6 ⭐ 상자가 커지면 다시 잰다 — 판이 커진 편집 창에서는 글자가 커진다', () => {
    layout.boxWidth = 50;
    const { pin } = setup({ markers: [CELL] });
    const box = pin('Z01-R001-L02-C03');

    expect(observed.targets).toContain(box);

    layout.boxWidth = 200;
    act(() => {
      observed.callback?.(
        [{ target: box } as unknown as ResizeObserverEntry],
        {} as ResizeObserver,
      );
    });

    expect(labelOf(box).style.fontSize).toBe('12px');
    expect(labelOf(box)).not.toHaveClass('marker-overlay-pin-label-overflow');
  });

  it('US1-7 ⭐ 폭이 다른 표식들을 한 번에 맞춰도 하나씩 맞춘 결과와 같다', () => {
    const widths = [200, 95, 87, 50];
    const cells = widths.map((width, index): OverlayMarker => {
      const label = `Z01-R00${String(index)}`;

      layout.widthByLabel.set(label, width);
      return { ...CELL, id: String(index), label };
    });
    const { pin } = setup({ markers: cells });

    expect(labelOf(pin('Z01-R000')).style.fontSize).toBe('12px');
    expect(labelOf(pin('Z01-R001')).style.fontSize).toBe('9.5px');
    expect(labelOf(pin('Z01-R002')).style.fontSize).toBe('8.5px');
    expect(labelOf(pin('Z01-R003')).style.fontSize).toBe('8px');
    expect(labelOf(pin('Z01-R003'))).toHaveClass('marker-overlay-pin-label-overflow');
    for (const label of ['Z01-R000', 'Z01-R001', 'Z01-R002']) {
      expect(labelOf(pin(label))).not.toHaveClass('marker-overlay-pin-label-overflow');
    }
  });

  it('US1-7 ⭐ 비율 계산이 넘쳐도 다시 재서 0.5px 씩 더 줄인다 — 하나씩 줄인 결과와 같다', () => {
    layout.boxWidth = 95;
    layout.extraWidth = 6;
    const { pin } = setup({ markers: [CELL] });
    const label = labelOf(pin('Z01-R001-L02-C03'));

    expect(label.style.fontSize).toBe('8.5px');
    expect(label).not.toHaveClass('marker-overlay-pin-label-overflow');
  });

  it('US1-7 ⭐ 표식 200개도 재배치는 표식 수와 무관하게 몇 번이다', () => {
    layout.boxWidth = 50;
    const many = Array.from({ length: 200 }, (_, index): OverlayMarker => ({
      ...CELL,
      id: String(index),
      label: `C-${String(index)}`,
    }));
    const { pin } = setup({ markers: many });

    expect(labelOf(pin('C-0')).style.fontSize).toBe('8px');
    expect(labelOf(pin('C-199'))).toHaveClass('marker-overlay-pin-label-overflow');
    expect(reflow.count).toBeLessThanOrEqual(4);
  });

  it('US1-7 ⭐ 맞추기가 끝나면 `onLabelsFitted` 를 한 번 부른다 — 같은 표식으로 다시 그리면 부르지 않고, 표식이 바뀌면 다시 부른다', () => {
    const onLabelsFitted = vi.fn();
    const { update } = setup({ markers: [CELL], onLabelsFitted });

    expect(onLabelsFitted).toHaveBeenCalledTimes(1);

    update({ markers: [CELL], onLabelsFitted });
    expect(onLabelsFitted).toHaveBeenCalledTimes(1);

    update({ markers: [CELL, { ...CELL, id: '10', label: 'Z01-R001-L02-C04' }], onLabelsFitted });
    expect(onLabelsFitted).toHaveBeenCalledTimes(2);
  });

  it('US1-7 사각형 표식이 없어도 `onLabelsFitted` 를 부른다 — 편집 창의 「그리는 중」이 걷힌다', () => {
    const onLabelsFitted = vi.fn();

    setup({ markers: [], onLabelsFitted });

    expect(onLabelsFitted).toHaveBeenCalledTimes(1);
  });

  it('US2-6 알약 표식(크기 없음)은 줄바꿈도 글자 맞추기도 하지 않는다', () => {
    const { pin } = setup({ markers: [{ id: '7', x: 0.1, y: 0.2, label: 'A-01' }] });
    const label = labelOf(pin());

    expect(label.innerHTML).toBe('A-01');
    expect(label.style.fontSize).toBe('');
    expect(observed.targets).not.toContain(pin());
  });
});

describe('표식의 강약 — tone', () => {
  it("⭐ `tone: 'muted'` 면 옅은 모양이다", () => {
    const { pin } = setup({ markers: [{ id: '7', x: 0.1, y: 0.2, label: 'A-01', tone: 'muted' }] });

    expect(pin()).toHaveClass('marker-overlay-pin-muted');
  });

  it("`tone` 이 없거나 `'default'` 면 지금 모양이다", () => {
    const { pin } = setup({
      markers: TWO_MARKERS.map((m, i) => (i === 0 ? m : { ...m, tone: 'default' })),
    });

    expect(pin('A-01')).not.toHaveClass('marker-overlay-pin-muted');
    expect(pin('A-02')).not.toHaveClass('marker-overlay-pin-muted');
  });

  it('⭐ 고른 표식은 tone 과 상관없이 채운 모양이다', () => {
    const { pin } = setup({
      markers: [{ id: '7', x: 0.1, y: 0.2, label: 'A-01', tone: 'muted', selected: true }],
    });

    expect(pin()).toHaveClass('marker-overlay-pin-selected');
    expect(pin()).not.toHaveClass('marker-overlay-pin-muted');
  });
});
