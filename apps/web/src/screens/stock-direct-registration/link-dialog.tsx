import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import type { ErrorItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState } from 'react';

import { InfoCodeName, InfoFacts } from '../../patterns/info-facts';
import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { Select } from '../../patterns/select';
import { LINK_FIELD, useDetailFetcher, useLinkCandidates, useLinkRegistration } from './queries';
import type { LinkKind, Registration } from './types';

const t = messages.stockDirectRegistration;

export interface LinkDialogProps {
  row: Registration;
  kind: LinkKind;
  onClose: () => void;
  /** 이었다 — 부른 쪽이 창을 닫고 알린다. */
  onDone: () => void;
}

/**
 * [발주 연결] · [작업지시 연결](omf-all-around#383) — 반영된 등록을 그 공장 · 품목의 ERP P/O 라인 또는 ERP W/O 에 한 번 잇는다.
 * 고를 칸 하나(필수)와 등록 요약, 무엇이 일어나는지 한 줄. 서버 칸 오류는 칸 아래 쉬운 말로 되말한다.
 */
export const LinkDialog = ({ row, kind, onClose, onDone }: LinkDialogProps) => {
  const selectId = useId();
  const errorId = `${selectId}-error`;
  const [value, setValue] = useState('');
  const isPurchase = kind === 'purchaseOrder';
  const field = LINK_FIELD[kind];
  const candidates = useLinkCandidates(kind, row);
  const restate = (item: ErrorItem): string | undefined => {
    if (item.code === 'QTY_EXCEEDS_ORDERED') return t.link.qtyExceeds;
    if (item.code === 'INVALID') {
      return isPurchase ? t.link.purchaseOrderInvalid : t.link.productionOrderInvalid;
    }
    return undefined;
  };
  const write = useLinkRegistration(kind, row.stockDirectRegistrationId, restate, onDone);
  const fetchDetail = useDetailFetcher();
  /* 잠금 토큰(ETag)을 받는 동안에도 단추를 잠근다 — 다시 상신 · 결재 창과 같은 규칙(두 번 누름 · 받는 중 닫기). */
  const [preparing, setPreparing] = useState(false);
  const preparingRef = useRef(false);
  const [detailError, setDetailError] = useState(false);
  const isBusy = write.isSaving || preparing;
  const fieldError = write.fieldErrors[field];
  const options = (candidates.data ?? []).map((candidate) => ({
    value: String(candidate.id),
    label: candidate.label,
  }));
  const noCandidate = candidates.data !== undefined && options.length === 0;

  const submit = async (): Promise<void> => {
    if (value === '' || write.isSaving || preparingRef.current) return;
    const id = Number(value);
    setDetailError(false);
    preparingRef.current = true;
    setPreparing(true);
    try {
      /* 상세의 잠금 토큰(ETag)을 새로 받는다 — 연결의 If-Match 가 그 값이다(다시 상신과 같다). */
      await fetchDetail(row.stockDirectRegistrationId);
    } catch {
      setDetailError(true);
      return;
    } finally {
      preparingRef.current = false;
      setPreparing(false);
    }
    write.write(isPurchase ? { purchaseOrderLineId: id } : { productionOrderId: id });
  };

  return (
    <Dialog
      /* 다른 입력 창과 같은 틀(#360 · #378) — 제목 앞 아이콘, 바깥 클릭 · X 로 닫지 않고 바닥 단추로만 닫는다. */
      className="dialog-icon-link"
      open
      size="md"
      title={isPurchase ? t.link.purchaseOrderTitle : t.link.productionOrderTitle}
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={() => {
        if (!isBusy) onClose();
      }}
      footer={
        <>
          <Button variant="outlined" disabled={isBusy} onClick={onClose}>
            {t.actions.cancel}
          </Button>
          <Button
            loading={isBusy}
            disabled={isBusy || value === ''}
            onClick={() => {
              void submit();
            }}
          >
            {t.actions.link}
          </Button>
        </>
      }
    >
      {detailError && <AlertBanner variant="error">{t.detailLoadError}</AlertBanner>}
      <SaveErrorBanner error={write.error} />
      {candidates.isError && (
        <AlertBanner variant="error">{t.link.candidatesLoadError}</AlertBanner>
      )}
      <InfoFacts
        rows={[
          [
            { label: t.columns.registrationNo, value: row.registrationNo, isKey: true },
            {
              label: t.fields.item,
              value: <InfoCodeName code={row.itemCode} name={row.itemName} />,
              title: `${row.itemCode} ${row.itemName}`,
            },
            { label: t.columns.quantity, value: `${formatQty(row.quantity)} ${row.uomCode}` },
          ],
        ]}
      />
      <p
        className="iqc-inspection-action-note stock-direct-registration-link-note"
        data-tone="info"
      >
        <Icon name="info" size={14} aria-hidden />
        {isPurchase ? t.link.purchaseOrderNote : t.link.productionOrderNote}
      </p>
      <div className="field-cell">
        <span className="field-label">
          <label htmlFor={selectId}>
            {isPurchase ? t.link.purchaseOrderField : t.link.productionOrderField}
          </label>
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </span>
        <Select
          id={selectId}
          searchable
          value={value === '' ? null : value}
          options={options}
          placeholder={
            noCandidate
              ? isPurchase
                ? t.link.noPurchaseOrder
                : t.link.noProductionOrder
              : isPurchase
                ? t.link.purchaseOrderPlaceholder
                : t.link.productionOrderPlaceholder
          }
          invalid={fieldError !== undefined}
          disabled={isBusy || candidates.isPending || noCandidate}
          aria-required
          aria-describedby={fieldError === undefined ? undefined : errorId}
          onChange={(next) => {
            setValue(next);
            write.clearFieldError(field);
          }}
        />
        {fieldError !== undefined && (
          <span id={errorId} className="field-error">
            {fieldError}
          </span>
        )}
      </div>
    </Dialog>
  );
};
