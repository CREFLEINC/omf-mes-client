import { IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { DialogNote } from '../../patterns/dialog-note';
import { useRevealedRows } from '../../patterns/reveal-rows';
import './lot-popup.css';

const t = messages.shopfloorReceipt.lotPopup;

export type LotTab = 'scanned' | 'waiting';

export const LotPopup = <Row,>({
  title,
  tab,
  counts,
  rows,
  warning,
  placeable,
  renderRow,
  onTab,
  onClose,
}: {
  title: string;
  tab: LotTab;
  counts: Readonly<Record<LotTab, number>>;
  rows: readonly Row[];
  warning: string | null;
  placeable: boolean;
  renderRow: (row: Row) => ReactNode;
  onTab: (tab: LotTab) => void;
  onClose: () => void;
}) => {
  const titleId = useId();
  const { revealed, tailRef } = useRevealedRows(rows, tab);
  useBackStep(true, onClose);

  return (
    <div
      className="lot-popup"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-labelledby={titleId} className="lot-popup__panel">
        <header className="lot-popup__head">
          <h2 id={titleId} className="lot-popup__title">
            {title}
          </h2>
          <IconButton icon="close" size="md" aria-label={t.dismiss} onClick={onClose} />
        </header>
        <div className="lot-popup__tabs">
          {(['scanned', 'waiting'] as const).map((each) => (
            <button
              key={each}
              type="button"
              aria-pressed={tab === each}
              onClick={() => {
                onTab(each);
              }}
            >
              {t.tabs[each](counts[each])}
            </button>
          ))}
        </div>
        {warning === null ? null : <DialogNote tone="warning" title={warning} />}
        <div key={tab} className="lot-popup__list">
          {rows.length === 0 ? (
            <p className="lot-popup__empty">{t.empty[tab]}</p>
          ) : (
            <table className="shopfloor-receipt__table shopfloor-receipt__table--items">
              <colgroup>
                <col />
                <col className="shopfloor-receipt__col-received" />
                {placeable ? <col className="shopfloor-receipt__col-check" /> : null}
              </colgroup>
              <tbody>{revealed.map(renderRow)}</tbody>
            </table>
          )}
          {revealed.length < rows.length ? <div ref={tailRef} /> : null}
        </div>
        <footer className="lot-popup__foot">
          <Button variant="filled" size="2xl" onClick={onClose}>
            {messages.common.close}
          </Button>
        </footer>
      </div>
    </div>
  );
};
