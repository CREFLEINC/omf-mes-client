import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import {
  codeNameOf,
  isCountTypeListPending,
  toCodeOptionSets,
  useStocktakingCodeLists,
} from '../stocktaking/code-options';
import { DiscardConfirmDialog } from '../stocktaking/discard-confirm-dialog';
import { OpenConfirmDialog } from '../stocktaking/open-confirm-dialog';
import { OpenForm } from '../stocktaking/open-form';
import {
  EMPTY_OPEN_DRAFT,
  hasAnyOpenDraftValue,
  toCountCreate,
  type OpenDraft,
} from '../stocktaking/open-request';
import { useInventoryCountOpen } from '../stocktaking/queries';
import { describeBlindCount } from '../stocktaking/types';
import { openBlockReason, OPEN_FIELD_NAMES, validateOpenDraft } from '../stocktaking/validation';

const t = messages.stocktaking;

const NO_FIELD_ERRORS: Record<string, string> = {};

export interface CountOpenDialogProps {
  /** 조회 조건의 창고 — 개시 창의 창고는 이 값으로 고정한다(omf-all-around#393). */
  warehouseId: number;
  warehouseLabel: string;
  onOpened: (inventoryCountId: number, inventoryCountNo: string) => void;
  onClose: () => void;
}

/**
 * 현황 관리 조건 줄의 [실사 개시] 창 — 재고실사 탭의 개시 창 · 확인 창 · 버리기 확인을 그대로 쓴다.
 * 다른 점은 창고가 조회 조건의 창고로 고정된다는 것 하나다(명세 1-1 · 부록 A).
 */
export const CountOpenDialog = ({
  warehouseId,
  warehouseLabel,
  onOpened,
  onClose,
}: CountOpenDialogProps) => {
  const reasonId = useId();
  const [draft, setDraft] = useState<OpenDraft>({
    ...EMPTY_OPEN_DRAFT,
    warehouse: String(warehouseId),
  });
  const [localErrors, setLocalErrors] = useState<Record<string, string>>(NO_FIELD_ERRORS);
  const [isConfirmVisible, setConfirmVisible] = useState(false);
  const [isDiscardVisible, setDiscardVisible] = useState(false);

  const codeLists = useStocktakingCodeLists();
  const codeOptions = toCodeOptionSets(codeLists.values, codeLists.names);

  const open = useInventoryCountOpen({
    onSuccess: (opened) => {
      onOpened(opened.count.inventoryCountId, opened.count.inventoryCountNo);
    },
  });

  const blockedReason = openBlockReason({
    isCountTypeListPending: isCountTypeListPending(codeOptions),
    draft,
  });

  /* 창고는 고정이라 「입력한 것」에 세지 않는다 — 창고만 있으면 닫을 때 묻지 않는다. */
  const hasInput = hasAnyOpenDraftValue({ ...draft, warehouse: '' });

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

  const requestOpen = (): void => {
    const blocked = findBlocked();

    setLocalErrors(blocked ?? NO_FIELD_ERRORS);

    if (blocked === null) setConfirmVisible(true);
  };

  const submitOpen = (): void => {
    setConfirmVisible(false);

    const blocked = findBlocked();

    if (blocked !== null) {
      setLocalErrors(blocked);

      return;
    }

    open.write(toCountCreate(draft));
  };

  const requestClose = (): void => {
    if (open.isSaving) return;

    if (hasInput) setDiscardVisible(true);
    else onClose();
  };

  return (
    <>
      {!isConfirmVisible && !isDiscardVisible && (
        <Dialog
          className="dialog-icon-add"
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
                onClick={requestOpen}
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
              warehouseOptions={[{ value: String(warehouseId), label: warehouseLabel }]}
              countTypeOptions={codeOptions.countType}
              fieldErrors={{ ...open.fieldErrors, ...localErrors }}
              isLocked={open.isSaving}
              isWarehouseFixed
              onChangeCountType={(value) => {
                changeDraft({ countType: value }, OPEN_FIELD_NAMES.countType);
              }}
              onChangeWarehouse={() => {
                /* 창고는 조회 조건의 창고로 고정한다. */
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

      {isConfirmVisible && (
        <OpenConfirmDialog
          summary={{
            countTypeCode: codeNameOf(codeLists.names.countType, draft.countType),
            warehouseName: warehouseLabel,
            plannedDate: draft.plannedDate,
            blindCount: describeBlindCount(draft.blindCount),
          }}
          onConfirm={submitOpen}
          onClose={() => {
            setConfirmVisible(false);
          }}
        />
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
