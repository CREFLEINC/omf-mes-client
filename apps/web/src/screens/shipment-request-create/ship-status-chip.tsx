import { Chip, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { useInListTable } from '../../patterns/list-table';
import type { StatusWord } from '../../patterns/status-words';

const t = messages.shipmentRequestCreate;

type ShipStatusCode = keyof typeof t.shipStatus;

const SHIP_STATUS_CHIP: Record<ShipStatusCode, ChipStatus> = {
  NOT_STARTED: 'idle',
  PARTIAL: 'info',
  COMPLETED: 'success',
  CANCELLED: 'error',
};

export const SHIP_STATUS_WORDS: Record<ShipStatusCode, StatusWord> = {
  NOT_STARTED: 'Open',
  PARTIAL: 'Partial',
  COMPLETED: 'Done',
  CANCELLED: 'Canceled',
};

const isShipStatusCode = (code: string): code is ShipStatusCode =>
  Object.hasOwn(SHIP_STATUS_CHIP, code);

export const ShipStatusChip = ({
  shipStatusCode,
  statusCode,
}: {
  shipStatusCode: string | null;
  statusCode: string;
}) => {
  const inTable = useInListTable();
  const code = shipStatusCode ?? statusCode;

  return isShipStatusCode(code) ? (
    <Chip variant="status" size="sm" status={SHIP_STATUS_CHIP[code]}>
      {inTable ? SHIP_STATUS_WORDS[code] : t.shipStatus[code]}
    </Chip>
  ) : (
    <Chip variant="status" size="sm">
      {code}
    </Chip>
  );
};
