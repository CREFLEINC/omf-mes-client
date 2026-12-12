import { useSession } from '../../patterns/session';
import { STOCK_SCOPE_PATHS, type StockScope } from '../../patterns/stock-scope';
import { toWebAccess } from '../../patterns/web-access';
import { StockStatusScreen } from './screen';

const DIRECT_REGISTRATION_PATH = '/logistics/stock-direct-registration';

export const StockStatusRoute = ({ scope }: { scope: StockScope }) => {
  const { session } = useSession();

  return (
    <StockStatusScreen
      scope={scope}
      canDisposal={toWebAccess(session?.permissions).allows(STOCK_SCOPE_PATHS[scope].disposal)}
      canDirectRegistration={toWebAccess(session?.permissions).allows(DIRECT_REGISTRATION_PATH)}
    />
  );
};
