import { AlertBanner, DatePicker, type SelectItems } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { Select } from '../../patterns/select';
import { splitCodeName } from '../../patterns/split-code-name';
import { HeaderActions } from './header-actions';
import { LineTable } from './line-table';
import { ShipStatusChip } from './ship-status-chip';
import type { AvailableQtyLookup, ItemNameLookup, ReferenceSource } from './lookups';
import { countShortageLines } from './shortage-banner';
import type { SplitGroup } from './validation';
import {
  isCancelledSalesOrder,
  type CreatedShipmentRequestView,
  type SalesOrderDetailView,
  type SelectOption,
  type ShipmentRequestLineDraft,
} from './types';
import { readQty } from './validation';

const t = messages.shipmentRequestCreate;

export interface HeaderFieldPatch {
  businessUnitId?: string;
  customerId?: string;
  shipToPartnerId?: string;
  requestedShipDate?: string;
}

/** 배정 합 — 단위가 모두 같을 때만 「4,103 EA」. 단위가 섞이면 합을 내지 않는다(다른 단위를 더하지 않는다). */
const allocatedTotalOf = (
  lines: readonly ShipmentRequestLineDraft[],
  uomCodeOf: (uomId: string) => string,
): string => {
  const uoms = new Set(lines.map((line) => line.uomId));

  if (uoms.size !== 1) return '';

  const total = lines.reduce((sum, line) => {
    const read = readQty(line.allocatedQty);

    return read.kind === 'qty' ? sum + read.value : sum;
  }, 0);
  const code = uomCodeOf(lines[0]?.uomId ?? '');

  return `${total.toLocaleString('ko-KR')}${code === '' ? '' : ` ${code}`}`;
};

export interface AssignmentFormPaneProps {
  /** 고른 ERP S/O — 머리 표(번호 · 진행 · 주문일 · ERP 주문 유형)와 취소 판정. */
  order: SalesOrderDetailView;
  customerLabel: string;
  shipToPartnerLabel: string;
  /** 지시서 사업부(피처 012 FR-002). */
  businessUnitId: string;
  requestedShipDate: string;
  businessUnitOptions: SelectOption[];
  /** 사업부 선택지를 못 불러왔거나 잘렸을 때의 알림. */
  businessUnitNote?: string;
  /** 서버가 준 필드 오류 — 빈 칸은 단추 줄 사유가 말하므로 여기에 오지 않는다. */
  headerErrors: Record<string, string>;
  onChangeHeader: (patch: HeaderFieldPatch) => void;

  lines: ShipmentRequestLineDraft[];
  lineErrors: Record<string, string>;
  itemNames: ItemNameLookup;
  uomLookup: ReferenceSource;
  availableQty: AvailableQtyLookup;
  onPatchLine: (key: string, patch: Partial<Omit<ShipmentRequestLineDraft, 'key'>>) => void;
  onRemoveLine: (key: string) => void;
  /** 출고 창고(피처 012). */
  warehouseOptions: SelectItems;
  onChangeWarehouse: (key: string, warehouseId: string) => void;
  /** 표 제목 줄 「출고 창고 모두」. */
  onChangeAllWarehouses: (warehouseId: string) => void;
  /** 검사 머리 칸 — 모든 줄을 켜고 끈다. */
  onSetAllInspection: (required: boolean) => void;
  /** 그 품목에 OQC 검사 기준이 없는가(`oqc-readiness.ts`) — 검사를 켠 줄에 「기준 없음」, 단추 줄에 「검사 생략 N줄」. */
  isInspectionPlanMissing?: (itemId: string) => boolean;
  onSplit: (key: string) => void;
  /** 나눈 줄 묶음 합계(FR-005) — 표 아래 묶음마다 한 줄. */
  splitGroups: SplitGroup[];
  /** 창고 이름 풀이 — 묶음 합계의 「창고 수량」 조각. */
  warehouseNameOf: (warehouseId: string) => string | undefined;
  /** 사업부를 바꿔 창고를 비운 줄 수와 지금 사업부 이름 — 띠(FR-004 · US1-7). */
  clearedWarehouseCount: number;
  businessUnitName: string;

  /** 나가는 중과 이미 편성한 뒤가 같은 잠금을 쓴다 — 사유는 `submitBlockReason`이 한 번 낸다. */
  isLocked: boolean;
  submitBlockReason: string | null;
  banner: ReactNode;
  created: CreatedShipmentRequestView | null;
  onSubmit: () => void;
}

