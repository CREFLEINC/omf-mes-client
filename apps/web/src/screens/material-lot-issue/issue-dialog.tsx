import { AlertBanner, Button, Checkbox, Chip, Dialog, TextField } from '@crefle/web-ui';
import type { MaterialLotBatchCreated } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { InfoLabel, InfoTip } from '../../patterns/info-tip';
import { ItemSpecSuffix } from '../../patterns/item-spec';
import { SaveErrorBanner } from '../../patterns/master';
import {
  checkBatch,
  isIntegerUom,
  lotNoPattern,
  prefillBatch,
  toBatchBody,
  useItemLotDefault,
  useItemStorageUnit,
  useUomOptions,
  type BatchDraft,
  type BatchSource,
} from '../../patterns/material-lot-batch';
import { formatBaseQty, formatPackage } from '../../patterns/package-qty';
import { plantToday } from '../../patterns/plant-time';
import { Select } from '../../patterns/select';
import { useIssueBatch } from './mutations';
import { groupKey, type Group } from './types';

const t = messages.materialLotIssue;
const td = t.dialog;

export interface IssueDialogProps {
  plantId: number;
  groups: readonly Group[];
  fixed: Group | null;
  onClose: () => void;
  onIssued: (created: MaterialLotBatchCreated, group: Group) => void;
}

const PREVIEW_ROWS = 5;

const SOURCE_STATUS: Record<BatchSource, 'success' | 'info' | 'idle'> = {
  item: 'success',
  itemStorage: 'info',
  none: 'idle',
};

