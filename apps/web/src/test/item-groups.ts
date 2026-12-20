import { fireEvent, within } from '@testing-library/react';

export const expandItemGroups = (list: HTMLElement): void => {
  for (const toggle of within(list).queryAllByRole('button', { expanded: false })) {
    fireEvent.click(toggle);
  }
};
