import { useOaAccess } from '../../patterns/oa-access';
import { useSession } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';

export const SHEET_TYPE = 'PQC';

export const SHEET_TEMPLATE_PATH = '/master-data/inspection-sheet-template';

export const useSheetForPqc = (): boolean => {
  const oa = useOaAccess();
  const { session } = useSession();
  return oa === 'oa' && toWebAccess(session?.permissions).allows(SHEET_TEMPLATE_PATH);
};
