import { messages } from '@omf-mes/i18n';

import { PuBand } from '../../patterns/pop-uniform';
import type { CurrentLotView } from './queries';

const t = messages.runningChange;

export const CurrentLotBand = ({ lot }: { lot: CurrentLotView }) => (
  <PuBand
    title={t.band.currentLot}
    label={t.band.currentLot}
    no={lot.lotNo}
    items={[
      {
        label: t.band.progress,
        value:
          lot.goodQty === null
            ? t.currentLot.progressUnknown(lot.targetQty)
            : t.band.progressValue(lot.goodQty, lot.targetQty),
      },
    ]}
  />
);
