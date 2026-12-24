import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EMPTY_ISSUE_FORM, type IssueFormValue } from './issue-form';
import { IssueFormPane, type IssueFormPaneProps } from './issue-form-pane';

vi.mock('../../patterns/item-text');

const t = messages.emergencyWorkOrder.form;
const ITEM = { itemId: 5001, itemCode: 'SYN-ITEM-0001', itemName: '합성 품목', baseUomId: 11 };

const filled: IssueFormValue = {
  itemId: '5001',
  orderQty: '200',
  dueDate: '2026-08-06',
  remarks: '고객 긴급 요청',
};

const renderPane = (overrides: Partial<IssueFormPaneProps> = {}) => {
  const onChange = vi.fn();

  render(
    <IssueFormPane
      value={filled}
      errors={{}}
      item={ITEM}
      uomLabel="EA"
      onChange={onChange}
      {...overrides}
    />,
  );

  return { onChange, user: userEvent.setup() };
};

describe('IssueFormPane', () => {
  describe('고친 값을 그대로 올린다', () => {
    it.each([
      ['수량', t.orderQty, 'orderQty' as const, '5'],
      ['사유', t.reason, 'remarks' as const, '급'],
    ])('%s', async (_name, label, field, typed) => {
      const { onChange, user } = renderPane({ value: EMPTY_ISSUE_FORM });

      await user.type(screen.getByLabelText(label), typed);

      expect(onChange).toHaveBeenCalledWith({ ...EMPTY_ISSUE_FORM, [field]: typed });
    });
  });
});
