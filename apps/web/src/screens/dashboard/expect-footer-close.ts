import { messages } from '@omf-mes/i18n';
import { within } from '@testing-library/react';
import { expect } from 'vitest';

export function expectFooterCloseOnly(dialog: HTMLElement): HTMLElement {
  const buttons = within(dialog).getAllByRole('button', { name: messages.common.close });
  expect(buttons).toHaveLength(1);
  const close = buttons[0]!;
  expect(close.closest('[class*="_footer_"]')).not.toBeNull();
  return close;
}
