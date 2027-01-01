import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { FitName } from '../../patterns/fit-name';
import { formatPackQty } from '../../patterns/package-qty';
import { WorkCard } from '../../patterns/work-card';
import type { IssueRow } from './issue-rows';

const t = messages.materialPicking;

export type ScanResult =
  | { tone: 'success'; key: string; lotNo: string | null }
  | { tone: 'warning' | 'error'; title: string; lotNo: string | null; pickItemCode?: string };

interface ScanCardProps {
  result: ScanResult | null;
  row: IssueRow | null;
  uomOf: (uomId: number) => string;
  children?: ReactNode;
}

export const ScanCard = ({ result, row, uomOf, children }: ScanCardProps) => {
  if (result === null || (result.tone === 'success' && row === null)) return null;

  const scanned = result.tone === 'success' ? row : null;
  const cart = scanned?.cart ?? null;

  return (
    <WorkCard
      label={t.issueScreen.card}
      item={null}
      status={{
        tone: result.tone,
        title: result.tone === 'success' ? (scanned?.line.itemCode ?? '') : result.title,
      }}
      action={
        scanned === null ? null : (
          <span className="scan-card__qty">
            <strong>
              {cart === null
                ? `${String(scanned.done)}/${String(scanned.total)}`
                : formatPackQty(cart.qty)}
            </strong>{' '}
            {cart === null ? t.issueScreen.unit : uomOf(scanned.line.uomId)}
          </span>
        )
      }
    >
      {children == null ? null : <div className="pick-card__entry">{children}</div>}
      {scanned === null && result.lotNo === null ? null : (
        <div className="pick-card__entry">
          {scanned === null ? null : (
            <FitName
              className="work-card__name"
              text={scanned.line.itemName ?? ''}
              min={11}
              lines={1}
              plain
            />
          )}
          <p className="pick-card__lot scan-card__lot">
            {cart === null ? t.card.lot(result.lotNo ?? '') : t.cart.name(cart.number)}
          </p>
        </div>
      )}
    </WorkCard>
  );
};
