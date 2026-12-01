import { Chip } from '@crefle/web-ui';

import { type CodeOption, IN_SERVICE_STATUS_CODE, codeLabel } from './code-options';

/**
 * 운용상태 칩(#369 사용자 지시 — 목록 · 상세에서 라벨 모양으로). 값은 운용 · 폐기 둘뿐이다(EQUIPMENT_STATUS).
 * 운용은 초록, 그 밖은 회색 — 사용 여부 칩(`UsageChip`)과 같은 결 · 크기.
 */
export const StatusChip = ({
  statusCode,
  statusOptions,
}: {
  statusCode: string;
  statusOptions: CodeOption[];
}) => (
  <Chip
    variant="status"
    size="sm"
    status={statusCode === IN_SERVICE_STATUS_CODE ? 'success' : 'idle'}
  >
    {codeLabel(statusCode, statusOptions)}
  </Chip>
);
