import type { useShipmentMeasurements } from '../oqc-inspection/shipment-measurements';
import { toMeasurementDrafts } from '../pqc-inspection/measurement-draft';

type Measurements = Pick<ReturnType<typeof useShipmentMeasurements>, 'rows' | 'drafts'>;

export const hasMeasurementEntry = ({ rows, drafts }: Measurements): boolean =>
  JSON.stringify(drafts) !== JSON.stringify(toMeasurementDrafts(rows));
