import type { ReactNode } from 'react';
import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

export const PlanCreationTools = ({
  disabled,
  addDisabled,
  onAdd,
  children,
  viewControl,
  context,
  replaceActions,
  leadingActions,
  hideAdd,
}: {
  disabled: boolean;
  addDisabled?: boolean;
  onAdd: () => void;
  children?: ReactNode;
  viewControl?: ReactNode;
  context?: ReactNode;
  replaceActions?: ReactNode;
  leadingActions?: ReactNode;
  hideAdd?: boolean;
}) => (
  <section className="erp-wo-plan-create" aria-label={messages.erpWoPlanning.creationTools.label}>
    {(viewControl || context) && (
      <div className="erp-wo-plan-create-view">
        {viewControl}
        {context}
      </div>
    )}
    {replaceActions !== undefined ? (
      replaceActions !== null && <div className="erp-wo-plan-create-actions">{replaceActions}</div>
    ) : (
      <div className="erp-wo-plan-create-actions">
        {leadingActions}
        {!hideAdd && (
          <Button variant="outlined" disabled={disabled || addDisabled} onClick={onAdd}>
            {messages.erpWorkOrderFlow.process.plan.add}
          </Button>
        )}
        {children}
      </div>
    )}
  </section>
);
