import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { HubActions, useHubActionsTarget } from './hub-actions';
import { STOCK_SCOPE_PATHS } from './stock-scope';

export const ProductStockShortcut = () => {
  const target = useHubActionsTarget();

  if (target === null) return null;

  return (
    <HubActions target={target}>
      <Link className="action-link-button" to={`${STOCK_SCOPE_PATHS.product.status}?pending=true`}>
        {messages.stockStatus.actions.returnsShortcut}
      </Link>
    </HubActions>
  );
};
