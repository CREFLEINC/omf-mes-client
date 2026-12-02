import { messages } from '@omf-mes/i18n';
import { within } from '@testing-library/react';
import { expect } from 'vitest';

/** 대시보드 팝업은 오른쪽 위 X 없이 아래 단추 줄의 [닫기] 하나로만 닫는다(omf-all-around#378). */
export function expectFooterCloseOnly(dialog: HTMLElement): HTMLElement {
  const buttons = within(dialog).getAllByRole('button', { name: messages.common.close });
  expect(buttons).toHaveLength(1);
  const close = buttons[0]!;
  expect(close.closest('[class*="_footer_"]')).not.toBeNull();
  return close;
}
