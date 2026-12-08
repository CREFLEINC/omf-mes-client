import { Chip, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.shipmentRequestCreate;

type ShipStatusCode = keyof typeof t.shipStatus;

const SHIP_STATUS_CHIP: Record<ShipStatusCode, ChipStatus> = {
  NOT_STARTED: 'idle',
  PARTIAL: 'info',
  COMPLETED: 'success',
  CANCELLED: 'error',
};

const isShipStatusCode = (code: string): code is ShipStatusCode =>
  Object.hasOwn(SHIP_STATUS_CHIP, code);

/** S/O 출하 진행 칩 — 목록 상태 칸과 머리 표가 함께 쓴다. 출하 진행이 없으면 수주 상태 원본 코드를 그대로 보인다. */
export const ShipStatusChip = ({
  shipStatusCode,
  statusCode,
}: {
  shipStatusCode: string | null;
  statusCode: string;
}) => {
  const code = shipStatusCode ?? statusCode;

  return isShipStatusCode(code) ? (
    <Chip variant="status" size="sm" status={SHIP_STATUS_CHIP[code]}>
      {t.shipStatus[code]}
    </Chip>
  ) : (
    <Chip variant="status" size="sm">
      {code}
    </Chip>
  );
};
