import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';

/** 창 폭 한계 — 좁게는 48rem(768px), 넓게는 화면 폭에서 양옆 1rem 씩. */
const MIN_WIDTH = 768;
const EDGE = 32;
const KEY_STEP = 32;

const maxWidth = (minWidth: number): number => Math.max(minWidth, window.innerWidth - EDGE);
const clampWidth = (width: number, minWidth: number): number =>
  Math.round(Math.min(maxWidth(minWidth), Math.max(minWidth, width)));

const readStored = (storageKey: string): number | null => {
  try {
    const value = Number(window.localStorage.getItem(storageKey));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
};

const store = (storageKey: string, width: number): void => {
  try {
    window.localStorage.setItem(storageKey, String(width));
  } catch {
    /* 저장소가 막혀 있으면 이번 창에서만 쓴다. */
  }
};

/**
 * 대화상자 좌우 가장자리의 폭 조절 손잡이(사용자 지시 2026-12-07 「가로폭을 손으로 조정」). 목록 · 상세 사이 손잡이(B안 짧은
 * 막대)와 같은 모양으로 창 양쪽 가운데에 서고, 끌면 창이 가운데를 지킨 채 양쪽으로 넓어지거나 좁아진다. 화살표 키로도 바꾸고, 두 번
 * 누르면 기본 폭으로 돌아간다. 고른 폭은 `storageKey` 로 브라우저에 남겨 다음에 열어도 같다.
 * `minWidth` 는 가장 좁게 줄일 폭 — 기본 폭이 48rem 보다 좁은 창(단말 수정 등)은 더 작게 준다.
 */
export const DialogWidthGrip = ({
  label,
  storageKey,
  minWidth = MIN_WIDTH,
}: {
  label: string;
  storageKey: string;
  minWidth?: number;
}) => {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const dialogOf = (): HTMLDialogElement | null => anchorRef.current?.closest('dialog') ?? null;

  useLayoutEffect(() => {
    const stored = readStored(storageKey);
    const dialog = dialogOf();
    if (stored !== null && dialog !== null)
      dialog.style.width = `${String(clampWidth(stored, minWidth))}px`;
  }, [storageKey, minWidth]);

  const apply = (width: number): void => {
    const dialog = dialogOf();
    if (dialog === null) return;
    const next = clampWidth(width, minWidth);
    dialog.style.width = `${String(next)}px`;
    store(storageKey, next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    const dialog = dialogOf();
    if (dialog === null) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const side = handle.dataset.side === 'left' ? -1 : 1;
    const startX = event.clientX;
    const startWidth = dialog.getBoundingClientRect().width;
    /* 창은 가운데에 서 있어 한쪽을 dx 만큼 끌면 폭은 두 배로 바뀌어야 손잡이가 커서를 따라간다. */
    const move = (moveEvent: globalThis.PointerEvent): void =>
      apply(startWidth + side * 2 * (moveEvent.clientX - startX));
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('dialog-width-resizing');
      handle.classList.remove('is-dragging');
    };
    document.body.classList.add('dialog-width-resizing');
    handle.classList.add('is-dragging');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const dialog = dialogOf();
    if (dialog === null) return;
    const side = event.currentTarget.dataset.side === 'left' ? -1 : 1;
    const width = dialog.getBoundingClientRect().width;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      apply(width + (event.key === 'ArrowRight' ? side : -side) * KEY_STEP);
    }
  };

  const reset = (): void => {
    const dialog = dialogOf();
    if (dialog === null) return;
    dialog.style.removeProperty('width');
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      /* 저장소가 막혀 있으면 지울 것도 없다. */
    }
  };

  const width = (): number => Math.round(dialogOf()?.getBoundingClientRect().width ?? 0);

  return (
    <span ref={anchorRef} className="dialog-width-grips">
      {(['left', 'right'] as const).map((side) => (
        <div
          key={side}
          className="dialog-width-grip"
          data-side={side}
          role="separator"
          aria-orientation="vertical"
          aria-label={label}
          title={label}
          aria-valuemin={minWidth}
          aria-valuemax={typeof window === 'undefined' ? minWidth : maxWidth(minWidth)}
          aria-valuenow={width()}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onKeyDown={onKeyDown}
          onDoubleClick={reset}
        />
      ))}
    </span>
  );
};
