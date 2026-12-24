import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';

const t = messages.materialInputScan;

export const SUBMIT = /투입 등록$/;

export const enteredPart = (): HTMLElement => screen.getByRole('region', { name: t.entered.title });

export const waitingPart = (): HTMLElement =>
  screen.getByRole('region', { name: t.issuedLots.title });

const lotRow = (part: HTMLElement, lotNo: string): HTMLElement =>
  within(part).getByText(lotNo).closest('tr') as HTMLElement;

export const enteredRow = (lotNo: string): HTMLElement => lotRow(enteredPart(), lotNo);

export const waitingRow = (lotNo: string): HTMLElement => lotRow(waitingPart(), lotNo);

export const isPendingLot = (lotNo: string): boolean => {
  const part = screen.queryByRole('region', { name: t.entered.title });
  const row = part === null ? null : within(part).queryByText(lotNo)?.closest('tr');

  return row != null && within(row).queryByText(t.entered.pending) !== null;
};
