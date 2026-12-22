import { vi } from 'vitest';

export const showEveryScrollRow = (): (() => void) => {
  const height = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(200);
  const rect = vi
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 0, 100, 50));

  return () => {
    height.mockRestore();
    rect.mockRestore();
  };
};
