import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { ChoiceRow } from '../../patterns/choice-row';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { formatPackQty, packageText, qtyText } from '../../patterns/package-qty';
import {
  labelCountOf,
  PACKAGE_UOM_CODES,
  registeredQtyOf,
  type PickUnit,
  type PickUnitKind,
  type PickUnitRegister,
} from './pick-unit';
import './unit-dialog.css';

const t = messages.materialPicking.unit;
const CART = 'CART';

interface UnitDialogProps {
  unit: PickUnit;
  item: { code: string; name: string };
  requested: number;
  uoms: ReadonlyMap<number, string>;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (body: PickUnitRegister) => void;
}

const qtyInputOf = (unit: PickUnit, kind: PickUnitKind): string =>
  String(registeredQtyOf(unit, kind) ?? '');

export const UnitDialog = ({
  unit,
  item,
  requested,
  uoms,
  busy,
  error,
  onCancel,
  onSubmit,
}: UnitDialogProps) => {
  const usedUomId = unit.packageUomId ?? unit.itemPackageUomId;
  const packageUoms = [...uoms].filter(
    ([id, code]) => PACKAGE_UOM_CODES.includes(code) || id === usedUomId,
  );
  const [choice, setChoice] = useState(
    unit.unitCode === 'CART' ? CART : String(usedUomId ?? packageUoms[0]?.[0] ?? CART),
  );
  const kind: PickUnitKind = choice === CART ? 'CART' : 'PACKAGE';
  const [text, setText] = useState(() => qtyInputOf(unit, kind));

  const registering = unit.unitCode === 'NONE';
  const before = registeredQtyOf(unit, kind);
  const unitName = uoms.get(Number(choice)) ?? '';
  const size = Number(text);
  const valid = text !== '' && size > 0;
  const qtyLabel = kind === 'CART' ? t.cartQty : t.packageQty(unitName);

  const requestText = t.request(formatPackQty(requested), unit.uomCode);
  const previewOf = (): ReactNode => {
    if (!valid) return requested > 0 ? requestText : null;
    if (kind === 'PACKAGE' && size === 1) return t.single;
    if (kind === 'PACKAGE' && unit.itemCartLoadQty !== null) return t.cartFirst;
    if (before !== null) {
      return before === size ? null : (
        <>
          <s>{qtyText(before, unit.uomCode, null)}</s> →{' '}
          <strong>{qtyText(size, unit.uomCode, null)}</strong>, {t.changeNote}
        </>
      );
    }
    if (requested <= 0) return null;

    const count = String(labelCountOf(requested, size));

    return (
      <>
        {requestText} →{' '}
        <strong>
          {kind === 'CART'
            ? t.carts(count)
            : packageText(requested, { unitName, qtyPerPackage: size }, unit.uomCode)}
        </strong>
        , {t.labels(count)}
      </>
    );
  };

  const submit = () => {
    if (!valid || busy) return;
    onSubmit({
      lotId: unit.lotId,
      unitCode: kind,
      qty: size,
      ...(kind === 'PACKAGE' ? { packageUomId: Number(choice) } : {}),
    });
  };

  return (
    <ConfirmDialog
      open
      title={registering ? t.registerTitle : t.fix}
      cancelLabel={t.cancel}
      proceedLabel={registering ? t.submitRegister : t.submitFix}
      proceedDisabled={!valid || busy}
      onCancel={() => {
        if (!busy) onCancel();
      }}
      onProceed={submit}
    >
      <div className="unit-dialog">
        <p className="unit-dialog__item">
          <strong>{item.code}</strong> {item.name}
        </p>
        <ChoiceRow
          label={t.packageUom}
          options={[
            ...packageUoms.map(([id, code]) => ({ value: String(id), label: code })),
            { value: CART, label: t.cart },
          ]}
          value={choice}
          onChange={(next) => {
            setChoice(next);
            if ((next === CART) !== (choice === CART)) {
              setText(qtyInputOf(unit, next === CART ? 'CART' : 'PACKAGE'));
            }
          }}
        />
        <label className="unit-dialog__qty">
          <strong>{kind === 'CART' ? t.oneCart : `1 ${unitName}`} =</strong>
          <span className="unit-dialog__field">
            <input
              aria-label={qtyLabel}
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              placeholder={t.qtyPlaceholder}
              value={text}
              disabled={busy}
              onFocus={(event) => {
                event.target.select();
              }}
              onChange={(event) => {
                if (/^\d*\.?\d*$/.test(event.target.value)) setText(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                event.currentTarget.blur();
              }}
            />
            {unit.uomCode}
          </span>
        </label>
        {error === null ? (
          <p className="unit-dialog__preview" role="status">
            {previewOf()}
          </p>
        ) : (
          <p className="unit-dialog__preview unit-dialog__preview--error" role="alert">
            {error}
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
};
