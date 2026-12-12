import { Chip, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.erpProductionOrder;

type ProgressCode = keyof typeof t.progress.status;

const CHIP_STATUS: Record<ProgressCode, ChipStatus> = {
  NOT_STARTED: 'idle',
  PARTIAL: 'info',
  COMPLETED: 'success',
  CANCELLED: 'error',
};

const isProgressCode = (code: string): code is ProgressCode => Object.hasOwn(CHIP_STATUS, code);

export const ProgressChip = ({ code }: { code: string | null | undefined }) => {
  if (code === null || code === undefined || code === '') return <>{t.values.missing}</>;
  if (!isProgressCode(code)) {
    return (
      <Chip variant="status" size="sm">
        {code}
      </Chip>
    );
  }
  return (
    <Chip variant="status" size="sm" status={CHIP_STATUS[code]}>
      {t.progress.status[code]}
    </Chip>
  );
};
