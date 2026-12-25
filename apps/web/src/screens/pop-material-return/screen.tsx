import { Navigate } from 'react-router';

import { useAccessiblePopScreens } from '../../patterns/pop-access';
import { usePopIdentity } from '../../patterns/pop-identity';
import { POP_HOME_PATH } from '../../patterns/pop-screen-catalog';
import { popViewMode } from '../../patterns/pop-view-mode';
import { PcMaterialReturn } from './pc-screen';
import { TouchMaterialReturn } from './touch-screen';

const RETURN_SCREEN_CODE = 'P-01-03';

export const PopMaterialReturnScreen = () => {
  const access = useAccessiblePopScreens();
  const { warehouseId } = usePopIdentity();
  const decided = access.state === 'ready' || access.state === 'empty';

  if (decided && !access.screens.some((screen) => screen.code === RETURN_SCREEN_CODE)) {
    return <Navigate to={POP_HOME_PATH} replace />;
  }

  return popViewMode(warehouseId) === 'pc' ? <PcMaterialReturn /> : <TouchMaterialReturn />;
};
