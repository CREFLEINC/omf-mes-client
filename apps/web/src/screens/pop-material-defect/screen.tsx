import { createIdempotencyKey, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { issuedLotUnitOf, LotUnit } from '../../patterns/lot-unit';
import { SaveErrorBanner } from '../../patterns/master';
import { masterName } from '../../patterns/master-name';
import { usePopIdentity } from '../../patterns/pop-identity';
import { useUomOptions } from '../../patterns/material-lot-batch';
import { PopSelect as Select } from '../../patterns/pop-select';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuField,
  PuInput,
  PuKeypad,
  PuKv,
  PuNote,
  PuScanField,
  PuScreen,
  PuSection,
  PuTextKeyboard,
  PuUnit,
  applyKeypadKey,
  puToast,
} from '../../patterns/pop-uniform';
import { runRequest, toApiError } from '../../patterns/request';
import { splitCodeName } from '../../patterns/split-code-name';
import { useWorkerSession } from '../../patterns/worker-session';
import {
  EMPTY_DEFECT_CODE,
  majorsOf,
  minorsOf,
  optionOf,
  resolveDefectCodeId,
  type DefectCodeDraft,
} from '../material-defect/defect-code';
import { useDefectCodes, useRecordMaterialDefect } from '../material-defect/queries';
import { useLotStatusLabels } from '../material-input-scan/lot-status-labels';

import './uniform.css';

const t = messages.materialDefect;
const tu = messages.popUniform;

const HOLD_TARGET_LOT_STATUS = 'INSPECTION_PENDING';
const HOLD_REASON_GROUP = 'LOT_HOLD_REASON';
const QTY_MAX_LENGTH = 12;

interface FoundLot {
  lotId: number;
  lotNo: string;
  lotTypeCode: string;
  itemLabel: string | null;
  uomId: number;
  statusCode: string;
  versionNo: number | null;
}

const holdFailureOf = (error: ApiError): string => {
  if (error.kind === 'conflict' && error.code === 'VERSION_CONFLICT')
    return t.holdFailure.versionConflict;
  if (error.kind === 'conflict' && error.code === 'DUPLICATE_HOLD')
    return t.holdFailure.alreadyHeld;
  if (error.kind === 'stateLocked') return t.holdFailure.stateLocked;
  if (error.kind === 'network') return t.holdFailure.network;
  return t.holdFailure.other;
};

const versionOf = (etag: string | undefined): number | null => {
  const digits = etag?.match(/\d+/u)?.[0];
  return digits === undefined ? null : Number(digits);
};

