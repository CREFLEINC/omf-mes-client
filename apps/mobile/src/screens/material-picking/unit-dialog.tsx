import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { ChoiceRow } from '../../patterns/choice-row';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { formatPackQty, packageText } from '../../patterns/package-qty';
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
const KINDS = ['PACKAGE', 'CART'] as const;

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
  const [kind, setKind] = useState<PickUnitKind>(unit.unitCode === 'CART' ? 'CART' : 'PACKAGE');
  const [text, setText] = useState(() => qtyInputOf(unit, kind));
  const usedUomId = unit.packageUomId ?? unit.itemPackageUomId;
  const packageUoms = [...uoms].filter(
    ([id, code]) => PACKAGE_UOM_CODES.includes(code) || id === usedUomId,
  );
  const [uomId, setUomId] = useState<number | null>(usedUomId ?? packageUoms[0]?.[0] ?? null);

  const registering = unit.unitCode === 'NONE';
  const before = registeredQtyOf(unit, kind);
  const unitName = uomId === null ? '' : (uoms.get(uomId) ?? '');
  const size = Number(text);
  const valid = text !== '' && size > 0 && (kind === 'CART' || uomId !== null);
  const qtyLabel = kind === 'CART' ? t.cartQty : t.packageQty(unitName);

  const sizeText = (qty: number): string =>
    kind === 'CART'
      ? t.cartPack(formatPackQty(qty), unit.uomCode)
      : messages.materialPicking.pack.perPackage(unitName, formatPackQty(qty), unit.uomCode);

  const previewOf = (): string[] => {
    if (!valid) return [];
    if (kind === 'PACKAGE' && size === 1) return [t.single];
    if (kind === 'PACKAGE' && unit.itemCartLoadQty !== null) return [t.cartFirst];
    if (before !== null) {
      return before === size
        ? [sizeText(size)]
        : [t.change(sizeText(before), `${formatPackQty(size)} ${unit.uomCode}`), t.changeNote];
    }
    if (requested <= 0) return [sizeText(size)];

    const count = labelCountOf(requested, size);
    const result =
      kind === 'CART'
        ? t.carts(String(count))
        : packageText(requested, { unitName, qtyPerPackage: size }, unit.uomCode);

    return [t.request(formatPackQty(requested), unit.uomCode, result), t.labels(String(count))];
  };

  const submit = () => {
    if (!valid || busy) return;
    onSubmit({
      lotId: unit.lotId,
      unitCode: kind,
      qty: size,
      ...(kind === 'PACKAGE' && uomId !== null ? { packageUomId: uomId } : {}),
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
          label={t.kind}
          options={KINDS.map((value) => ({ value, label: t.kinds[value] }))}
          value={kind}
          onChange={(next) => {
            setKind(next);
            setText(qtyInputOf(unit, next));
          }}
        />
        {kind === 'CART' ? null : (
          <ChoiceRow
            label={t.packageUom}
            options={packageUoms.map(([id, code]) => ({ value: String(id), label: code }))}
            value={uomId === null ? null : String(uomId)}
            onChange={(next) => {
              setUomId(Number(next));
            }}
          />
        )}
        <label className="unit-dialog__qty">
          <span>{qtyLabel}</span>
          <span className="unit-dialog__field">
            <input
              aria-label={qtyLabel}
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              placeholder="0"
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
            {previewOf().map((line) => (
              <span key={line}>{line}</span>
            ))}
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
