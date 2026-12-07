import { Button, Chip, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { PopoverButton } from '../../patterns/popover-button';
import { resolveVersionStatus } from './plan-version-status';
import { VersionPane, VersionPrimaryAction, type VersionPaneProps } from './version-pane';

const t = messages.inspectionStandard;

/**
 * 버전 카드의 머리 줄(omf-all-around#196 · #258).
 *
 * 버전은 「버전 목록」 창에서만 고른다 — 선택칸은 걷었다(사용자 지시 · #258). 고른 버전 · 상태는 아래 요약 상자 첫 칸이 말한다.
 * 창 안은 종전 버전 목록(`VersionPane`) 그대로다: 줄을 눌러 고르고, 신규 버전 발행 · 버전 등록도 거기서 한다.
 * 고르기 · 발행 · 등록의 처리(주소 반영 · 편집 초기화 · 잠금)는 화면이 넘긴 그대로 쓴다.
 *
 * 기준을 고르기 전에는 서지 않는다 — 기준 정보 · 버전 정보 칸이 「먼저 고르세요」를 이미 말한다.
 */
export interface VersionBarProps extends VersionPaneProps {
  /** 「버전 목록」 창이 열렸는가 — 화면이 쥔다(신규 버전 발행에 성공하면 창을 닫는다 · #196). */
  isListOpen: boolean;
  onListOpenChange: (open: boolean) => void;
  /** 「버전 이력」 오른쪽 — 「버전 설정 수정」(작성중 버전에서만 · 사용자 지시 omf-all-around#258). */
  versionActions?: ReactNode;
  /** 「버전 이력」 창을 연다 — 고른 버전이 있을 때만 넘긴다(종전 「이력」 탭 · omf-all-around#258). */
  onHistory?: () => void;
  /** 「버전 비교」 창을 연다(#196). 견줄 버전이 2개 미만이면 화면이 넘기지 않는다 — 단추가 서지 않는다(#208). */
  onCompare?: () => void;
  /** 띠 맨 앞 제목(「검사 기준 상세」) — 상세 머리 줄과 띠를 하나로 합쳤다(사용자 결정 2026-12-07 안 B). */
  title?: ReactNode;
  /**
   * 기준 사용 유무 바꾸기 — 버전 메뉴 맨 아래 「기준 사용 중지」 · 「기준 재사용」(사용자 결정 2026-12-07 안 B). 확정 버전만 있는
   * 기준도 [수정] 없이 바꿀 수 있다. 누르면 화면이 확인 창을 연다.
   */
  planActive?: { isActive: boolean; disabled: boolean; onToggle: () => void };
  /** 수정 모드 — 버전 · 상태 대신 「버전 n 수정 중」 칩, 오른쪽 단추 자리에 [취소] · [임시 저장]. 버전 메뉴 · 발행은 두지 않는다. */
  editing?: { label: string; actions: ReactNode };
}

export const VersionBar = ({
  isListOpen,
  onListOpenChange,
  versionActions,
  onHistory,
  onCompare,
  title,
  editing,
  planActive,
  ...props
}: VersionBarProps) => {
  const {
    versions,
    isLoading,
    loadError,
    selectedVersionId,
    onSelect,
    onCreateVersion,
    banner,
    newRevisionDisabledReason,
    newRevisionNotice,
    isCreating,
    isPublishing,
    onNewRevision,
  } = props;
  const setIsListOpen = onListOpenChange;

  const hasLoadError = loadError !== null && loadError !== undefined;
  const selected = versions.find(
    (version) => version.inspectionPlanVersionId === selectedVersionId,
  );
  const selectedStatus = selected === undefined ? null : resolveVersionStatus(selected.statusCode);

  return (
    <div className="inspection-standard-version-bar">
      {!isListOpen && banner}
      {/* 버전을 못 받았으면 창을 열기 전에도 알린다 — 잠긴 선택칸만 보이면 왜 못 고르는지 모른다. */}
      {!isListOpen && hasLoadError && loadError}

      {/*
       * 버전 띠(사용자 결정 2026-12-07 시안 B) — 왼쪽 「버전 N」 · 상태 · 적용 기간, 오른쪽 [버전 ▾](목록 · 비교 · 이력) · 수정 · 발행.
       * 종전에는 「버전 목록 · 버전 비교 · 버전 이력」 단추 세 개가 늘 서 있었다(#258).
       */}
      {/* 확정 버전은 띠를 평범한 회색으로 — 주황은 고칠 수 있는 버전에만(사용자 지시 2026-12-07). */}
      <div
        className="inspection-standard-version-bar-row"
        data-status={
          editing === undefined && selectedStatus !== null ? selectedStatus.status : undefined
        }
      >
        {title !== undefined && <h2 className="inspection-standard-version-title">{title}</h2>}
        {editing !== undefined ? (
          <>
            <Chip variant="status" size="sm" status="warning">
              {editing.label}
            </Chip>
            <div className="inspection-standard-version-actions">{editing.actions}</div>
          </>
        ) : null}
        {editing === undefined && selected !== undefined && selectedStatus !== null && (
          <span className="inspection-standard-version-heading">
            {t.values.version(selected.planVersion)}
            <Chip variant="status" size="sm" status={selectedStatus.tone}>
              {selectedStatus.label}
            </Chip>
          </span>
        )}
        {editing === undefined && (
          <div className="inspection-standard-version-actions">
            <PopoverButton
              className="inspection-standard-version-menu"
              trigger={
                <>
                  <Icon name="layers" size={18} aria-hidden />
                  {t.versionBar.menu}
                  <Icon
                    name="expand_more"
                    size={18}
                    className="inspection-standard-version-menu-chevron"
                  />
                </>
              }
            >
              {(close) => (
                <>
                  <button
                    type="button"
                    className="inspection-standard-version-menu-item"
                    onClick={() => {
                      close();
                      setIsListOpen(true);
                    }}
                  >
                    <Icon name="list" size={20} aria-hidden />
                    {t.versionBar.openList}
                  </button>
                  {/* 견줄 버전이 둘 이상일 때만 선다 — 쓸 수 없는 항목은 두지 않는다(사용자 지시 · #208). */}
                  {onCompare !== undefined && (
                    <button
                      type="button"
                      className="inspection-standard-version-menu-item"
                      onClick={() => {
                        close();
                        onCompare();
                      }}
                    >
                      <Icon name="compare_arrows" size={20} aria-hidden />
                      {t.actions.compareVersions}
                    </button>
                  )}
                  {onHistory !== undefined && (
                    <button
                      type="button"
                      className="inspection-standard-version-menu-item"
                      onClick={() => {
                        close();
                        onHistory();
                      }}
                    >
                      <Icon name="history" size={20} aria-hidden />
                      {t.versionSection.history}
                    </button>
                  )}
                  {planActive !== undefined && (
                    <button
                      type="button"
                      className={`inspection-standard-version-menu-item${planActive.isActive ? ' is-stop' : ''}`}
                      disabled={planActive.disabled}
                      onClick={() => {
                        close();
                        planActive.onToggle();
                      }}
                    >
                      <Icon name={planActive.isActive ? 'block' : 'replay'} size={20} aria-hidden />
                      {planActive.isActive
                        ? t.versionBar.planDeactivate
                        : t.versionBar.planReactivate}
                    </button>
                  )}
                </>
              )}
            </PopoverButton>
            {versionActions}
            {/*
             * 작성중 버전을 보고 있으면 발행 단추를 두지 않는다 — 이미 고칠 수 있는 판이다(사용자 지시 · #196).
             * 작성중 버전이 따로 있으면 이 줄에는 단추도 안내도 두지 않는다 — 확정 버전을 보는 자리에 그 안내는
             * 군더더기다(사용자 지시 · #196). 안내는 「버전 목록」 창에만 남는다.
             */}
            {!isLoading &&
              !hasLoadError &&
              selectedStatus?.status !== 'draft' &&
              newRevisionNotice === null && (
                <VersionPrimaryAction
                  /* 버전 줄의 주 단추 — 채운 단추로 낸다(사용자 시안 · #196). */
                  emphasized
                  hasVersions={versions.length > 0}
                  newRevisionDisabledReason={newRevisionDisabledReason}
                  newRevisionNotice={newRevisionNotice}
                  isCreating={isCreating}
                  isPublishing={isPublishing}
                  onNewRevision={onNewRevision}
                  onCreateVersion={onCreateVersion}
                />
              )}
          </div>
        )}
      </div>

      {isListOpen && (
        /*
         * 버전 목록 창(사용자 시안 · #196) — 제목 줄 오른쪽에 「+ 신규 버전 발행」, 표, 오른쪽 아래 「닫기」.
         * 제목 줄에 단추를 두려고 창 머리 대신 본문에 머리를 그리고, 창 이름은 `aria-label` 로 준다.
         */
        <Dialog
          open
          size="lg"
          aria-label={t.versionBar.openList}
          closeOnBackdropClick={false}
          showCloseButton={false}
          onClose={() => setIsListOpen(false)}
        >
          <div className="inspection-standard-version-dialog">
            <div className="inspection-standard-section-head">
              <h2 className="pane-title">{t.versionBar.openList}</h2>
              {/* 작성중 버전이 있으면 제목 줄에는 단추를 두지 않고, 안내는 바닥 줄에 라벨로 낸다(사용자 지시 · #196). */}
              {!isLoading && !hasLoadError && newRevisionNotice === null && (
                <VersionPrimaryAction
                  emphasized
                  size="sm"
                  hasVersions={versions.length > 0}
                  newRevisionDisabledReason={newRevisionDisabledReason}
                  newRevisionNotice={newRevisionNotice}
                  isCreating={isCreating}
                  isPublishing={isPublishing}
                  onNewRevision={onNewRevision}
                  /* 첫 버전 등록 폼은 상세 칸에 열린다 — 창을 닫아 그 폼이 보이게 한다. */
                  onCreateVersion={() => {
                    onCreateVersion();
                    setIsListOpen(false);
                  }}
                />
              )}
            </div>
            <VersionPane
              {...props}
              hideActions
              /* 줄을 고르면 그 버전 상세를 보러 창을 닫는다. */
              onSelect={(inspectionPlanVersionId) => {
                onSelect(inspectionPlanVersionId);
                setIsListOpen(false);
              }}
            />
            <div className="inspection-standard-dialog-close">
              {newRevisionNotice !== null && (
                <p className="inspection-standard-notice-label">
                  <Icon name="info" size={18} aria-hidden />
                  {newRevisionNotice}
                </p>
              )}
              <Button variant="outlined" onClick={() => setIsListOpen(false)}>
                {t.versionBar.close}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
};
