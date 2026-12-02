import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import {
  editByPackageCount,
  isIntegerUom,
  useUomOptions,
  type BatchDraft,
} from '../../patterns/material-lot-batch';
import {
  checkRevise,
  divideMaterialLot,
  lotNoAfterRevise,
  planDivide,
  reviseDraftOf,
  reviseMaterialLot,
  reviseRejectionOf,
  toReviseBody,
  type ReviseRejection,
} from '../../patterns/material-lot-revise';
import { formatBaseQty, formatPackage } from '../../patterns/package-qty';
import { PopSelect } from '../../patterns/pop-select';
import {
  PuButton,
  PuChip,
  PuDialog,
  PuField,
  PuInput,
  PuKeypad,
  PuNote,
  PuSeg,
  PuUnit,
  applyKeypadKey,
  type PuKey,
} from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import type { LabelLot } from './types';

const t = messages.popMaterialLotLabel.precreate.revise;
const tp = messages.popMaterialLotLabel.precreate;

type Target = 'qty' | 'count' | 'per';
type Mode = 'revise' | 'divide';

export interface ReviseDialogProps {
  lot: LabelLot;
  workerNo: string;
  onClose: () => void;
  /** 저장됨 — 새 번호를 알린다. */
  onSaved: (lotNo: string) => void;
  /** 나눔 — 조각 수를 알린다(서버 #1206). */
  onDivided: (count: number) => void;
  /** 409 로 거절됨(이미 출력 · 상태 잠김) — 화면이 알리고 목록을 다시 받는다. */
  onRejected: (reason: Exclude<ReviseRejection, 'conflict' | 'other'>) => void;
}

/**
 * POP [수정] 창(피처 014 FR-016 · FR-017 · 시안 P0101 ⑤) — 미출력 LOT 의 재고량 · 포장을 찍기 전에 고친다.
 * 칸 · 곱 검사는 [자재 관리 LOT 생성] 창과 같은 규칙(`patterns/material-lot-revise`). 오른쪽 키패드는 누른 숫자 칸에 들어간다.
 * ⭐ 수량이 바뀌면 번호를 새로 받는다 — 「지금 / 저장 뒤」 번호를 함께 보인다(일련은 서버가 매겨 `NNNN`).
 * ⭐ 멱등 키는 창 하나에 하나 — 끊긴 뒤 다시 눌러도 같은 쓰기다. POP 은 사번(`X-Worker-No`)을 싣는다.
 * ⭐ 창 위 탭 [수량 수정 | 나누기](안 C, 사용자 2026-12-02) — 나누기는 포장 단위(조각 하나의 수량)를 넣어 LOT 을 여러 개로
 *    나눈다(`POST …:divide`). 원래 LOT 이 첫 조각이고 번호는 새로 받는다. 기본값이 없어 P/O 남은 양 전체로 온 LOT 이 주 대상이다.
 */
