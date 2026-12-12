import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { PreviewPane, type PreviewPaneProps } from './preview-pane';

const t = messages.shotConversion;

export interface PreviewDialogProps extends PreviewPaneProps {
  optionsNote: ReactNode;
  onClose: () => void;
}

export const PreviewDialog = ({ optionsNote, onClose, ...pane }: PreviewDialogProps) => (
  <Dialog
    open
    onClose={onClose}
    size="md"
    title={t.board.previewAction}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {messages.common.close}
      </Button>
    }
  >
    <div className="dialog-scroll shot-conversion-preview-dialog">
      {optionsNote}
      <PreviewPane {...pane} />
    </div>
  </Dialog>
);