export const PopMaterialDefectScreen = () => {
  const titleId = useId();
  const majorFieldId = useId();
  const minorFieldId = useId();
  const reasonFieldId = useId();
  const qtyFieldId = useId();
  const descFieldId = useId();
  const releaseFieldId = useId();
  const { client, etags } = useApiClient();
  const identity = usePopIdentity();
  const workerSession = useWorkerSession();
  const workerNo = identity.workerNo?.trim() || workerSession?.worker.workerNo?.trim() || null;

  const [lotNoDraft, setLotNoDraft] = useState('');
  const [lotNo, setLotNo] = useState<string | null>(null);
  const [code, setCode] = useState<DefectCodeDraft>(EMPTY_DEFECT_CODE);
  const [qty, setQty] = useState('');
  const [description, setDescription] = useState('');
  const [hold, setHold] = useState(false);
  const [holdReason, setHoldReason] = useState('');
  const [releaseCondition, setReleaseCondition] = useState<string>(t.hold.releaseConditionDefault);
  const [outcome, setOutcome] = useState<'recorded' | 'held' | 'holdFailed' | null>(null);
  const [holdFailure, setHoldFailure] = useState<string | null>(null);
  const [isRetryingHold, setIsRetryingHold] = useState(false);
  const [textTarget, setTextTarget] = useState<'description' | 'release' | null>(null);
  const statuses = useLotStatusLabels();

  const found = useQuery({
    queryKey: ['material-defect', 'pop-lot', lotNo],
    enabled: lotNo !== null,
    queryFn: async ({ signal }): Promise<FoundLot | null> => {
      const list = await runRequest(() =>
        client.GET('/trace/lots', { params: { query: { lotNo: lotNo ?? '', size: 5 } }, signal }),
      );
      const hit = list.items.find((item) => item.lotNo === lotNo);
      if (hit === undefined) return null;
      await runRequest(() =>
        client.GET('/trace/lots/{lotId}', { params: { path: { lotId: hit.lotId } }, signal }),
      );
      const item = await runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId: hit.itemId } }, signal }),
      )
        .then((response) => response.item)
        .catch(() => null);
      return {
        lotId: hit.lotId,
        lotNo: hit.lotNo,
        lotTypeCode: hit.lotTypeCode,
        itemLabel: item === null ? null : `${item.itemCode} · ${masterName(item, item.itemName)}`,
        uomId: hit.uomId,
        statusCode: hit.statusCode,
        versionNo: versionOf(etags.ifMatch(`/trace/lots/${String(hit.lotId)}`)),
      };
    },
  });
  const lot = found.data ?? null;

  const codes = useDefectCodes();
  const reasons = useQuery({
    queryKey: ['material-defect', 'hold-reasons'],
    queryFn: (context) =>
      fetchCodeValueList(context, client, { codeGroupCode: HOLD_REASON_GROUP }).then(
        (response) => response.items,
      ),
  });

  const holdLot = async (target: FoundLot, worker: string): Promise<void> => {
    if (target.versionNo === null) {
      setHoldFailure(t.hold.noVersion);
      setOutcome('holdFailed');
      return;
    }
    const versionNo = target.versionNo;
    try {
      await runRequest(() =>
        client.POST('/quality/lot-holds', {
          params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
          headers: { 'X-Worker-No': worker },
          body: {
            lots: [{ lotId: target.lotId, versionNo }],
            reasonCode: holdReason,
            targetLotStatusCode: HOLD_TARGET_LOT_STATUS,
            releaseCondition: releaseCondition.trim(),
            ...(holdRemarks.current === '' ? {} : { remarks: holdRemarks.current }),
          },
        }),
      );
      setHoldFailure(null);
      setOutcome('held');
      puToast(`${t.recorded} ${t.held}`);
    } catch (error) {
      setHoldFailure(holdFailureOf(toApiError(error)));
      setOutcome('holdFailed');
    }
  };

  const retryHold = async (): Promise<void> => {
    if (workerNo === null) return;
    setIsRetryingHold(true);
    try {
      const fresh = (await found.refetch()).data ?? null;
      if (fresh === null) {
        setHoldFailure(t.holdFailure.other);
        return;
      }
      await holdLot(fresh, workerNo);
    } finally {
      setIsRetryingHold(false);
    }
  };

  const holdRemarks = useRef('');

  const record = useRecordMaterialDefect(() => {
    setCode(EMPTY_DEFECT_CODE);
    setQty('');
    setDescription('');
    if (lot === null || workerNo === null) return;
    if (hold) void holdLot(lot, workerNo);
    else {
      setOutcome('recorded');
      puToast(t.recorded);
    }
  }, workerNo ?? undefined);

  const all = codes.data ?? [];
  const majors = majorsOf(all);
  const minors = minorsOf(all, code.majorId);
  const defectCodeId = resolveDefectCodeId(all, code);
  const quantity = Number(qty.trim());
  const blocked =
    lot === null ||
    defectCodeId === null ||
    !(qty.trim() !== '' && quantity > 0) ||
    (hold && holdReason === '') ||
    (hold && releaseCondition.trim() === '');
  const holdOnly = outcome === 'holdFailed';
  const holdBlocked = holdReason === '' || releaseCondition.trim() === '';
  const disabled = workerNo === null || record.isSaving || isRetryingHold;

  const find = (raw: string): void => {
    const next = raw.trim();
    setLotNoDraft(next);
    setOutcome(null);
    setHoldFailure(null);
    setCode(EMPTY_DEFECT_CODE);
    setQty('');
    setDescription('');
    setHold(false);
    setHoldReason('');
    setReleaseCondition(t.hold.releaseConditionDefault);
    setLotNo(next === '' ? null : next);
  };

  const resetAll = (): void => {
    find('');
  };

  const submit = (): void => {
    if (blocked || lot === null || defectCodeId === null || workerNo === null) return;
    setOutcome(null);
    holdRemarks.current = description.trim();
    record.write({
      lotId: lot.lotId,
      defectCodeId,
      defectQty: quantity,
      uomId: lot.uomId,
      detectedAt: new Date().toISOString(),
      ...(description.trim() === '' ? {} : { defectDescription: description.trim() }),
    });
  };

  const uoms = useUomOptions().data;
  const uomCode = lot === null ? '' : (uoms?.find((uom) => uom.uomId === lot.uomId)?.uomCode ?? '');
  const lotMissing = lotNo !== null && found.data === null;
  const off = disabled || lot === null;
  const activeText = textTarget === 'release' && !hold ? null : textTarget;
  const textField =
    activeText === 'description'
      ? { label: t.description, value: description, set: setDescription, disabled: off }
      : activeText === 'release'
        ? {
            label: t.hold.releaseCondition,
            value: releaseCondition,
            set: setReleaseCondition,
            disabled,
          }
        : null;
  useEffect(() => {
    if (lotMissing) setLotNoDraft('');
  }, [lotMissing]);
  const codesEmpty = codes.data !== undefined && majors.length === 0;
  const hasInput =
    lotNoDraft !== '' ||
    lotNo !== null ||
    code.majorId !== '' ||
    qty !== '' ||
    description !== '' ||
    hold;

  return (
    <PuScreen
      className="md-screen"
      labelledBy={titleId}
      actionBar={
        <PuActionBar label={t.title}>
          <PuButton icon="reset" disabled={!hasInput || record.isSaving} onClick={resetAll}>
            {t.reset}
          </PuButton>
          {holdOnly ? (
            <PuButton
              variant="primary"
              disabled={holdBlocked || disabled}
              onClick={() => void retryHold()}
            >
              {t.retryHold}
            </PuButton>
          ) : (
            <PuButton variant="primary" disabled={blocked || disabled} onClick={submit}>
              {record.isSaving ? t.saving : t.submit}
            </PuButton>
          )}
        </PuActionBar>
      }
    >
      <h1 id={titleId} className="visually-hidden">
        {t.title}
      </h1>
      <div className="md-stack">
        <PuSection className="md-top" grow={false}>
          {workerNo === null && <PuNote tone="warn">{messages.popChrome.workerMissing}</PuNote>}
          <PuScanField
            label={t.lot.label}
            ariaLabel={t.lot.label}
            required
            value={lotNoDraft}
            onChange={setLotNoDraft}
            onSubmit={find}
            done={lot !== null}
            autoFocus
            error={lotMissing ? t.lot.notFound : found.isError ? t.lot.loadFailed : undefined}
            manual={{ label: t.lot.label }}
          />
        </PuSection>

        <PuCols variant="lk">
          <PuSection
            title={t.lot.section}
            meta={lot === null ? undefined : <PuChip>{statuses.describe(lot.statusCode)}</PuChip>}
          >
            {lot === null ? (
              <PuEmpty icon="box" title={t.lot.empty} />
            ) : (
              <PuKv
                items={[
                  {
                    label: t.lot.label,
                    value: (
                      <>
                        {lot.lotNo}
                        <LotUnit unit={issuedLotUnitOf(lot)} />
                      </>
                    ),
                  },
                  {
                    label: t.lot.itemCode,
                    value: splitCodeName(lot.itemLabel ?? '-', '-').code,
                  },
                  {
                    label: t.lot.itemName,
                    value: splitCodeName(lot.itemLabel ?? '-', '-').name,
                  },
                ]}
              />
            )}
          </PuSection>

          <PuSection title={t.code.section} disabled={lot === null} bodyClassName="md-form">
            {codes.isError && <PuNote tone="bad">{t.code.loadFailed}</PuNote>}
            {codesEmpty && <PuNote tone="bad">{t.code.none}</PuNote>}
            <div className="md-pair">
              <PuField label={t.code.major} required htmlFor={majorFieldId}>
                <Select
                  id={majorFieldId}
                  aria-label={t.code.major}
                  placeholder={t.code.placeholder}
                  options={majors.map(optionOf)}
                  value={code.majorId === '' ? null : code.majorId}
                  disabled={off || majors.length === 0}
                  invalid={!off && majors.length > 0 && code.majorId === ''}
                  onChange={(value) => setCode({ majorId: value, minorId: '' })}
                />
              </PuField>
              <PuField label={t.code.minor} required htmlFor={minorFieldId}>
                <Select
                  id={minorFieldId}
                  aria-label={t.code.minor}
                  placeholder={t.code.placeholder}
                  options={minors.map(optionOf)}
                  value={code.minorId === '' ? null : code.minorId}
                  disabled={off || minors.length === 0}
                  invalid={!off && minors.length > 0 && code.minorId === ''}
                  onChange={(value) => setCode({ ...code, minorId: value })}
                />
              </PuField>
            </div>
            <div className="md-pair md-qrow">
              <PuField label={t.qty.label} required htmlFor={qtyFieldId}>
                <div className="pu-row">
                  <PuInput
                    id={qtyFieldId}
                    aria-label={t.qty.label}
                    numeric
                    target={!off && textField === null}
                    onFocus={() => setTextTarget(null)}
                    need={!off && (qty === '' || record.fieldErrors.defectQty !== undefined)}
                    inputMode="decimal"
                    placeholder="0"
                    autoComplete="off"
                    value={qty}
                    disabled={off}
                    onChange={(event) => setQty(event.target.value)}
                  />
                  {uomCode !== '' && <PuUnit>{uomCode}</PuUnit>}
                </div>
              </PuField>
              <PuField label={t.description} optional={t.code.optional} htmlFor={descFieldId}>
                <div className="pu-row">
                  <PuInput
                    id={descFieldId}
                    aria-label={t.description}
                    autoComplete="off"
                    target={activeText === 'description'}
                    onFocus={() => setTextTarget('description')}
                    value={description}
                    disabled={off}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </div>
              </PuField>
            </div>
            {record.fieldErrors.defectQty !== undefined && (
              <PuNote tone="bad">{record.fieldErrors.defectQty}</PuNote>
            )}

            <label className="pu-check md-hold">
              <input
                type="checkbox"
                checked={hold}
                disabled={lot === null || off || lot.versionNo === null}
                onChange={(event) => setHold(event.target.checked)}
              />
              {t.hold.label}
            </label>
            {lot !== null && lot.versionNo === null && (
              <PuNote tone="warn">{t.hold.noVersion}</PuNote>
            )}
            {hold && (
              <div className="md-pair">
                <PuField label={t.hold.reason} required htmlFor={reasonFieldId}>
                  <Select
                    id={reasonFieldId}
                    aria-label={t.hold.reason}
                    placeholder={t.hold.reasonPlaceholder}
                    options={(reasons.data ?? []).map((reason) => ({
                      value: reason.code,
                      label: masterName(reason, reason.codeName),
                    }))}
                    value={holdReason === '' ? null : holdReason}
                    disabled={disabled}
                    invalid={!disabled && holdReason === ''}
                    onChange={setHoldReason}
                  />
                </PuField>
                <PuField label={t.hold.releaseCondition} required htmlFor={releaseFieldId}>
                  <div className="pu-row">
                    <PuInput
                      id={releaseFieldId}
                      aria-label={t.hold.releaseCondition}
                      autoComplete="off"
                      target={activeText === 'release'}
                      onFocus={() => setTextTarget('release')}
                      value={releaseCondition}
                      disabled={disabled}
                      need={!disabled && releaseCondition.trim() === ''}
                      onChange={(event) => setReleaseCondition(event.target.value)}
                    />
                  </div>
                </PuField>
              </div>
            )}

            <SaveErrorBanner error={record.error} />
            {outcome === 'holdFailed' && (
              <PuNote tone="warn">
                {holdFailure === null ? t.holdFailed : `${t.holdFailed} ${holdFailure}`}
              </PuNote>
            )}
          </PuSection>

          <PuSection
            title={textField === null ? t.qty.padTitle : tu.textKeyboard.region}
            meta={textField === null ? t.qty.padUnit(uomCode === '' ? '—' : uomCode) : undefined}
            disabled={lot === null}
            className={textField === null ? undefined : 'md-pad-text'}
          >
            {textField !== null ? (
              <div className="pu-stack" role="group" aria-label={textField.label}>
                <div className="pu-keypad-head">
                  <span className="pu-keypad-target">
                    <b>{textField.label}</b>
                  </span>
                </div>
                <PuTextKeyboard
                  key={activeText ?? ''}
                  initialMode={activeText === 'description' ? 'ko' : 'en'}
                  value={textField.value}
                  disabled={textField.disabled}
                  onChange={textField.set}
                />
              </div>
            ) : (
              <PuKeypad
                targetLabel={t.qty.label}
                decimal
                disabled={off}
                onKey={(key) => {
                  setQty((prev) => {
                    const next = applyKeypadKey(prev, key, { decimal: true }).replace(
                      /^0+(?=\d)/u,
                      '',
                    );
                    return next.length > QTY_MAX_LENGTH ? prev : next;
                  });
                }}
                onClearAll={() => {
                  setQty('');
                }}
              />
            )}
          </PuSection>
        </PuCols>
      </div>
    </PuScreen>
  );
};
