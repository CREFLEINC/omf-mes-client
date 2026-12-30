import { Icon } from '@crefle/web-ui';
import type { ReactNode } from 'react';

import './dialog-note.css';

export type DialogNoteTone = 'info' | 'warning' | 'error';

const ICONS: Record<DialogNoteTone, string> = { info: 'info', warning: 'warning', error: 'error' };

export const DialogNote = ({
  tone,
  title,
  children,
}: {
  tone: DialogNoteTone;
  title: string;
  children?: ReactNode;
}) => (
  <div className="dialog-note" data-tone={tone} role={tone === 'info' ? 'status' : 'alert'}>
    <Icon name={ICONS[tone]} size={18} />
    <div className="dialog-note__text">
      <strong>{title}</strong>
      {children}
    </div>
  </div>
);
