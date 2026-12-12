import { AlertBanner, SkeletonText, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { InfoLabel, InfoTip } from '../../patterns/info-tip';
import { Select } from '../../patterns/select';
import type { WarehouseResolution } from './lookups';
import type { LoadingInfoDraft } from './submission';

const t = messages.expeditedShipment.loading;

export interface LoadingInfoPaneProps {
  draft: LoadingInfoDraft;
  warehouse: WarehouseResolution;
  chosenWarehouseId: string;
  onChange: (patch: Partial<LoadingInfoDraft>) => void;
  onChangeWarehouse: (warehouseId: string) => void;
}

interface TextCellProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

const TextCell = ({ label, value, onChange }: TextCellProps) => {
  const id = useId();

  return (
    <div className="field-cell">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <TextField id={id} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
};

export const LoadingInfoPane = ({
  draft,
  warehouse,
  chosenWarehouseId,
  onChange,
  onChangeWarehouse,
}: LoadingInfoPaneProps) => {
  const warehouseId = useId();
  const warehouseNoteId = `${warehouseId}-note`;

  return (
    <section className="pane" aria-label={messages.expeditedShipment.panes.loading}>
      <h2>
        <span className="info-label">
          {messages.expeditedShipment.panes.loading}
          <InfoTip text={t.optional} />
        </span>
      </h2>

      <div className="filter-bar">
        <TextCell
          label={t.vehicleNo}
          value={draft.vehicleNo}
          onChange={(value) => onChange({ vehicleNo: value })}
        />
        <TextCell
          label={t.driverName}
          value={draft.driverName}
          onChange={(value) => onChange({ driverName: value })}
        />
        <TextCell
          label={t.sealNo}
          value={draft.sealNo}
          onChange={(value) => onChange({ sealNo: value })}
        />
      </div>

      {warehouse.kind === 'PENDING' && (
        <div role="status" aria-label={t.warehouseLoading}>
          <SkeletonText lines={1} />
        </div>
      )}
      {warehouse.kind === 'ERROR' && (
        <div className="banner-slot">
          <AlertBanner variant="error">{t.warehouseFailed}</AlertBanner>
        </div>
      )}
      {warehouse.kind === 'NONE' && (
        <div className="banner-slot">
          <AlertBanner variant="error">{t.warehouseNone}</AlertBanner>
        </div>
      )}
      {warehouse.kind === 'AUTO' && (
        <dl className="filter-bar">
          <div className="field-cell">
            <dt className="field-label">
              <span className="info-label">
                {t.warehouse}
                <InfoTip text={t.warehouseNote} />
              </span>
            </dt>
            <dd>{warehouse.label}</dd>
          </div>
        </dl>
      )}
      {warehouse.kind === 'AMBIGUOUS' && (
        <div className="field-cell wide-select">
          <InfoLabel htmlFor={warehouseId} label={t.warehouse} info={t.warehouseNote} required />
          <Select
            id={warehouseId}
            options={warehouse.options.map((option) => ({
              value: String(option.warehouseId),
              label: option.label,
            }))}
            value={chosenWarehouseId === '' ? null : chosenWarehouseId}
            placeholder={t.warehouse}
            aria-describedby={warehouseNoteId}
            onChange={onChangeWarehouse}
          />
          <span id={warehouseNoteId} className="field-note">
            {t.warehouseAmbiguous}
          </span>
        </div>
      )}
    </section>
  );
};
