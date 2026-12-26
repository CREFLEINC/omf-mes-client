const plain = (text: string): string => text.replace(/\s+/gu, ' ').trim();

export const resultTitle =
  (title: string) =>
  (_: string, element: Element | null): boolean =>
    element?.tagName === 'STRONG' && plain(element.textContent) === plain(title);
