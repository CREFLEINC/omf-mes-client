import { Button, DatePicker, SearchInput, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { FieldLabel } from './field-label';
import type { LookupResult } from './lookups';
import { SelectField } from './select-field';
import type { SelectOption, WorkOrderView } from './types';

const t = messages.materialIssueRequest;

export interface TargetPaneProps {
  warehouseOptions: SelectOption[];
  warehouseNote?: string;
  warehouseId: string;
  onChangeWarehouse: (value: string) => void;
  locationOptions: SelectOption[];
  locationNote?: string;
  destinationLocationId: string;
  onChangeDestination: (value: string) => void;
  requiredDate: string;
  requiredTime: string;
  onChangeRequiredDate: (value: string) => void;
  onChangeRequiredTime: (value: string) => void;
  /** 화면이 잡은 것과 서버가 준 것을 합친 머리 오류 */
  headerErrors: Record<string, string>;
  isLocked: boolean;
  /**
   * 생산 창고 공장(피처 003)의 출발 생산 창고 칸. 주면 「창고」 칸을 숨기고(검토 13) 도착 위치를
   * 「입고지(생산 현장)」 선택 칸으로 부른다(비우면 서버가 라인 생산 현장으로 채운다).
   */
  sourceWarehouse?: {
    options: SelectOption[];
    value: string;
    /** 고를 수 없는 사유(연결된 생산 창고 없음) — 칸 아래에 늘 보인다 */
    note?: string;
    /** 고른 값이 무엇을 뜻하는지 — 라벨 옆 ⓘ */
    info?: string;
    onChange: (value: string) => void;
  };
}

/**
 * 상세의 요청 위치 · 일시 — 창고 · 도착 위치 · 필요 일자 · 시각. W/O 는 왼쪽 목록에서 고른다(입고 관리 짜임 · 사용자 지시 2026-12-06).
 *
 * ⭐ **창고칸이 스펙 §3 에 없는 칸이다.** `GET /mdm/locations` 가 `warehouseId` 를 필수로
 * 요구하므로 선택한 창고의 위치만 조회한다.
 *
 * **주소가 이 화면의 상태를 소유하지 않는다.** 목록 화면이 아니라 폼이고, 되돌릴 수 없는 쓰기가
 * 걸린 초안을 주소로 되살리면 「무엇을 발행하려던 것인가」가 흐려진다.
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const TargetPane = ({
  warehouseOptions,
  warehouseNote,
  warehouseId,
  onChangeWarehouse,
  locationOptions,
  locationNote,
  destinationLocationId,
  onChangeDestination,
  requiredDate,
  requiredTime,
  onChangeRequiredDate,
  onChangeRequiredTime,
  headerErrors,
  isLocked,
  sourceWarehouse,
}: TargetPaneProps) => {
  const dateId = useId();
  const requiredAtErrorId = useId();
  const requiredAtError = headerErrors.requiredAt;

  return (
    /*
     * 한 줄 조건 막대 — 칸 위에 이름이 붙는 칸을 한 줄에(W/O 진행현황 · 작업계획 · 입고 관리 조회 줄과 같은 모양, 사용자 지시
     * 2026-12-04 「참고해서 compact 하게」). 구획 제목은 두지 않는다 — 칸 이름이 무엇을 고르는지 말한다. 고른 W/O 의 지시수량 ·
     * 유형은 요청 품목 머리에 보인다(`WorkOrderFacts`).
     */
    <section className="material-issue-request-target" aria-label={t.panes.target}>
      <div className="material-issue-request-target-row">
        <div className="filter-bar material-issue-request-target-group">
          {sourceWarehouse !== undefined && (
            <SelectField
              className="filter-field-place"
              label={t.sourceWarehouse.label}
              options={sourceWarehouse.options}
              value={sourceWarehouse.value}
              note={sourceWarehouse.note}
              info={sourceWarehouse.info}
              disabled={isLocked}
              onChange={sourceWarehouse.onChange}
            />
          )}

          {sourceWarehouse === undefined && (
            <SelectField
              className="filter-field-place"
              label={t.formFields.warehouse}
              options={warehouseOptions}
              value={warehouseId}
              placeholder={t.placeholders.select}
              note={warehouseNote}
              disabled={isLocked}
              onChange={onChangeWarehouse}
            />
          )}

          {sourceWarehouse === undefined && (
            <SelectField
              required
              className="filter-field-place"
              label={t.formFields.destinationLocation}
              options={locationOptions}
              value={destinationLocationId}
              placeholder={t.placeholders.select}
              note={locationNote}
              error={headerErrors.destinationLocationId}
              disabled={isLocked}
              onChange={onChangeDestination}
            />
          )}

          {/*
           * 「필요 일시」는 날짜와 시각 두 칸이지만 **오류는 하나**다(`requiredAt`) — 둘 다 같은 오류 문장에 이어 둔다.
           */}
          <div className="field-cell filter-field-sm">
            <FieldLabel htmlFor={dateId} label={t.formFields.requiredDate} />
            <DatePicker
              id={dateId}
              mode="single"
              placeholder={t.placeholders.date}
              value={requiredDate === '' ? null : requiredDate}
              disabled={isLocked}
              invalid={requiredAtError !== undefined}
              aria-describedby={requiredAtError === undefined ? undefined : requiredAtErrorId}
              onChange={onChangeRequiredDate}
            />
          </div>

          <div className="field-cell material-issue-request-time">
            <TextField
              type="time"
              label={t.formFields.requiredTime}
              value={requiredTime}
              disabled={isLocked}
              aria-invalid={requiredAtError !== undefined}
              aria-describedby={requiredAtError === undefined ? undefined : requiredAtErrorId}
              onChange={(event) => {
                onChangeRequiredTime(event.target.value);
              }}
            />
            {requiredAtError !== undefined && (
              <span id={requiredAtErrorId} className="field-error">
                {requiredAtError}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export interface WorkOrderHeadProps {
  workOrder: WorkOrderView;
  uomLookup: LookupResult;
}

/**
 * 고른 W/O 머리 — 이름표 | 값 격자 표(입고 관리 발주 머리와 같은 모양 · 사용자 지시 2026-12-06). BOM 소요량이 지시수량에서
 * 나오므로 지시수량을 함께 보인다. 유형 글자는 서버가 준 그대로 보인다 — 값으로 분기하지 않는다(공유계약 G-2).
 */
export const WorkOrderHead = ({ workOrder, uomLookup }: WorkOrderHeadProps) => (
  <div className="bom-parent-box inbound-head" role="group" aria-label={t.panes.target}>
    <dl className="bom-parent-grid">
      <div>
        <dt>{t.columns.workOrderNo}</dt>
        <dd>{workOrder.workOrderNo}</dd>
      </div>
      <div>
        <dt>{t.columns.itemCode}</dt>
        <dd>{workOrder.itemCode ?? t.values.empty}</dd>
      </div>
      <div>
        <dt>{t.columns.operation}</dt>
        <dd>{workOrder.routingOperationName ?? t.values.empty}</dd>
      </div>
      <div>
        <dt>{t.columns.orderQty}</dt>
        <dd>{`${String(workOrder.orderQty)} ${lookupDisplayLabel(uomLookup, workOrder.uomId)}`}</dd>
      </div>
      <div>
        <dt>{t.columns.type}</dt>
        <dd>{workOrder.workOrderTypeCode}</dd>
      </div>
    </dl>
  </div>
);

export interface WorkOrderSearchProps {
  searchDraft: string;
  onChangeSearchDraft: (value: string) => void;
  onSearch: (value: string) => void;
  isSearching: boolean;
  isLocked: boolean;
}

/** 조회 상자 — W/O 검색 칸 · [조회]. 확정(Enter · [조회])해야 요청이 나간다. */
export const WorkOrderSearch = ({
  searchDraft,
  onChangeSearchDraft,
  onSearch,
  isSearching,
  isLocked,
}: WorkOrderSearchProps) => (
  <div className="filter-bar">
    <div className="field-cell material-issue-request-wo-search">
      <SearchInput
        label={t.formFields.workOrderSearch}
        placeholder={t.placeholders.workOrderSearch}
        value={searchDraft}
        loading={isSearching}
        disabled={isLocked}
        onChange={(event) => {
          onChangeSearchDraft(event.target.value);
        }}
        onSearch={onSearch}
        clearLabel={messages.common.clear}
      />
    </div>
    <div className="field-cell field-cell-unlabeled filter-actions-end">
      <div className="filter-actions">
        <Button disabled={isLocked} onClick={() => onSearch(searchDraft)}>
          {messages.common.search}
        </Button>
      </div>
    </div>
  </div>
);
