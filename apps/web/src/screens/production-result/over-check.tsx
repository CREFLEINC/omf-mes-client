import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { PuButton, PuConfirm, PuDialog } from '../../patterns/pop-uniform';
import { runRequest } from '../../patterns/request';
import { formatQty } from './quantity-draft';

export type ResultCheck = components['schemas']['WorkOrderResultCheck'];

export interface ResultCheckQuery {
  workOrderId: number;
  goodQty: number;
  defectQty?: number;
  productionResultId?: number;
  /** 작업 시작 확인 — 서버가 반제품은 재공 재고로 본다(omf-mes-server#1739). 실적 저장 · 정정 확인은 붙이지 않는다. */
  purpose?: 'START';
}

export const OVER_CHECK_TIMEOUT_MS = 4000;

const t = messages.productionResult.flow.overCheck;
const shortageText = messages.productionResult.flow.wipShortageCheck;

const withinTimeout = <T,>(work: Promise<T>, ms: number): Promise<T | null> =>
  new Promise((resolve) => {
    const timer = globalThis.setTimeout(() => resolve(null), ms);
    work.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      () => {
        globalThis.clearTimeout(timer);
        resolve(null);
      },
    );
  });

export const useResultOverCheck = (): ((
  query: ResultCheckQuery,
) => Promise<ResultCheck | null>) => {
  const { client } = useApiClient();

  return useCallback(
    (query: ResultCheckQuery) =>
      withinTimeout(
        runRequest(() =>
          client.GET('/production/work-orders/{workOrderId}/result-check', {
            params: {
              path: { workOrderId: query.workOrderId },
              query: {
                goodQty: query.goodQty,
                ...(query.defectQty === undefined || query.defectQty === 0
                  ? {}
                  : { defectQty: query.defectQty }),
                ...(query.productionResultId === undefined
                  ? {}
                  : { productionResultId: query.productionResultId }),
                ...(query.purpose === undefined ? {} : { purpose: query.purpose }),
              },
            },
          }),
        ),
        OVER_CHECK_TIMEOUT_MS,
      ),
    [client],
  );
};

export const isOverOrder = (check: ResultCheck | null): check is ResultCheck =>
  check !== null && check.overQty > 0;

export type WipShortage = NonNullable<ResultCheck['wipReconcile']>;

export const wipShortageOf = (check: ResultCheck | null): WipShortage | null => {
  const wip = check?.wipReconcile ?? null;
  return wip !== null && wip.shortageQty > 0 ? wip : null;
};

const withUnit = (qty: number, uomLabel: string): string => `${formatQty(qty)} ${uomLabel}`.trim();

export const OverOrderConfirm = ({
  check,
  uomLabel,
  onSave,
  onCancel,
}: {
  check: ResultCheck;
  uomLabel: string;
  onSave: () => void;
  onCancel: () => void;
}) => (
  <PuConfirm
    title={t.title}
    confirmLabel={t.save}
    cancelLabel={t.cancel}
    onConfirm={onSave}
    onCancel={onCancel}
  >
    {t.lead(
      withUnit(check.orderQty, uomLabel),
      withUnit(check.projectedGoodQty, uomLabel),
      withUnit(check.overQty, uomLabel),
    )}
  </PuConfirm>
);

export const WipShortageNotice = ({
  shortage,
  uomLabel,
  onClose,
}: {
  shortage: WipShortage;
  uomLabel: string;
  onClose: () => void;
}) => (
  <PuDialog
    title={shortageText.title}
    onClose={onClose}
    footer={
      <PuButton variant="primary" onClick={onClose}>
        {shortageText.ok}
      </PuButton>
    }
  >
    <p className="pu-dialog-text">
      {shortageText.lead(
        withUnit(shortage.wipInputQty, uomLabel),
        withUnit(shortage.projectedProducedQty, uomLabel),
        withUnit(shortage.shortageQty, uomLabel),
      )}
    </p>
  </PuDialog>
);

export type MaterialShortageItem = NonNullable<ResultCheck['materialShortage']>['items'][number];

const materialText = messages.productionResult.flow.materialShortageCheck;

// 자재는 재고 단위(KG 등)라 소수가 길 수 있다 — 기본 세 자리로 자르면 작은 부족이 0 으로 보인다.
const materialQty = (qty: number, uomCode: string): string =>
  `${qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 })} ${uomCode}`.trim();

export interface MaterialShortage {
  items: MaterialShortageItem[];
  /** 투입 스캔한 양으로 셌다(#2824) — 안내와 「투입」 열이 달라진다. */
  byInput: boolean;
}

/** 공정 「자재 확보 확인」을 켠 W/O 에서 모자란 자재 — 없거나 확인을 못 했으면 null(막지 않는다). */
export const materialShortageOf = (check: ResultCheck | null): MaterialShortage | null => {
  const items = check?.materialShortage?.items ?? [];
  return items.length > 0
    ? { items, byInput: check?.materialShortage?.basis === 'INPUT_SCAN' }
    : null;
};

export const MaterialShortageNotice = ({
  items,
  byInput = false,
  forStart = false,
  onGoInput,
  onClose,
}: {
  items: readonly MaterialShortageItem[];
  byInput?: boolean;
  forStart?: boolean;
  onGoInput?: () => void;
  onClose: () => void;
}) => (
  <PuDialog
    title={forStart ? materialText.startTitle : materialText.title}
    onClose={onClose}
    wide
    footer={
      <>
        {onGoInput !== undefined && (
          <PuButton variant="primary" onClick={onGoInput}>
            {materialText.goInput}
          </PuButton>
        )}
        <PuButton variant={onGoInput === undefined ? 'primary' : 'default'} onClick={onClose}>
          {materialText.ok}
        </PuButton>
      </>
    }
  >
    <p className="pu-dialog-text">
      {forStart ? materialText.startLead : byInput ? materialText.inputLead : materialText.lead}
    </p>
    <div className="pu-table-wrap">
      <table className="pu-table" aria-label={materialText.title}>
        <thead>
          <tr>
            <th scope="col">{materialText.columns.item}</th>
            <th scope="col" className="fit num">
              {materialText.columns.required}
            </th>
            <th scope="col" className="fit num">
              {byInput ? materialText.columns.input : materialText.columns.held}
            </th>
            <th scope="col" className="fit num">
              {materialText.columns.shortage}
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.itemId}>
              <td>{`${item.itemCode} ${item.itemName}`.trim()}</td>
              <td className="fit num">{materialQty(item.requiredQty, item.uomCode)}</td>
              <td className="fit num">{materialQty(item.heldQty, item.uomCode)}</td>
              <td className="fit num">{materialQty(item.shortageQty, item.uomCode)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </PuDialog>
);
