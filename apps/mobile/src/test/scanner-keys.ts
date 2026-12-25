import { fireEvent } from '@testing-library/react';

const SCANNER_KEY_GAP_MS = 5;

export const pressAt = (key: string, at: number) => {
  const target = document.activeElement;
  if (!(target instanceof HTMLInputElement)) throw new Error('입력 칸에 포커스가 없습니다');

  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'timeStamp', { value: at });

  if (fireEvent(target, event) && key.length === 1) {
    fireEvent.input(target, { target: { value: target.value + key } });
  }
};

export const scanLikeDevice = (value: string) => {
  const startedAt = performance.now();

  [...value, 'Enter'].forEach((key, index) => {
    pressAt(key, startedAt + index * SCANNER_KEY_GAP_MS);
  });
};
