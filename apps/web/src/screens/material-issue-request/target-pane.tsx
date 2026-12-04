import { Chip, DatePicker, SearchInput, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { FieldLabel } from './field-label';
import type { LookupResult } from './lookups';
import { SelectField } from './select-field';
import type { SelectOption, WorkOrderView } from './types';

const t = messages.materialIssueRequest;

export interface TargetPaneProps {
  /** 치고 있는 검색어. 확정(Enter·버튼)해야 요청이 나간다 */
  searchDraft: string;
  onChangeSearchDraft: (value: string) => void;
  onSearch: (value: string) => void;
  isSearching: boolean;
  workOrderOptions: SelectOption[];
  workOrderNote?: string;
  workOrderId: string;
  onSelectWorkOrder: (value: string) => void;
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
 * 구획 ① — 대상 W/O 와 도착 위치.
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
  searchDraft,
  onChangeSearchDraft,
  onSearch,
  isSearching,
  workOrderOptions,
  workOrderNote,
  workOrderId,
  onSelectWorkOrder,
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
    <section
      className="pane material-issue-request-pane material-issue-request-target filter-field-surface"
      aria-label={t.panes.target}
    >
      <div className="material-issue-request-target-row">
        {/* 두 묶음 — 넓은 창(1,920)에서는 한 줄, 1,728 에서는 「무엇을(W/O)」 「어디로 · 언제」 두 줄로 나뉜다. */}
        <div className="filter-bar material-issue-request-target-group">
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

          <SelectField
            required
            className="material-issue-request-wo"
            label={t.formFields.workOrder}
            options={workOrderOptions}
            value={workOrderId}
            placeholder={t.placeholders.select}
            note={workOrderNote}
            error={headerErrors.workOrderId}
            disabled={isLocked}
            onChange={onSelectWorkOrder}
          />
        </div>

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

export interface WorkOrderFactsProps {
  workOrder: WorkOrderView;
  uomLookup: LookupResult;
}

/**
 * 고른 W/O 의 지시수량 · 유형 — 요청 품목 머리에 한 줄로 보인다(BOM 소요량이 지시수량에서 나온다).
 * 유형 글자는 서버가 준 그대로 보인다 — 값으로 분기하지 않는다(공유계약 G-2).
 */
export const WorkOrderFacts = ({ workOrder, uomLookup }: WorkOrderFactsProps) => (
  <span className="material-issue-request-wo-facts">
    <span>
      {t.values.orderQty(
        String(workOrder.orderQty),
        lookupDisplayLabel(uomLookup, workOrder.uomId),
      )}
    </span>
    <Chip variant="status" status="info" size="sm">
      {t.values.workOrderType(workOrder.workOrderTypeCode)}
    </Chip>
  </span>
);
