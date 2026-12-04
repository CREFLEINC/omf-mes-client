import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import {
  isCountTypeListPending,
  toCodeOptionSets,
  useStocktakingCodeLists,
} from '../stocktaking/code-options';
import { DiscardConfirmDialog } from '../stocktaking/discard-confirm-dialog';
import { OpenForm } from '../stocktaking/open-form';
import {
  EMPTY_OPEN_DRAFT,
  hasAnyOpenDraftValue,
  toCountCreate,
  type OpenDraft,
} from '../stocktaking/open-request';
import { useInventoryCountOpen } from '../stocktaking/queries';
import type { SelectOption } from '../stocktaking/types';
import { openBlockReason, OPEN_FIELD_NAMES, validateOpenDraft } from '../stocktaking/validation';

const t = messages.stocktaking;

const NO_FIELD_ERRORS: Record<string, string> = {};

export interface CountOpenDialogProps {
  /** 실사를 열 수 있는 창고 — 진행 중 실사가 없는 창고만(omf-all-around#393 · 사용자 결정 2026-12-03). */
  warehouseOptions: SelectOption[];
  /** 처음 고른 창고 — 조회 조건의 창고가 열 수 있는 창고면 그 창고, 아니면 빈 값. */
  defaultWarehouse: string;
  onOpened: (inventoryCountId: number, inventoryCountNo: string, warehouseId: number) => void;
  onClose: () => void;
}

/**
 * 현황 관리 조건 줄의 [실사 개시] 창 — 재고실사 탭의 개시 칸 · 검사 · 버리기 확인을 그대로 쓴다.
 * 창고는 진행 중 실사가 없는 창고만 고를 수 있고, 확인 창 없이 [실사 개시]가 바로 연다(사용자 지시 2026-12-03).
 */
export const CountOpenDialog = ({
  warehouseOptions,
  defaultWarehouse,
  onOpened,
  onClose,
}: CountOpenDialogProps) => {
  const reasonId = useId();
  const [draft, setDraft] = useState<OpenDraft>({
    ...EMPTY_OPEN_DRAFT,
    warehouse: defaultWarehouse,
  });
  const [localErrors, setLocalErrors] = useState<Record<string, string>>(NO_FIELD_ERRORS);
  const [isDiscardVisible, setDiscardVisible] = useState(false);

  const codeLists = useStocktakingCodeLists();
  const codeOptions = toCodeOptionSets(codeLists.values, codeLists.names);

  const open = useInventoryCountOpen({
    onSuccess: (opened) => {
      onOpened(
        opened.count.inventoryCountId,
        opened.count.inventoryCountNo,
        opened.count.warehouseId,
      );
    },
  });

  const blockedReason = openBlockReason({
    isCountTypeListPending: isCountTypeListPending(codeOptions),
    draft,
  });

  /* 처음 채워 둔 창고는 「입력한 것」에 세지 않는다 — 그대로면 닫을 때 묻지 않는다. */
  const hasInput = hasAnyOpenDraftValue({
    ...draft,
    warehouse: draft.warehouse === defaultWarehouse ? '' : draft.warehouse,
  });

  const changeDraft = (patch: Partial<OpenDraft>, field?: string): void => {
    setDraft((prev) => ({ ...prev, ...patch }));

    if (field === undefined) return;

    setLocalErrors((prev) => {
      if (!(field in prev)) return prev;

      const next = { ...prev };
      delete next[field];

      return next;
    });
    open.clearFieldError(field);
  };

  const findBlocked = (): Record<string, string> | null => {
    const errors = validateOpenDraft(draft);

    if (Object.keys(errors).length > 0) return errors;

    return blockedReason === null ? null : NO_FIELD_ERRORS;
  };

  /* 확인 창 없이 바로 연다(사용자 지시 2026-12-03) — 칸 검사는 그대로 먼저 한다. */
  const submitOpen = (): void => {
    const blocked = findBlocked();

    setLocalErrors(blocked ?? NO_FIELD_ERRORS);

    if (blocked === null) open.write(toCountCreate(draft));
  };

  const requestClose = (): void => {
    if (open.isSaving) return;

    if (hasInput) setDiscardVisible(true);
    else onClose();
  };

  return (
    <>
      {!isDiscardVisible && (
        <Dialog
          /* 제목 앞 그림은 여는 단추와 같다 — 재고조정 · 일괄 폐기 창과 같은 규칙(사용자 지시 2026-12-03). */
          className="dialog-icon-count-open stock-status-count-open-dialog"
          open
          size="md"
          closeOnBackdropClick={false}
          title={t.actions.open}
          onClose={requestClose}
          footer={
            <>
              <Button variant="outlined" disabled={open.isSaving} onClick={requestClose}>
                {messages.common.cancel}
              </Button>
              <Button
                disabled={blockedReason !== null || open.isSaving}
                loading={open.isSaving}
                aria-describedby={blockedReason === null ? undefined : reasonId}
                onClick={submitOpen}
              >
                {t.actions.open}
              </Button>
              {blockedReason !== null && (
                <span id={reasonId} className="visually-hidden">
                  {blockedReason}
                </span>
              )}
            </>
          }
        >
          <section aria-label={t.panes.open}>
            <OpenForm
              draft={draft}
              warehouseOptions={warehouseOptions}
              /* 고를 수 없는 창고의 규칙은 라벨 옆 ⓘ 로(사용자 지시 2026-12-03). 고를 창고가 하나도 없을 때만 칸 아래에 적는다. */
              {...(warehouseOptions.length === 0
                ? { warehouseNote: t.inStatus.openNoWarehouse }
                : {})}
              warehouseInfo={t.inStatus.openWarehouseNote}
              isBlindFirst
              countTypeOptions={codeOptions.countType}
              fieldErrors={{ ...open.fieldErrors, ...localErrors }}
              isLocked={open.isSaving}
              onChangeCountType={(value) => {
                changeDraft({ countType: value }, OPEN_FIELD_NAMES.countType);
              }}
              onChangeWarehouse={(value) => {
                changeDraft({ warehouse: value }, OPEN_FIELD_NAMES.warehouse);
              }}
              onChangePlannedDate={(value) => {
                changeDraft({ plannedDate: value }, OPEN_FIELD_NAMES.plannedDate);
              }}
              onChangeBlindCount={(checked) => {
                changeDraft({ blindCount: checked });
              }}
            />
            {/* 개시 실패 — 검증(400) · 권한(403) · 응답 없음. 응답 없음이면 다시 보내기 전에 확인하라는 한 줄을 더한다. */}
            <SaveErrorBanner error={open.error} />
            {open.error?.kind === 'network' && <p className="field-error">{t.notes.openRecheck}</p>}
          </section>
        </Dialog>
      )}

      {isDiscardVisible && (
        <DiscardConfirmDialog
          onConfirm={() => {
            setDiscardVisible(false);
            onClose();
          }}
          onClose={() => {
            setDiscardVisible(false);
          }}
        />
      )}
    </>
  );
};
