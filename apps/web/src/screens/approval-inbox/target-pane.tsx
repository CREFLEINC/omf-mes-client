import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { TargetOpenState } from './target';

const t = messages.approvalInbox;

export interface TargetPaneProps {
  name: string;
  openState: TargetOpenState;
  onOpen: (path: string) => void;
}

export const TargetPane = ({ name, openState, onOpen }: TargetPaneProps) => {
  return (
    <div className="approval-inbox-target-row" role="group" aria-label={t.panes.target}>
      <span className="approval-inbox-target-name">{name}</span>
      {openState.kind === 'open' && (
        <Button
          variant="outlined"
          size="sm"
          onClick={() => {
            onOpen(openState.path);
          }}
        >
          {t.target.open}
        </Button>
      )}
    </div>
  );
};
