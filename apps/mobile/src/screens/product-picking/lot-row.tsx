import { AlertBanner, Chip, IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { locationNameOrCode } from '../../patterns/location-label';
import { plantClock } from '../../patterns/plant-time';
import {
  canReplace,
  canUnpick,
  codeProblem,
  oqcTone,
  type ShipmentLotUnpickRecord,
  type ShipmentRequestLot,
} from './picking';

const t = messages.productPicking;

const STAGING = 'PUTAWAY_STAGING';

export interface CodeFieldState {
  editing: boolean;
  draft: string;
  saving: boolean;
  failed: boolean;
}

const portionPlaceOf = (portion: ShipmentRequestLot['portions'][number]): string | null =>
  portion.locationSystemRoleCode === STAGING || portion.locationCode === null
    ? null
    : locationNameOrCode({
        locationCode: portion.locationCode,
        aliasName: portion.locationAliasName,
      });

interface LotRowProps {
  lot: ShipmentRequestLot;
  uom: string;
  code: CodeFieldState;
  onReplace: () => void;
  onUnpick: () => void;
  onCodeEdit: () => void;
  onCodeDraft: (value: string) => void;
  onCodeCancel: () => void;
  onCodeSave: () => void;
  otherWarehouseQty?: number;
}

export const LotRow = ({
  lot,
  uom,
  otherWarehouseQty,
  code,
  onReplace,
  onUnpick,
  onCodeEdit,
  onCodeDraft,
  onCodeCancel,
  onCodeSave,
}: LotRowProps) => {
  const status = lot.oqcLotStatus;
  const editable = lot.statusCode === 'PICKED';
  const problem = codeProblem(code.draft);

  return (
    <li className="picking-lot">
      <div className="picking-lot__head">
        <strong data-full-lot={lot.lotNo} className="picking-lot__no">
          {lot.lotNo}
        </strong>
        {status === null ? null : <Chip status={oqcTone(status)}>{t.oqc[status]}</Chip>}
        <span className="picking-lot__qty">{t.lot.qty(String(lot.pickedQty), uom)}</span>
      </div>

      {lot.portions.length === 0 ? null : (
        <ul className="picking-lot__portions">
          {lot.portions.map((portion) => (
            <li key={`${String(portion.warehouseId)}-${String(portion.locationId)}`}>
              <span>{t.lot.portion(portion.warehouseName, portionPlaceOf(portion))}</span>
              {portion.locationSystemRoleCode === STAGING ? (
                <Chip status="warning">{t.lot.staging}</Chip>
              ) : null}
              <span>{String(portion.qty)}</span>
            </li>
          ))}
        </ul>
      )}

      {otherWarehouseQty === undefined || otherWarehouseQty <= 0 ? null : (
        <p className="picking__note picking-lot__split">
          {t.picked.otherWarehouseLeft(String(otherWarehouseQty), uom)}
        </p>
      )}

      {status === 'REJECTED' && lot.oqcResult !== null ? (
        <p className="picking__note">
          {t.lot.oqcResult(lot.oqcResult.round, plantClock(lot.oqcResult.resultAt))}
        </p>
      ) : null}

      {code.editing ? (
        <form
          className="picking-lot__code-edit"
          onSubmit={(event) => {
            event.preventDefault();
            if (problem === null) onCodeSave();
          }}
        >
          <TextField
            label={t.code.labelLimit}
            size="lg"
            fullWidth
            autoFocus
            value={code.draft}
            onChange={(event) => {
              onCodeDraft(event.target.value);
            }}
            helperText={t.code.count(code.draft.trim().length)}
            error={problem === null ? undefined : t.code.tooLong}
          />
          <div className="picking-lot__code-actions">
            <Button type="button" variant="outlined" size="lg" onClick={onCodeCancel}>
              {t.code.cancel}
            </Button>
            <Button
              type="submit"
              variant="outlined"
              size="lg"
              loading={code.saving}
              disabled={problem !== null}
            >
              {t.code.save}
            </Button>
          </div>
        </form>
      ) : (
        <div className="picking-lot__foot">
          <span className="picking-lot__code">
            <span className="picking-lot__code-label">{t.code.label}</span>
            <span>{lot.managementCode ?? t.code.empty}</span>
            {editable ? (
              <IconButton
                icon="edit"
                size="md"
                aria-label={t.code.edit(lot.lotNo)}
                onClick={onCodeEdit}
              />
            ) : null}
          </span>
          {canReplace(lot) ? (
            <Button
              className="picking-lot__replace"
              variant="outlined"
              size="sm"
              aria-label={`${lot.lotNo} ${t.lot.replace}`}
              onClick={onReplace}
            >
              {t.lot.replace}
            </Button>
          ) : null}
          {canUnpick(lot) ? (
            <Button
              className="picking-lot__unpick"
              variant="outlined"
              size="sm"
              aria-label={`${lot.lotNo} ${t.lot.unpick}`}
              onClick={onUnpick}
            >
              {t.lot.unpick}
            </Button>
          ) : null}
        </div>
      )}

      {code.failed ? <AlertBanner variant="error" title={t.code.failed} /> : null}
    </li>
  );
};

export const ReplacedRow = ({ lot, uom }: { lot: ShipmentRequestLot; uom: string }) => (
  <li className="picking-lot picking-lot--replaced">
    <div className="picking-lot__head">
      <strong data-full-lot={lot.lotNo} className="picking-lot__no">
        {lot.lotNo}
      </strong>
      <Chip status="idle">{t.lot.replaced}</Chip>
      <span className="picking-lot__qty">{t.lot.qty(String(lot.pickedQty), uom)}</span>
    </div>
    {lot.replacement === null ? null : (
      <p className="picking__note">
        {t.lot.replacedDetail(
          lot.replacement.nonconformanceNo,
          lot.replacement.worker?.workerName ?? '',
          plantClock(lot.replacement.replacedAt),
        )}
      </p>
    )}
  </li>
);

export const UnpickedRow = ({ lot, uom }: { lot: ShipmentLotUnpickRecord; uom: string }) => (
  <li className="picking-lot picking-lot--replaced">
    <div className="picking-lot__head">
      <strong data-full-lot={lot.lotNo} className="picking-lot__no">
        {lot.lotNo}
      </strong>
      <Chip status="idle">{t.lot.unpicked}</Chip>
      <span className="picking-lot__qty">{t.lot.qty(String(lot.pickedQty), uom)}</span>
    </div>
    <p className="picking__note">
      {t.lot.unpickedDetail(
        lot.reasonCode === 'OTHER' && lot.reasonText !== null
          ? lot.reasonText
          : t.unpick.reasons[lot.reasonCode],
        lot.worker?.workerName ?? '',
        plantClock(lot.unpickedAt),
      )}
    </p>
  </li>
);
