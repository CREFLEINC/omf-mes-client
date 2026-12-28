import { messages } from '@omf-mes/i18n';

import { locationNameOrCode } from '../../patterns/location-label';
import { useLocationByCodeAnywhere } from '../../patterns/locations';
import type { PendingLotLookup } from './direct';

const d = messages.putaway.direct;

export const PutAwayPlace = ({
  putAway,
}: {
  putAway: NonNullable<PendingLotLookup['putAway']>;
}) => {
  const location = useLocationByCodeAnywhere(putAway.locationCode);

  return (
    <span className="putaway__verdict-line">
      {d.putAwayAt(locationNameOrCode(location.data ?? putAway), putAway.warehouseName)}
    </span>
  );
};
