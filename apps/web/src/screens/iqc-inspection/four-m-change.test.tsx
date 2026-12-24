import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { EMPTY_FOUR_M_CHANGE, FourMChange, type FourMChangeDraft } from './four-m-change';

const t = messages.iqcInspection.result.fourMChange;

describe('FourMChange', () => {
  it('체크하기 전에는 내용 칸이 없고, 체크하면 바뀐 초안을 올린다', async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <FourMChange draft={EMPTY_FOUR_M_CHANGE} onChange={onChange} disabled={false} />,
    );

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: t.label }));

    expect(onChange).toHaveBeenCalledWith({ ...EMPTY_FOUR_M_CHANGE, checked: true });
  });

  const Controlled = ({ initial = EMPTY_FOUR_M_CHANGE }: { initial?: FourMChangeDraft }) => {
    const [draft, setDraft] = useState<FourMChangeDraft>(initial);
    return <FourMChange draft={draft} onChange={setDraft} disabled={false} />;
  };
  const remarksDialog = () => screen.queryByRole('dialog', { name: t.remarksTitle });
});
