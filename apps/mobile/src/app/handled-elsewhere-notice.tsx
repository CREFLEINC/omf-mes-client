import { IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';

import { playErrorTone } from '../patterns/error-tone';
import { useOutbox } from '../patterns/outbox';
import { ScreenNotice } from '../patterns/screen-notice';
import { isUnpickPath } from '../screens/material-picking/issue-errors';
import './handled-elsewhere-notice.css';

const t = messages.materialPicking;

export const HandledElsewhereNotice = () => {
  const { handledElsewhere, dismissHandledElsewhere } = useOutbox();

  const count = handledElsewhere.length;

  useEffect(() => {
    if (count > 0) playErrorTone();
  }, [count]);

  if (count === 0) return null;

  const picked = handledElsewhere.filter((entry) => !isUnpickPath(entry.path));
  const titles = handledElsewhere.map((entry) =>
    isUnpickPath(entry.path)
      ? t.waitedElsewhere.unpicked(entry.itemCode ?? entry.label)
      : t.waitedElsewhere.picked(`${entry.itemCode ?? entry.label} ${entry.qtyText ?? ''}`.trim()),
  );

  return (
    <ScreenNotice variant="warning" title={titles[0] ?? ''}>
      <div className="handled-elsewhere">
        <div>
          {titles.slice(1).map((title, index) => (
            <p key={index}>{title}</p>
          ))}
          {picked.length === 0 ? null : <p>{t.waitedElsewhere.putBack}</p>}
        </div>
        <IconButton
          icon="close"
          size="md"
          aria-label={t.pickDone.close}
          onClick={dismissHandledElsewhere}
        />
      </div>
    </ScreenNotice>
  );
};
