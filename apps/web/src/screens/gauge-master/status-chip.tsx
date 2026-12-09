import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DISPOSED_STATUS_CODE } from './code-options';
import type { Equipment } from './types';

const t = messages.gaugeMaster.state;

export type GaugeState = 'active' | 'inactive' | 'disposed';

/**
 * 계측기 상태 하나 — 운용상태(운용 · 폐기)와 사용 여부(Y · N)를 「사용 · 사용 중지 · 폐기」 한 말로 합친다
 * (2026-12-09 사용자 결정 안 B). 폐기가 먼저다 — 폐기된 것은 사용 여부와 상관없이 폐기다.
 */
export const gaugeStateOf = (gauge: Pick<Equipment, 'statusCode' | 'isActive'>): GaugeState =>
  gauge.statusCode === DISPOSED_STATUS_CODE ? 'disposed' : gauge.isActive ? 'active' : 'inactive';

export const StateChip = ({ gauge }: { gauge: Pick<Equipment, 'statusCode' | 'isActive'> }) => {
  const state = gaugeStateOf(gauge);

  return (
    <Chip variant="status" size="sm" status={state === 'active' ? 'success' : 'idle'}>
      {t[state]}
    </Chip>
  );
};
