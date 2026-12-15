import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DISPOSED_STATUS_CODE } from './code-options';
import type { Equipment } from './types';

const t = messages.gaugeMaster.state;

export type GaugeState = 'active' | 'inactive' | 'disposed';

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
