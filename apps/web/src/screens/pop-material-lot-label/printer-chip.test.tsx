import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  PC_PRINTER_KEY,
  setPrinterTerminal,
  terminalPrinterName,
} from '../../patterns/pop-printer-choice';
import { PrinterChip } from './printer-chip';
import type { PrinterView } from './types';

const picker = messages.popChrome.printerPicker;
const t = messages.popMaterialLotLabel.printer;

const view = (printerName: string, isDefault: boolean): PrinterView => ({
  printerName,
  displayName: `${printerName} 표시`,
  status: 'READY',
  statusMessage: null,
  isDefault,
});

const A = view('PRN-A', true);
const B = view('PRN-B', false);

const renderChip = (printers: PrinterView[], selected: PrinterView | null) => {
  const onSelect = vi.fn();
  render(
    <PrinterChip
      printers={printers}
      selected={selected}
      isLoading={false}
      isError={false}
      isLocked={false}
      onRetry={() => undefined}
      onSelect={onSelect}
      showNone
    />,
  );
  return onSelect;
};

describe('맨 위 줄 프린터 칩 — 「프린터 선택」 창(사용자 지시 2026-11-19)', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    setPrinterTerminal('T-1');
  });

  afterEach(() => {
    setPrinterTerminal(null);
    globalThis.localStorage.clear();
  });

  it('다른 줄을 누르고 [선택]하면 이 PC 프린터로 기억하고 화면에 알린다', async () => {
    const user = userEvent.setup();
    const onSelect = renderChip([A, B], A);

    await user.click(screen.getByRole('button', { name: `${t.choose}: ${A.displayName}` }));
    await user.click(screen.getByRole('option', { name: new RegExp(B.displayName, 'u') }));
    expect(onSelect).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: picker.select }));

    expect(onSelect).toHaveBeenCalledWith('PRN-B');
    expect(globalThis.localStorage.getItem(PC_PRINTER_KEY)).toBe('PRN-B');
    expect(terminalPrinterName()).toBe('PRN-B');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('[취소]는 아무것도 바꾸지 않는다', async () => {
    const user = userEvent.setup();
    const onSelect = renderChip([A, B], A);

    await user.click(screen.getByRole('button', { name: `${t.choose}: ${A.displayName}` }));
    await user.click(screen.getByRole('option', { name: new RegExp(B.displayName, 'u') }));
    await user.click(screen.getByRole('button', { name: picker.cancel }));

    expect(onSelect).not.toHaveBeenCalled();
    expect(terminalPrinterName()).toBeNull();
  });
});
