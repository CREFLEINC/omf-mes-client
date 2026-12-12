import { Icon } from '@crefle/web-ui';

import './task-facts.css';

export const TASK_FACTS = 'task-facts';

export interface TaskRouteProps {
  from?: string;
  to?: string;
  missing: string;
}

export const TaskRoute = ({ from, to, missing }: TaskRouteProps) => (
  <p className="task-route">
    {from === undefined ? null : (
      <>
        <span className="task-route__loc">{from}</span>
        <Icon name="arrow_forward" size={16} className="task-route__arrow" />
      </>
    )}
    {to === undefined ? (
      <span className="task-route__loc task-route__loc--none">{missing}</span>
    ) : (
      <span className="task-route__loc task-route__loc--to">{to}</span>
    )}
  </p>
);