export const ReviseDialog = ({
  lot,
  workerNo,
  onClose,
  onSaved,
  onDivided,
  onRejected,
}: ReviseDialogProps) => {
  const { client } = useApiClient();
  const idBase = useId();
  const uoms = useUomOptions();
  const [draft, setDraft] = useState<BatchDraft>(() => reviseDraftOf(lot, null));
  const [idempotencyKey] = useState(createIdempotencyKey);
  const [target, setTarget] = useState<Target>(lot.package === null ? 'qty' : 'count');
  const [isSaving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('revise');
  const [unitText, setUnitText] = useState('');
  const [divideKey] = useState(createIdempotencyKey);

  const uomCode = lot.uomCode;
  const integerOnly = isIntegerUom(uoms.data, uomCode);
  const check = checkRevise(draft, integerOnly);
  const shownQty =
    draft.packageOn && !draft.lotQtyEdited && check.product !== null
      ? String(check.product)
      : draft.lotQty;
  const packageUom = uoms.data?.find((row) => row.uomId === draft.packageUomId);
  const pkgText =
    check.package === null
      ? null
      : formatPackage({
          uomCode: packageUom?.uomCode ?? lot.package?.uomCode ?? '',
          uomName: packageUom?.uomName ?? lot.package?.uomName ?? null,
          count: check.package.count,
          qtyPerPackage: check.package.qtyPerPackage,
        });
  const calcText =
    pkgText === null || check.product === null
      ? null
      : `${pkgText} = ${formatBaseQty(check.product, uomCode)}`;
  const isMismatch = check.errors.mismatch === true;
  const otherError =
    !check.ok && !isMismatch && (shownQty.trim() !== '' || draft.packageCount !== '');
  const divide = planDivide(lot.lotQty, unitText, integerOnly);
  const divideCount = divide.ok ? divide.plan.pieces : null;
  const divideProblem =
    divide.ok || divide.problem === 'empty'
      ? null
      : divide.problem === 'range'
        ? t.divide.problems.range(formatBaseQty(lot.lotQty, uomCode))
        : t.divide.problems[divide.problem];
  const nextLotNo = lotNoAfterRevise(lot.lotNo, check.lotQty);
  const renumbers = nextLotNo !== null && nextLotNo !== lot.lotNo;

  /* 포장 켜고 끄기 단추는 없다 — 포장 수를 넣었는가로 정한다(사용자 2026-12-01, `editByPackageCount`). */
  const update = (patch: Partial<BatchDraft>): void => {
    setDraft((previous) => editByPackageCount(previous, patch));
    setError(null);
  };
  const activeTarget: Target = target;
  const values: Record<Target, string> = {
    qty: shownQty,
    count: draft.packageCount,
    per: draft.qtyPerPackage,
  };
  const setValue = (next: string): void => {
    if (activeTarget === 'count') update({ packageCount: next, lotQtyEdited: false });
    else if (activeTarget === 'per') update({ qtyPerPackage: next, lotQtyEdited: false });
    else update({ lotQty: next, lotQtyEdited: next !== '' });
  };
  const labels: Record<Target, string> = {
    qty: t.qty,
    count: t.packageCount,
    per: t.qtyPerPackage,
  };

  const chooseMode = (next: Mode): void => {
    setMode(next);
    setError(null);
  };

  const runDivide = async (): Promise<void> => {
    if (!divide.ok || isSaving) return;

    setSaving(true);
    try {
      const divided = await divideMaterialLot(client, lot.lotId, divide.plan.unit, {
        idempotencyKey: divideKey,
        workerNo,
      });

      onDivided(divided.items.length);
    } catch (cause) {
      const apiError = toApiError(cause);
      const rejection = reviseRejectionOf(apiError);

      if (rejection === 'alreadyPrinted' || rejection === 'stateLocked') {
        onRejected(rejection);
      } else {
        setError(
          rejection === 'conflict'
            ? t.divide.conflict
            : (serverReasonOf(apiError) ?? t.divide.failed),
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const save = async (): Promise<void> => {
    const body = toReviseBody(check);

    if (body === null || isSaving) return;

    setSaving(true);
    try {
      const saved = await reviseMaterialLot(client, lot.lotId, body, { idempotencyKey, workerNo });

      onSaved(saved.lotNo);
    } catch (cause) {
      const apiError = toApiError(cause);
      const rejection = reviseRejectionOf(apiError);

      if (rejection === 'alreadyPrinted' || rejection === 'stateLocked') {
        onRejected(rejection);
      } else {
        setError(rejection === 'conflict' ? t.conflict : (serverReasonOf(apiError) ?? t.failed));
      }
    } finally {
      setSaving(false);
    }
  };

  const fieldId = (name: string): string => `${idBase}-${name}`;

  return (
    <PuDialog
      title={t.title}
      wide
      onClose={onClose}
      footer={
        <>
          <span className="mll-dim mll-revise-foot">
            {mode === 'divide' ? t.divide.note : t.printedNote}
          </span>
          <PuButton onClick={onClose}>{t.cancel}</PuButton>
          {mode === 'divide' ? (
            <PuButton
              variant="primary"
              disabled={divideCount === null || isSaving}
              onClick={() => {
                void runDivide();
              }}
            >
              {divideCount === null ? t.divide.saveIdle : t.divide.save(divideCount)}
            </PuButton>
          ) : (
            <PuButton
              variant="primary"
              disabled={!check.ok || isSaving}
              onClick={() => {
                void save();
              }}
            >
              {t.save}
            </PuButton>
          )}
        </>
      }
    >
      <div className="mll-batch-wrap">
        <div className="mll-batch">
          <PuSeg
            label={t.modes.label}
            value={mode}
            options={[
              { value: 'revise', label: t.modes.revise, disabled: isSaving },
              { value: 'divide', label: t.modes.divide, disabled: isSaving },
            ]}
            onChange={chooseMode}
          />
          {error === null ? null : <PuNote tone="bad">{error}</PuNote>}
          <dl className="pu-kv mll-revise-kv">
            <dt>{t.lotNo}</dt>
            <dd className="pu-mono">{lot.lotNo}</dd>
            <dt>{t.pair}</dt>
            <dd>
              {lot.supplierName} {lot.supplierCode} / {lot.itemCode} {lot.itemName}{' '}
              {/* P/O 라인은 POP 에 보이지 않는다(T058 · 사용자 2026-11-24) — 만든 방식 칩만. */}
              {lot.creationModeCode === undefined ? null : (
                <PuChip tone={lot.creationModeCode === 'AUTO' ? 'info' : 'idle'}>
                  {tp.mode[lot.creationModeCode]}
                </PuChip>
              )}
            </dd>
          </dl>

          {mode === 'divide' ? (
            <>
              <PuField label={t.divide.unit} required htmlFor={fieldId('unit')}>
                <div className="pu-row">
                  <PuInput
                    id={fieldId('unit')}
                    target
                    inputMode={integerOnly ? 'numeric' : 'decimal'}
                    numeric
                    value={unitText}
                    onChange={(event) => {
                      setUnitText(event.target.value);
                      setError(null);
                    }}
                  />
                  <PuUnit>{uomCode}</PuUnit>
                </div>
              </PuField>
              <p className="mll-dim mll-divide-hint">{t.divide.unitHint}</p>
              <section className="mll-divide-after" aria-label={t.divide.after}>
                <span className="pu-label">{t.divide.after}</span>
                {divide.ok ? (
                  <div className="mll-divide-plan">
                    <span className="mll-divide-piece">
                      {t.divide.pieces(formatBaseQty(divide.plan.unit, uomCode), divide.plan.full)}
                    </span>
                    {divide.plan.rest > 0 ? (
                      <span className="mll-divide-piece">
                        {t.divide.pieces(formatBaseQty(divide.plan.rest, uomCode), 1)}
                      </span>
                    ) : null}
                    <span className="mll-divide-sum">
                      {t.divide.sum(divide.plan.pieces, formatBaseQty(lot.lotQty, uomCode))}
                    </span>
                  </div>
                ) : divideProblem === null ? (
                  <div className="mll-divide-plan mll-dim">—</div>
                ) : (
                  <p className="mll-batch-calc" data-ok="false" role="alert">
                    {divideProblem}
                  </p>
                )}
              </section>
            </>
          ) : (
            <>
              <PuField label={t.qty} required htmlFor={fieldId('qty')}>
                <div className="pu-row">
                  <PuInput
                    id={fieldId('qty')}
                    target={activeTarget === 'qty'}
                    onFocus={() => {
                      setTarget('qty');
                    }}
                    inputMode="decimal"
                    numeric
                    value={shownQty}
                    onChange={(event) => {
                      update({
                        lotQty: event.target.value,
                        lotQtyEdited: event.target.value !== '',
                      });
                    }}
                  />
                  <PuUnit>{uomCode}</PuUnit>
                </div>
              </PuField>

              {/* 포장은 선택 — [포장 넣기 | 포장 없음] 단추 없이 칸을 늘 보인다. 포장 수를 비우면 포장 없이 저장한다(사용자 2026-12-01). */}
              <section className="mll-batch-package" aria-label={t.package}>
                <span className="pu-label">
                  {t.package} <span className="opt">{t.optional}</span>
                </span>
                <div className="mll-batch-grid">
                  <PuField label={t.packageUom}>
                    <PopSelect
                      aria-label={t.packageUom}
                      value={draft.packageUomId === null ? null : String(draft.packageUomId)}
                      options={(uoms.data ?? [])
                        .filter((row) => row.uomCode !== uomCode)
                        .map((row) => ({
                          value: String(row.uomId),
                          label: row.uomName.trim() === '' ? row.uomCode : row.uomName,
                        }))}
                      onChange={(value) => {
                        update({ packageUomId: Number(value) });
                      }}
                    />
                  </PuField>
                  <PuField label={t.packageCount} htmlFor={fieldId('count')}>
                    <PuInput
                      id={fieldId('count')}
                      target={activeTarget === 'count'}
                      onFocus={() => {
                        setTarget('count');
                      }}
                      inputMode="numeric"
                      numeric
                      value={draft.packageCount}
                      onChange={(event) => {
                        update({ packageCount: event.target.value, lotQtyEdited: false });
                      }}
                    />
                  </PuField>
                  <PuField label={t.qtyPerPackage} htmlFor={fieldId('per')}>
                    <div className="pu-row">
                      <PuInput
                        id={fieldId('per')}
                        target={activeTarget === 'per'}
                        onFocus={() => {
                          setTarget('per');
                        }}
                        inputMode="decimal"
                        numeric
                        need={draft.packageOn && draft.qtyPerPackage === ''}
                        value={draft.qtyPerPackage}
                        onChange={(event) => {
                          update({ qtyPerPackage: event.target.value, lotQtyEdited: false });
                        }}
                      />
                      <PuUnit>{uomCode}</PuUnit>
                    </div>
                  </PuField>
                </div>
              </section>

              {isMismatch && calcText !== null && check.lotQty !== null ? (
                <p className="mll-batch-calc" data-ok="false" role="alert">
                  {t.mismatch(formatBaseQty(check.lotQty, uomCode), calcText)}
                </p>
              ) : calcText !== null && check.ok ? (
                <p className="mll-batch-calc" data-ok="true">
                  {t.calcOk(calcText)}
                </p>
              ) : otherError ? (
                <p className="mll-batch-calc" data-ok="false" role="alert">
                  {t.invalid}
                </p>
              ) : null}

              {renumbers ? (
                <PuNote>
                  <b>{t.renumber}</b>
                  <span className="mll-revise-numbers">
                    <span>{t.now}</span>
                    <span className="pu-mono">{lot.lotNo}</span>
                    <span>{t.after}</span>
                    <span className="pu-mono">{nextLotNo}</span>
                  </span>
                </PuNote>
              ) : null}
            </>
          )}
        </div>
        <div className="mll-batch-keypad">
          {mode === 'divide' ? (
            <PuKeypad
              targetLabel={t.divide.unit}
              decimal={!integerOnly}
              disabled={isSaving}
              onKey={(key: PuKey) => {
                setUnitText((previous) => applyKeypadKey(previous, key, { decimal: !integerOnly }));
                setError(null);
              }}
              onClearAll={() => {
                setUnitText('');
              }}
            />
          ) : (
            <PuKeypad
              targetLabel={labels[activeTarget]}
              decimal={activeTarget !== 'count'}
              disabled={isSaving}
              onKey={(key: PuKey) => {
                setValue(
                  applyKeypadKey(values[activeTarget], key, { decimal: activeTarget !== 'count' }),
                );
              }}
              onClearAll={() => {
                setValue('');
              }}
            />
          )}
        </div>
      </div>
    </PuDialog>
  );
};
