import { isNightShift, type Shift } from './shift';

export const ShiftChip = ({ shift }: { shift: Shift }) => (
  <span className={isNightShift(shift) ? 'pu-chip ws-shift is-night' : 'pu-chip ws-shift'}>
    {shift.shiftName}
  </span>
);