export const IssueDialog = ({ plantId, groups, fixed, onClose, onIssued }: IssueDialogProps) => {
  const reasonId = useId();
  const lotCountId = useId();
  const packageUomId = useId();
  const [pickedKey, setPickedKey] = useState<string | null>(
    fixed !== null ? groupKey(fixed) : null,
  );
  const group = fixed ?? groups.find((candidate) => groupKey(candidate) === pickedKey) ?? null;
  const target =
    group === null ? null : { plantId, supplierId: group.supplierId, itemId: group.itemId };

  const storage = useItemStorageUnit(group?.itemId ?? null);
  const itemDefault = useItemLotDefault(group?.itemId ?? null);
  const uoms = useUomOptions();

  const [filled, setFilled] = useState<{
    key: string;
    source: BatchSource;
    noPackage: boolean;
  } | null>(null);
  const [draft, setDraft] = useState<BatchDraft | null>(null);
  const key = group === null ? null : groupKey(group);
  const ready = group !== null && !storage.isPending;
  if (ready && key !== null && filled?.key !== key) {
    const prefill = prefillBatch(itemDefault.data ?? null, storage.data ?? null);
    setFilled({ key, source: prefill.source, noPackage: prefill.defaultWithoutPackage });
    setDraft(prefill.draft);
  }

  const issue = useIssueBatch((created) => {
    if (group !== null) onIssued(created, group);
  });

  const uomCode = group?.uomCode ?? '';
  const integerOnly = isIntegerUom(uoms.data, uomCode);
  const check = draft === null ? null : checkBatch(draft, integerOnly);
  const showDraft = draft !== null && filled?.key === key;

  const edit = (patch: Partial<BatchDraft>): void => {
    issue.reset();
    setDraft((previous) => (previous === null ? previous : { ...previous, ...patch }));
  };

  const packageUoms = (uoms.data ?? []).filter((row) => row.uomCode !== uomCode);
  const packageUomCode = (uomId: number | null): string =>
    uoms.data?.find((row) => row.uomId === uomId)?.uomCode ?? '';
  const packageUomName = (uomId: number | null): string | null =>
    uoms.data?.find((row) => row.uomId === uomId)?.uomName ?? null;

  const pkgText =
    check?.package === null || check?.package === undefined
      ? null
      : formatPackage({
          uomCode: packageUomCode(check.package.uomId),
          uomName: packageUomName(check.package.uomId),
          count: check.package.count,
          qtyPerPackage: check.package.qtyPerPackage,
        });

  const lotQtyValue =
    draft === null
      ? ''
      : draft.packageOn &&
          !draft.lotQtyEdited &&
          check?.product !== null &&
          check?.product !== undefined
        ? String(check.product)
        : draft.lotQty;

  const touched = (value: string): boolean => value.trim() !== '';
  const errors = check?.errors ?? {};
  const packageError =
    draft === null
      ? null
      : errors.packageCount !== undefined && touched(draft.packageCount)
        ? td.errors.packageCount
        : errors.qtyPerPackage !== undefined && touched(draft.qtyPerPackage)
          ? td.errors.qtyPerPackage
          : null;
  const lotQtyError =
    draft === null || !touched(lotQtyValue)
      ? null
      : errors.lotQty === 'integer'
        ? td.errors.integer(uomCode)
        : errors.lotQty === 'required'
          ? td.errors.lotQty
          : null;
  const lotCountError =
    draft !== null && touched(draft.lotCount) && errors.lotCount !== undefined
      ? td.errors.lotCount
      : null;
  const mismatchText =
    errors.mismatch === true &&
    check?.lotQty !== null &&
    check?.lotQty !== undefined &&
    pkgText !== null
      ? td.errors.mismatch(
          formatBaseQty(check.lotQty, uomCode),
          pkgText,
          formatBaseQty(check.product ?? 0, uomCode),
        )
      : null;

  const summary =
    check?.ok === true && check.lotQty !== null && check.lotCount !== null && group !== null ? (
      <>
        <span>
          {td.summary(
            check.lotCount,
            formatBaseQty(check.lotQty, uomCode),
            pkgText,
            formatBaseQty(check.lotQty * check.lotCount, uomCode),
            check.supplierLotNo,
          )}
        </span>
        <ol className="mlot-issue-preview-list">
          {Array.from({ length: Math.min(check.lotCount, PREVIEW_ROWS) }, (_, index) => (
            <li key={index}>
              <span className="mlot-issue-preview-no">{index + 1}</span>
              <span>{formatBaseQty(check.lotQty ?? 0, uomCode)}</span>
              {pkgText !== null && <span className="field-note">{pkgText}</span>}
            </li>
          ))}
        </ol>
        {check.lotCount > PREVIEW_ROWS && (
          <span className="field-note">{td.previewMore(check.lotCount - PREVIEW_ROWS)}</span>
        )}
        <span className="field-note">
          {td.summaryTail(
            lotNoPattern(group.itemCode, check.lotQty, group.supplierCode, plantToday()),
          )}
        </span>
      </>
    ) : (
      <span className="field-note">{td.summaryEmpty}</span>
    );

  const submit = (): void => {
    if (check === null || target === null) return;
    const body = toBatchBody(check, target);
    if (body !== null) issue.write(body);
  };

  const blocked = check?.ok !== true;

  return (
    <Dialog
      className="dialog-icon-add"
      open
      onClose={onClose}
      title={td.title}
      size="lg"
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {td.cancel}
          </Button>
          <Button
            disabled={blocked}
            aria-describedby={blocked ? reasonId : undefined}
            loading={issue.isSaving}
            onClick={submit}
          >
            {td.submit(check?.ok === true ? check.lotCount : null)}
          </Button>
        </>
      }
    >
      <div className="mlot-issue-form">
        {issue.error !== null && <SaveErrorBanner error={issue.error} />}
        {fixed !== null ? (
          <dl className="mlot-issue-facts">
            <dt>{td.supplier}</dt>
            <dd>{fixed.supplierName}</dd>
            <dt>{td.item}</dt>
            <dd>
              {td.itemWithUnit(fixed.itemCode, fixed.itemName, fixed.uomCode)}
              <ItemSpecSuffix of={{ itemCode: fixed.itemCode }} />
            </dd>
          </dl>
        ) : (
          <Select
            aria-label={td.target}
            placeholder={td.targetPlaceholder}
            value={pickedKey}
            options={groups.map((row) => ({
              value: groupKey(row),
              label: td.targetOption(row.supplierName, row.itemCode, row.itemName, row.uomCode),
            }))}
            onChange={(value) => {
              issue.reset();
              setPickedKey(value);
            }}
          />
        )}

        {storage.isError && <AlertBanner variant="warning">{td.defaultsFailed}</AlertBanner>}

        {showDraft && draft !== null && filled !== null && (
          <>
            {filled.source !== 'none' && (
              <div>
                <Chip size="sm" status={SOURCE_STATUS[filled.source]}>
                  {td.source[filled.source]}
                </Chip>
              </div>
            )}

            <section className="mlot-issue-package" aria-label={td.package}>
              <div className="mlot-issue-package-head">
                <span className="mlot-issue-package-title">
                  <Checkbox
                    checked={draft.packageOn}
                    onChange={(event) => edit({ packageOn: event.target.checked })}
                  >
                    <span className="mlot-issue-package-label">
                      <strong>{td.package}</strong>{' '}
                      <span className="field-note">{td.packageOptional}</span>
                    </span>
                  </Checkbox>
                  {filled.source === 'none' && <InfoTip text={td.source.none} />}
                </span>
              </div>
              {draft.packageOn ? (
                <>
                  <div className="mlot-issue-package-fields mlot-issue-package-row">
                    <div className="field-cell">
                      <span className="field-label">
                        <label htmlFor={packageUomId}>{td.packageUom}</label>
                        <span className="required-mark" aria-hidden="true">
                          {' '}
                          *
                        </span>
                      </span>
                      <Select
                        id={packageUomId}
                        aria-required="true"
                        placeholder={td.placeholders.packageUom}
                        value={draft.packageUomId === null ? null : String(draft.packageUomId)}
                        options={packageUoms.map((row) => ({
                          value: String(row.uomId),
                          label: row.uomName.trim() === '' ? row.uomCode : row.uomName,
                        }))}
                        onChange={(value) => edit({ packageUomId: Number(value) })}
                      />
                    </div>
                    <TextField
                      label={td.packageCount}
                      required
                      placeholder={td.placeholders.packageCount}
                      inputMode="numeric"
                      value={draft.packageCount}
                      onChange={(event) => edit({ packageCount: event.target.value })}
                    />
                    <TextField
                      label={td.qtyPerPackage(uomCode)}
                      required
                      placeholder={td.placeholders.qtyPerPackage}
                      inputMode="decimal"
                      value={draft.qtyPerPackage}
                      onChange={(event) => edit({ qtyPerPackage: event.target.value })}
                    />
                  </div>
                  {packageError !== null ? (
                    <p className="field-note mlot-issue-bad" role="alert">
                      {packageError}
                    </p>
                  ) : mismatchText !== null ? (
                    <p className="field-note mlot-issue-bad" role="alert">
                      {mismatchText}
                    </p>
                  ) : pkgText !== null &&
                    check?.product !== null &&
                    check?.product !== undefined ? (
                    <p className="field-note mlot-issue-ok">
                      {td.product(pkgText, formatBaseQty(check.product, uomCode))}
                    </p>
                  ) : null}
                </>
              ) : null}
            </section>

            <TextField
              label={td.lotQty}
              required
              placeholder={td.placeholders.lotQty}
              inputMode="decimal"
              value={lotQtyValue}
              trailingIcon={<span title={td.unitLocked}>{uomCode}</span>}
              error={lotQtyError ?? undefined}
              onChange={(event) =>
                edit({ lotQty: event.target.value, lotQtyEdited: event.target.value !== '' })
              }
            />
            <TextField
              label={td.supplierLotNo}
              placeholder={td.placeholders.supplierLotNo}
              value={draft.supplierLotNo}
              onChange={(event) => edit({ supplierLotNo: event.target.value })}
            />
            <div className="field-cell">
              <InfoLabel htmlFor={lotCountId} label={td.lotCount} info={td.lotCountHelp} required />
              <TextField
                id={lotCountId}
                aria-required="true"
                fullWidth
                placeholder={td.placeholders.lotCount}
                inputMode="numeric"
                value={draft.lotCount}
                error={lotCountError ?? undefined}
                onChange={(event) => edit({ lotCount: event.target.value })}
              />
            </div>
          </>
        )}

        <div id={reasonId} className="mlot-issue-summary" aria-live="polite">
          <strong className="mlot-issue-preview-title">{td.previewTitle}</strong>
          {summary}
        </div>
      </div>
    </Dialog>
  );
};
