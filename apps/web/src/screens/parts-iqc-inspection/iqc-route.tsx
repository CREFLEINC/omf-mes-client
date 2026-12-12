import { useOaAccess, useScopedPlants } from '../../patterns/oa-access';
import { IqcInspectionScreen } from '../iqc-inspection/screen';
import { PartsIqcInspectionScreen } from './screen';

export const IqcInspectionRoute = () => {
  const access = useOaAccess();
  const plants = useScopedPlants();

  if (access === 'not-oa' && plants.status === 'ready' && plants.parts.length > 0) {
    return <PartsIqcInspectionScreen plants={plants.parts} />;
  }
  return <IqcInspectionScreen />;
};
