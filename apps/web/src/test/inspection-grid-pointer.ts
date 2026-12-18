import { fireEvent } from '@testing-library/react';

export const gridPointer = (
  target: Window | Document | Node | Element,
  type: string,
  patch: Record<string, unknown> = {},
) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(
    event,
    { pointerId: 1, isPrimary: true, button: 0, clientX: 10, clientY: 10 },
    patch,
  );
  fireEvent(target, event);
};

export const dragInspectionCells = (from: HTMLElement, to: HTMLElement) => {
  gridPointer(from, 'pointerdown');
  gridPointer(to, 'pointermove', { clientX: 100, clientY: 100 });
  gridPointer(window, 'pointerup', { clientX: 100, clientY: 100 });
};
