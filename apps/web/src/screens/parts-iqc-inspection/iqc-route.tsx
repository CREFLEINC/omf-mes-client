import { useSearchParams } from 'react-router';

import { useOaAccess, useScopedPlants } from '../../patterns/oa-access';
import { IqcKindSelect, readIqcKind, withIqcKind } from '../incoming-rejection/kind';
import { IncomingRejectionScreen } from '../incoming-rejection/screen';
import { IqcInspectionScreen } from '../iqc-inspection/screen';
import { PartsIqcInspectionScreen } from './screen';

export const IqcInspectionRoute = () => {
  const access = useOaAccess();
  const plants = useScopedPlants();
  const [searchParams, setSearchParams] = useSearchParams();
  const kind = readIqcKind(searchParams);
  const kindSelect = (
    <IqcKindSelect value={kind} onChange={(next) => setSearchParams(withIqcKind(next))} />
  );

  if (kind === 'rejection') {
    return (
      <IncomingRejectionScreen
        ready={plants.status !== 'checking'}
        plants={plants.status !== 'ready' ? [] : access === 'oa' ? plants.oa : plants.parts}
        leading={kindSelect}
      />
    );
  }
  if (access === 'not-oa' && plants.status === 'ready' && plants.parts.length > 0) {
    return <PartsIqcInspectionScreen plants={plants.parts} leading={kindSelect} />;
  }
  return <IqcInspectionScreen leading={kindSelect} />;
};
