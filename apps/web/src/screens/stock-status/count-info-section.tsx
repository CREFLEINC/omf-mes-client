import { Button, Chip, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { Select } from '../../patterns/select';
import { CloseConfirmDialog } from '../stocktaking/close-confirm-dialog';
import { closeBlockReason } from '../stocktaking/close-guard';
import { toCountClose } from '../stocktaking/close-request';
import { codeNameOf, useStocktakingCodeLists } from '../stocktaking/code-options';
import { useInventoryCountClose } from '../stocktaking/queries';
import type { CountDetailView } from '../stocktaking/types';
import { useAdjustableVariance, useCountStatusNames } from './count-queries';
import { InfoTable } from './detail-block';

const t = messages.stocktaking;
const ts = t.inStatus;

/*
 * 실사 상태 표식의 색 — 진행 중은 파랑, 마감(완료)은 초록, 그 밖은 회색(다른 화면 상태 표식과 같은 짝).
 * 값은 계약이 적은 상태 코드(계획 PLANNED · 진행 IN_PROGRESS · 완료 COMPLETED)다.
 */
export const statusToneOf = (statusCode: string): 'info' | 'success' | 'idle' =>
  statusCode === 'IN_PROGRESS' ? 'info' : statusCode === 'COMPLETED' ? 'success' : 'idle';

/** 실사 단위 일 — 정보 탭에서만 넘긴다(실사 이력은 조회만 · 사용자 지시 2026-12-03). */
export interface CountInfoActions {
  /** 저장 안 한 입력이 있으면 버릴지 먼저 묻는다. */
  guard: (action: () => void) => void;
  /** [재고 조정] — 재고조정 창을 이 실사(차이 있는 줄)로 연다(omf-all-around#394). */
  onAdjust: (count: {
    inventoryCountId: number;
    warehouseId: number;
    countNo: string;
    isBlind: boolean;
  }) => void;
  /** 마감했다 — 화면이 이 실사를 마감으로 여기게 한다. */
  onClosed: (inventoryCountId: number) => void;
  /** 마감 실패 뒤 [다시 읽기]. */
  onReload: () => void;
}

export interface CountInfoSectionProps {
  detail: CountDetailView;
  isActive: boolean;
  isClosed: boolean;
  warehouseLabel: string;
  /** 상하 배치(상세 칸이 넓다) — 실사번호 · 창고를 한 줄 두 짝으로 둔다. */
  isStacked: boolean;
  /** 없으면 조회만(단추 · 마감이 막힌 까닭을 내지 않는다). */
  actions?: CountInfoActions;
  /** 그 창고의 진행 중 실사가 둘 이상이면 제목 줄에서 고른다(QA A1). 하나뿐이면 넘기지 않는다. */
  countChoice?: {
    options: { value: string; label: string }[];
    onChange: (inventoryCountId: number) => void;
  };
}

/**
 * 「실사 정보」 — 실사번호 · 창고 · 실사 유형 · 상태 · 계획일 · 블라인드(omf-all-around#393).
 * 정보 탭에서는 제목 줄에 마감이 막힌 까닭 · [재고 조정] · [마감], 실사 이력에서는 조회만(사용자 지시 2026-12-03).
 *
 * 마감 확인 창 · 마감 실패는 그 실사에 매인 사실이다 — 실사가 바뀌면 부품을 새로 세워 함께 거둔다(효과로 되돌리지 않는다).
 */
/**
 * 「실사 정보」 제목 줄에 실사의 [재고 조정]이 서는가(단추를 내는 쪽 · 권한 있는 정보 탭) — 조정할 차이가 남은 진행 중 실사.
 * 실사하지 않은 항목이 남았으면 단추 줄 자체를 내지 않는다. 화면은 이때 줄의 [재고 조정]을 감춘다(하나만 · omf-all-around#451).
 */
export const showsCountAdjust = (detail: CountDetailView, isActive: boolean): boolean =>
  isActive && detail.summary.closeBlockedReasonCode === 'VARIANCE_UNADJUSTED';

export const CountInfoSection = (props: CountInfoSectionProps) => (
  <CountInfoSectionBody key={props.detail.count.inventoryCountId} {...props} />
);

const CountInfoSectionBody = ({
  detail,
  isActive,
  isClosed,
  warehouseLabel,
  isStacked,
  actions,
  countChoice,
}: CountInfoSectionProps) => {
  const toast = useToast();
  const reasonId = useId();
  const statusNames = useCountStatusNames();
  const codeLists = useStocktakingCodeLists();
  const countId = detail.count.inventoryCountId;

  /* 마감 — 재고실사 탭의 확인 창 · 낙관적 잠금 · 영업일을 그대로 쓴다. */
  const [isCloseConfirmVisible, setCloseConfirmVisible] = useState(false);
  const close = useInventoryCountClose({
    inventoryCountId: actions === undefined ? null : countId,
    onSuccess: () => {
      actions?.onClosed(countId);
      toast.show({ variant: 'success', description: ts.closedToast });
    },
  });

  const isWorking = close.isSaving;
  const { summary } = detail;
  const reasonCode = summary.closeBlockedReasonCode ?? null;
  const canClose =
    isActive &&
    (summary.closable ?? closeBlockReason({ summary, hasClosedInSession: false }) === null);
  /*
   * 단추 줄은 실사하지 않은 항목이 없을 때만 선다. 그 안의 [재고 조정]은 조정할 차이가 남았고, 그 차이에 지금 새로 담을 줄이 있을
   * 때만 — 창이 싣는 목록과 같은 판정이다(결재 중 전표만 남았으면 빈 창이라 내지 않는다 · omf-all-around#451). 화면도 같은 판정을 쓴다.
   */
  const adjustable = useAdjustableVariance(
    detail,
    actions !== undefined && showsCountAdjust(detail, isActive),
  );
  const canAdjust = showsCountAdjust(detail, isActive) && adjustable === true;
  /* 마감한 실사는 상태 표식이 이미 말한다 — 단추와 막힌 까닭을 내지 않는다. 조회만이면 까닭도 내지 않는다. */
  const closeReason =
    actions === undefined || !isActive || canClose
      ? null
      : reasonCode === 'COUNT_REMAINING'
        ? ts.closeReasons.COUNT_REMAINING(summary.uncountedCount)
        : reasonCode === 'VARIANCE_UNADJUSTED'
          ? ts.closeReasons.VARIANCE_UNADJUSTED
          : reasonCode === 'STATE_LOCKED'
            ? ts.closeReasons.STATE_LOCKED
            : reasonCode === 'ALREADY_CLOSED'
              ? ts.closeReasons.ALREADY_CLOSED
              : ts.closeReasons.unknown;
  /* 실사하지 않은 항목이 남았으면 할 수 있는 일이 실사 입력뿐이다 — [재고 조정] · [마감]을 내지 않는다(사용자 지시 2026-12-03). */
  const showActions = actions !== undefined && isActive && reasonCode !== 'COUNT_REMAINING';
  /* 이 화면에서 막 마감했으면 서버 상태를 다시 읽기 전에도 마감으로 보인다. */
  const statusCode = isClosed ? 'COMPLETED' : detail.count.statusCode;

  const statusBadge: ReactNode = (
    <Chip variant="status" size="sm" status={statusToneOf(statusCode)}>
      {statusNames.get(statusCode) ?? statusCode}
    </Chip>
  );

  return (
    <section className="stock-status-count-head" aria-label={ts.countInfoTitle}>
      {/* 제목 줄 — 「실사 정보」(재고 정보 제목과 같은 모양) · 마감이 막힌 까닭 띠 · 오른쪽 끝 단추(사용자 지시 2026-12-03). */}
      <div className="stock-status-detail-head stock-status-count-head-title">
        <h3 className="stock-status-detail-title">{ts.countInfoTitle}</h3>
        {countChoice !== undefined && (
          <Select
            size="sm"
            aria-label={ts.countChoiceLabel}
            options={countChoice.options}
            value={String(countId)}
            onChange={(value) => {
              countChoice.onChange(Number(value));
            }}
          />
        )}
        {closeReason !== null && (
          <p
            id={reasonId}
            className="iqc-inspection-action-note stock-status-count-head-note"
            data-tone="warning"
            role="status"
          >
            <Icon name="warning" size={16} aria-hidden />
            {closeReason}
          </p>
        )}
        {showActions && (
          <div className="filter-actions stock-status-count-head-actions">
            {/* 조정할 차이가 없으면 [재고 조정]을 잠가 두지 않고 감춘다 — [마감]만(사용자 지시 · omf-all-around#405). */}
            {canAdjust && (
              <Button
                variant="outlined"
                size="sm"
                disabled={isWorking}
                onClick={() => {
                  actions.guard(() => {
                    actions.onAdjust({
                      inventoryCountId: countId,
                      warehouseId: detail.count.warehouseId,
                      countNo: detail.count.inventoryCountNo,
                      isBlind: detail.count.blindCount,
                    });
                  });
                }}
              >
                {ts.adjustVariance}
              </Button>
            )}
            <Button
              size="sm"
              disabled={!canClose || isWorking}
              loading={close.isSaving}
              aria-describedby={closeReason === null ? undefined : reasonId}
              onClick={() => {
                setCloseConfirmVisible(true);
              }}
            >
              {t.actions.close}
            </Button>
          </div>
        )}
      </div>
      {/* 재고 정보 탭과 같은 항목 | 값 표 — 실사번호 · 창고는 한 줄씩, 나머지는 둘씩 짝(사용자 시안 2026-12-03). */}
      <InfoTable
        label={ts.countInfoTitle}
        items={[
          {
            key: 'no',
            label: t.table.inventoryCountNo,
            value: (
              <strong className="stock-status-item-code">{detail.count.inventoryCountNo}</strong>
            ),
            wide: !isStacked,
          },
          { key: 'warehouse', label: t.table.warehouse, value: warehouseLabel, wide: !isStacked },
          {
            key: 'type',
            label: t.table.countType,
            value: codeNameOf(codeLists.names.countType, detail.count.countTypeCode),
          },
          { key: 'status', label: t.table.status, value: statusBadge },
          { key: 'planned', label: t.table.plannedDate, value: detail.count.plannedDate },
          {
            key: 'blind',
            label: t.table.blindCount,
            value: detail.count.blindCount ? (
              <Chip variant="status" size="sm" status="idle">
                {ts.blindBadge}
              </Chip>
            ) : (
              /* 블라인드가 아니면 빈칸 대신 「—」(QA C3). */
              t.values.empty
            ),
          },
        ]}
      />
      {actions !== undefined && (
        <>
          <SaveErrorBanner error={close.error} onReload={actions.onReload} />
          {close.error?.kind === 'network' && <p className="field-error">{t.notes.closeRecheck}</p>}
        </>
      )}

      {isCloseConfirmVisible && (
        <CloseConfirmDialog
          summary={{
            countNo: detail.count.inventoryCountNo,
            warehouseName: warehouseLabel,
            plannedDate: detail.count.plannedDate,
            summary: detail.summary,
          }}
          onConfirm={() => {
            setCloseConfirmVisible(false);

            if (isWorking || detail.summary.closable === false) return;

            close.write(toCountClose(new Date()));
          }}
          onClose={() => {
            setCloseConfirmVisible(false);
          }}
        />
      )}
    </section>
  );
};
