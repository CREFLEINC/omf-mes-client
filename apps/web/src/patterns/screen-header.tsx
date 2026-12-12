import { PageHeader } from '@crefle/web-ui';
import type { ComponentProps } from 'react';

import { HubActions, useHubActionsTarget } from './hub-actions';
import { usePageHub } from './page-hub';

export const ScreenHeader = (props: ComponentProps<typeof PageHeader>) => {
  const hub = usePageHub();
  const hubActionsTarget = useHubActionsTarget();

  if (hub === null) return <PageHeader {...props} />;
  if (props.actions === undefined || props.actions === null) return null;

  return hubActionsTarget === null ? (
    <div className="filter-actions">{props.actions}</div>
  ) : (
    <HubActions target={hubActionsTarget}>{props.actions}</HubActions>
  );
};