/**
 * ERP S/O 편성 상세(사용자 결정 2026-12-08 출하작업지시 상세 개선안 A) — 한 칸 안에 머리 표 · 출하 품목 표 · 단추 줄.
 *
 * - 머리 표(`DetailHead`): S/O 번호 · 출하 진행 · 고객 · 납품처 · 주문일 · ERP 주문 유형은 값으로, 사업부 · 출하 요청일만 입력이다.
 *   사업부는 고를 것이 하나뿐이면 값 글자로 둔다. 「고칠 수 없습니다」 · 「자동으로 채웠습니다」 안내문은 걷었다.
 * - 품목 표는 한 줄(`line-table` 의 S/O 편성 열). 표 제목 줄 오른쪽 「출고 창고 모두」로 모든 줄 창고를 한 번에 바꾼다.
 * - 단추 줄은 칸 바닥에 붙어 늘 보인다(`header-actions`).
 * - **ERP 에서 취소된 S/O 는 머리 표와 한 줄 안내만 보이고 편성할 수 없다**(사용자 결정 2026-12-08 · 보이되 잠금).
 * - 남은 수량이 없는 S/O(출하 완료 등)도 같다 — 편성할 줄이 없으니 사업부 · 출하 요청일도 입력칸으로 두지 않는다.
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const AssignmentFormPane = ({
  order,
  customerLabel,
  shipToPartnerLabel,
  businessUnitId,
  requestedShipDate,
  businessUnitOptions,
  businessUnitNote,
  headerErrors,
  onChangeHeader,
  lines,
  lineErrors,
  itemNames,
  uomLookup,
  availableQty,
  onPatchLine,
  onRemoveLine,
  warehouseOptions,
  onChangeWarehouse,
  onChangeAllWarehouses,
  onSetAllInspection,
  isInspectionPlanMissing,
  onSplit,
  splitGroups,
  warehouseNameOf,
  clearedWarehouseCount,
  businessUnitName,
  isLocked,
  submitBlockReason,
  banner,
  created,
  onSubmit,
}: AssignmentFormPaneProps) => {
  const dateId = useId();
  const dateErrorId = `${dateId}-error`;
  const dateError = headerErrors.requestedShipDate;
  const businessUnitError = headerErrors.businessUnitId;
  const cancelled = isCancelledSalesOrder(order);
  /* 편성할 수 없는 S/O(취소 · 남은 수량 없음)는 한 줄 안내만 보이고 머리 입력칸도 닫는다. */
  const blockedNote = cancelled
    ? t.blocked.cancelled
    : lines.length === 0
      ? t.blocked.noRemaining
      : null;
  const closed = blockedNote !== null;
  const onlyBusinessUnit =
    businessUnitOptions.length === 1 && businessUnitOptions[0]?.value === businessUnitId
      ? businessUnitOptions[0]
      : undefined;

  const uomCodeOf = (uomId: string): string => {
    const label = uomLookup.entries.find((entry) => entry.value === uomId)?.label ?? '';

    return splitCodeName(label, '').code;
  };

  const businessUnitValue: ReactNode =
    onlyBusinessUnit !== undefined && businessUnitNote === undefined ? (
      onlyBusinessUnit.label
    ) : (
      <Select
        size="sm"
        options={businessUnitOptions}
        value={businessUnitId === '' ? null : businessUnitId}
        placeholder={t.fields.businessUnitPlaceholder}
        invalid={businessUnitError !== undefined}
        disabled={isLocked || closed}
        aria-label={t.fields.businessUnit}
        aria-required="true"
        onChange={(value) => {
          onChangeHeader({ businessUnitId: value });
        }}
      />
    );

  const cells: DetailHeadCell[] = [
    { key: 'salesOrderNo', label: t.detailHead.salesOrderNo, value: order.salesOrderNo },
    {
      key: 'shipStatus',
      label: t.detailHead.shipStatus,
      value: <ShipStatusChip shipStatusCode={order.shipStatusCode} statusCode={order.statusCode} />,
    },
    { key: 'customer', label: t.fields.customer, value: customerLabel },
    { key: 'shipToPartner', label: t.fields.shipToPartner, value: shipToPartnerLabel },
    { key: 'orderDate', label: t.detailHead.orderDate, value: order.orderDate },
    {
      key: 'erpOrderType',
      label: t.detailHead.erpOrderType,
      value: order.erpOrderTypeCode ?? t.values.empty,
    },
    {
      key: 'businessUnit',
      label: (
        <span>
          {t.fields.businessUnit}
          {!closed && (
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          )}
        </span>
      ),
      value: businessUnitValue,
      valueClassName: 'sr-head-control',
    },
    {
      key: 'requestedShipDate',
      label: (
        <label htmlFor={dateId}>
          {t.dialog.requestedShipDate}
          {!closed && (
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          )}
        </label>
      ),
      value: closed ? (
        t.values.empty
      ) : (
        <>
          <DatePicker
            id={dateId}
            mode="single"
            placeholder={messages.common.selectDate}
            value={requestedShipDate === '' ? null : requestedShipDate}
            disabled={isLocked}
            invalid={dateError !== undefined}
            aria-required
            aria-describedby={dateError === undefined ? undefined : dateErrorId}
            onChange={(value) => {
              onChangeHeader({ requestedShipDate: value });
            }}
          />
          {dateError !== undefined && (
            <span id={dateErrorId} className="field-error">
              {dateError}
            </span>
          )}
        </>
      ),
      valueClassName: 'sr-head-control',
    },
  ];

  const shortageCount = countShortageLines(lines, availableQty);
  const skippedCount = lines.filter(
    (line) => line.shippingInspectionRequired && isInspectionPlanMissing?.(line.itemId) === true,
  ).length;

  return (
    <section className="pane sr-create-sheet" aria-label={t.panes.header}>
      <DetailHead label={t.detailHead.label} cells={cells} className="sr-create-head" />

      {blockedNote !== null ? (
        <p className="sr-create-blocked" role="status">
          {blockedNote}
        </p>
      ) : (
        <>
          {clearedWarehouseCount > 0 && (
            <div className="banner-slot">
              <AlertBanner
                variant="warning"
                title={t.warehouseCleared.title(clearedWarehouseCount)}
              >
                {t.warehouseCleared.description(businessUnitName)}
              </AlertBanner>
            </div>
          )}

          <div className="sr-create-lines-head">
            <h3 className="pane-title">{t.lineTable.title}</h3>
            <span className="sr-create-line-count">{t.lineTable.lineCount(lines.length)}</span>
            <label className="sr-create-warehouse-all">
              <span>{t.lineTable.warehouseAll}</span>
              <Select
                size="sm"
                options={warehouseOptions}
                value={null}
                placeholder={t.lineTable.warehouseAllPlaceholder}
                disabled={isLocked || businessUnitId === ''}
                aria-label={t.lineTable.warehouseAll}
                onChange={(value) => {
                  if (value !== '') onChangeAllWarehouses(value);
                }}
              />
            </label>
          </div>

          <section aria-label={t.panes.lines}>
            <LineTable
              mode="fromOrder"
              rows={lines}
              errors={lineErrors}
              itemNames={itemNames}
              onSelectItem={() => undefined}
              uomLookup={uomLookup}
              uomOptions={[]}
              availableQty={availableQty}
              isLocked={isLocked}
              onPatch={onPatchLine}
              onRemove={onRemoveLine}
              warehouseOptions={warehouseOptions}
              hasBusinessUnit={businessUnitId !== ''}
              onChangeWarehouse={onChangeWarehouse}
              onSplit={onSplit}
              salesOrderNo={order.salesOrderNo}
              onSetAllInspection={onSetAllInspection}
              isInspectionPlanMissing={isInspectionPlanMissing}
            />
          </section>

          {splitGroups.length > 0 && (
            <ul className="sr-split-totals" aria-label={t.actions.splitLine}>
              {splitGroups.map((group) => {
                const source =
                  group.salesOrderLineNo === null
                    ? t.values.empty
                    : t.lineTable.salesOrderLineRef(order.salesOrderNo, group.salesOrderLineNo);
                const parts = group.lines
                  .map((line) =>
                    t.lineTable.splitPart(
                      warehouseNameOf(line.warehouseId) ?? t.values.empty,
                      Number(line.allocatedQty) || 0,
                    ),
                  )
                  .join(', ');

                return (
                  <li key={group.originKey} className={group.isOver ? 'field-error' : 'field-note'}>
                    {group.isOver
                      ? t.errors.splitOverRemaining(group.total, group.remaining, parts)
                      : t.lineTable.splitTotal(source, group.remaining, group.total, parts)}
                  </li>
                );
              })}
            </ul>
          )}

          <HeaderActions
            summary={t.actionBar.summary(lines.length, allocatedTotalOf(lines, uomCodeOf))}
            shortage={shortageCount > 0 ? t.actionBar.shortage(shortageCount) : null}
            inspectionSkipped={
              skippedCount > 0 ? t.actionBar.inspectionSkipped(skippedCount) : null
            }
            submitBlockReason={submitBlockReason}
            banner={banner}
            created={created}
            onSubmit={onSubmit}
          />
        </>
      )}
    </section>
  );
};
