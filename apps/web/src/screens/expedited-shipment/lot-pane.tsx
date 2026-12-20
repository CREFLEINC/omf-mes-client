import { AlertBanner, Chip, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import { ItemSpecEntry } from '../../patterns/item-spec';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { Select } from '../../patterns/select';
import { splitCodeName } from '../../patterns/split-code-name';
import type { ExpeditedLookup, ItemNameLookup } from './lookups';
import type { LotReleaseState } from './lot-release';
import { formatQty } from './quantity';
import type { ProductionLotCandidate } from './types';

const t = messages.expeditedShipment;

export interface LotPaneProps {
  lots: readonly ProductionLotCandidate[];
  truncated: boolean;
  isLoading: boolean;
  isError: boolean;
  selected: ProductionLotCandidate | null;
  release: LotReleaseState | null;
  items: ItemNameLookup;
  uoms: ExpeditedLookup;
  onSelect: (lotId: number | null) => void;
}

const ReleaseNotice = ({ release }: { release: LotReleaseState }) => {
  if (release.kind === 'held') {
    return (
      <AlertBanner variant="error" title={t.release.heldTitle}>
        {t.release.held}
      </AlertBanner>
    );
  }
  if (release.kind === 'inspection-pending') {
    return (
      <AlertBanner variant="error" title={t.release.inspectionPendingTitle}>
        {t.release.inspectionPending}
      </AlertBanner>
    );
  }

  return release.kind === 'unknown-hold' ? (
    <AlertBanner variant="info">{t.release.serverDecides}</AlertBanner>
  ) : null;
};

export const LotPane = ({
  lots,
  truncated,
  isLoading,
  isError,
  selected,
  release,
  items,
  uoms,
  onSelect,
}: LotPaneProps) => {
  const selectId = useId();

  const options = lots.map((lot) => ({
    value: String(lot.lotId),
    label: `${lot.lotNo} · ${lookupDisplayLabel(items.of(lot.itemId), lot.itemId)} · ${formatQty(lot.initialQty)}`,
  }));
  const selectedItem =
    selected === null
      ? null
      : splitCodeName(
          lookupDisplayLabel(items.of(selected.itemId), selected.itemId),
          messages.common.reference.empty,
        );

  return (
    <section className="pane" aria-label={t.panes.lot}>
      <h2>{t.panes.lot}</h2>

      {isError ? (
        <AlertBanner variant="error">{t.lot.loadFailed}</AlertBanner>
      ) : isLoading ? (
        <div role="status" aria-label={t.lot.loading}>
          <SkeletonText lines={2} />
        </div>
      ) : (
        <>
          <div className="field-cell wide-select">
            <InfoLabel
              htmlFor={selectId}
              label={t.lot.label}
              info={t.lot.unreceivedNotice}
              required
            />
            <Select
              id={selectId}
              options={options}
              value={selected === null ? null : String(selected.lotId)}
              placeholder={options.length === 0 ? t.lot.empty : t.lot.placeholder}
              onChange={(value) => onSelect(value === '' ? null : Number(value))}
            />
          </div>

          {truncated && <AlertBanner variant="warning">{t.lot.truncated}</AlertBanner>}
        </>
      )}

      {selected !== null && (
        <>
          <dl className="filter-bar">
            <div className="field-cell">
              <dt className="field-label">{t.lot.fields.lotNo}</dt>
              <dd>{selected.lotNo}</dd>
            </div>
            <div className="field-cell">
              <dt className="field-label">{t.lot.fields.itemCode}</dt>
              <dd>{selectedItem?.code}</dd>
            </div>
            <div className="field-cell">
              <dt className="field-label">{t.lot.fields.itemName}</dt>
              <dd>{selectedItem?.name}</dd>
            </div>
            <ItemSpecEntry
              of={{ itemId: selected.itemId }}
              className="field-cell"
              labelClassName="field-label"
            />
            <div className="field-cell">
              <dt className="field-label">{t.lot.fields.qty}</dt>
              <dd>
                {formatQty(selected.initialQty)} {lookupDisplayLabel(uoms, selected.uomId)}
              </dd>
            </div>
            <div className="field-cell">
              <dt className="field-label">{t.lot.fields.status}</dt>
              <dd>
                <Chip>{selected.held === undefined ? t.release.unknown : selected.statusCode}</Chip>
              </dd>
            </div>
          </dl>
          {release !== null && release.kind !== 'no-known-block' && (
            <div className="banner-slot">
              <ReleaseNotice release={release} />
            </div>
          )}
        </>
      )}
    </section>
  );
};
