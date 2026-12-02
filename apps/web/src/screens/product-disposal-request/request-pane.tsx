import { AlertBanner, Checkbox, Icon, TextArea, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import { LockedFieldIcon } from '../../patterns/master/code-lock-label';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { Select } from '../../patterns/select';
import { ISSUE_TYPE_OTHER } from './codes';
import type { RouteState } from './queries';
import { reasonError, REASON_MAX, type DisposalDraft } from './request-draft';
import type { DisposalPartner } from './types';

const t = messages.productDisposalRequest;

export interface RequestPaneProps {
  draft: DisposalDraft;
  showError: boolean;
  route: RouteState;
  qtyText: string;
  partners: readonly DisposalPartner[];
  isPartnersError: boolean;
  /** 폐기 거래처를 다 읽었는데 하나도 없다 — 거래처 칸을 빼고 자체 폐기만 둔다. */
  hasNoPartner: boolean;
  issueTypes: LookupSource;
  issueReasons: LookupSource;
  /**
   * 서버가 칸 옆에 놓으라고 준 오류.
   *
   * ⛔ **받아서 «내야» 한다.** `knownFields` 에 이름을 적어 두면 공통 훅이 그 오류를 인라인
   * 몫으로 빼는데, 화면이 안 내면 **배너에서도 빠져 어디에도 표시되지 않는다.**
   */
  fieldErrors: Record<string, string>;
  onChange: (patch: Partial<DisposalDraft>) => void;
}

/** 잠긴 칸 — 근무조 편집 창의 공장 칸과 같은 모양(`readonly-value locked-value` + 자물쇠). */
const LockedValue = ({ id, label, value }: { id: string; label: string; value: string }) => (
  <div className="field-cell">
    <span className="field-label">
      <span id={id}>{label}</span>
    </span>
    <p className="readonly-value locked-value" aria-labelledby={id}>
      <span className="locked-value-text">{value}</span>
      <LockedFieldIcon />
    </p>
  </div>
);

/**
 * ② 폐기 요청 — **여기서 전표 본문이 다 채워진다.**
 *
 * ⭐ **사유가 처분 사유로 채워져 온다**(§5-5) — 결재함에서 이 문장이 목록 요약을 겸하므로
 * 인용해 두면 **승인자가 판정 근거를 바로 본다.** ⚠ 편집은 허용한다.
 *
 * ⛔ **자체 폐기·폐기 거래처·출고 유형·폐기 사유가 «여기» 선다**(통지 `#675` §2). 한때 이 넷을
 * 《③ 승인 후》 구획에 두었는데, **그 시점에는 저장될 수 없다** — 도착지 짝은 전표 «생성» 본문에
 * 실리고(`§5-7` 의 첫 호출) 그 뒤의 `:post` 본문은 영업일·발생시각 둘뿐이며 전표 헤더를 고칠
 * `PUT` 이 없다. 그대로 두면 **화면은 정상으로 보이는 채** 값이 나가지 않는다.
 *
 * ⭐ **자체 폐기를 체크하면 폐기 거래처를 비활성하고 값을 비운다**(DR-013 · 계약 명시) —
 * 나가서 없어지는 물건에는 도착지가 없다.
 *
 * ⛔ **폐기 «계정»을 묻는 칸이 없다** — 회계는 이 시스템 밖이다(DR-009). 없는 것이 정상이라
 * 그 사정을 화면에 적지 않는다(관리웹 정리 시안 A). 칸마다의 안내는 칸 아래가 아니라 라벨 옆 ⓘ 로 둔다.
 */
export const RequestPane = ({
  draft,
  showError,
  route,
  qtyText,
  partners,
  isPartnersError,
  hasNoPartner,
  issueTypes,
  issueReasons,
  fieldErrors,
  onChange,
}: RequestPaneProps) => {
  const partnerId = useId();
  const reasonId = useId();
  const reasonSelectId = `${reasonId}-select`;
  const reasonCodeErrorId = `${reasonId}-error`;
  const requestReasonId = useId();
  const routeId = useId();
  const qtyId = useId();
  const typeId = useId();

  /* 칸 아래 설명은 두지 않는다(사용자 지시 2026-12-02) — 거래처를 못 읽었을 때만 오류로 알린다. */
  const partnerError = isPartnersError ? t.issue.partnerFailed : undefined;
  const routeText =
    route.kind === 'pending'
      ? t.request.routeChecking
      : route.kind === 'found'
        ? t.request.routeFound
        : '';

  /*
   * 재등록 입력 창과 같은 두 칸 입력 배치(사용자 지시 2026-12-02 「다른 팝업과 통일」) — 창 안에 또 한 겹의
   * 상자 · 제목을 두지 않고, 읽기 전용 값도 입력칸 모양으로 둔다.
   */
  return (
    <section aria-label={t.panes.request}>
      <div className="form-grid disposal-request-form">
        {/* 고칠 수 없는 칸은 회색 값 칸 + 자물쇠(잠긴 칸 시안 · 사용자 지시 2026-12-02). */}
        <LockedValue id={qtyId} label={t.request.qtyLabel} value={qtyText} />
        <div className="field-cell">
          {/* ⛔ 승인·반려는 여기 없다(J-10) — 어디서 하는지를 결재선 옆 ⓘ 로 둔다(관리웹 정리 시안 A). */}
          <InfoLabel htmlFor={routeId} label={t.request.routeLabel} info={t.approvalWhere} />
          <TextField id={routeId} value={routeText} readOnly fullWidth />
        </div>
        {/*
         * ⛔ **출고 유형은 고르는 값이 아니다** — 기타출고 고정이다(§4-B). 선택칸을 두면
         * 사용자가 «출하»를 고를 수 있고, 그러면 폐기가 출하로 나간다. 조회는 **이름을 얻는
         * 데만** 쓴다(통지 `#675` §5) — 코드를 그대로 보이면 사용자가 못 읽는다.
         */}
        <LockedValue
          id={typeId}
          label={t.issue.typeLabel}
          value={lookupDisplayLabel(issueTypes, ISSUE_TYPE_OTHER)}
        />
        <div className="field-cell">
          <span className="field-label">
            <label id={reasonId} htmlFor={reasonSelectId}>
              {t.issue.reasonLabel}
            </label>
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <Select
            id={reasonSelectId}
            options={issueReasons.entries.map((entry) => ({
              value: entry.value,
              label: entry.label,
            }))}
            value={draft.issueReasonCode === '' ? null : draft.issueReasonCode}
            placeholder={t.issue.reasonPlaceholder}
            /*
             * ⚠ **DS `Select` 는 `aria-describedby` 를 받지 않는다**(받는 것은 `invalid` 와
             * `aria-labelledby` 뿐이다 · 실측). 그래서 오류 상태는 `invalid` 로 알리고, 글은
             * **라벨에 이어** 이름으로 함께 읽히게 한다.
             */
            invalid={fieldErrors.reasonCode !== undefined}
            aria-labelledby={
              fieldErrors.reasonCode === undefined ? reasonId : `${reasonId} ${reasonCodeErrorId}`
            }
            onChange={(value) => onChange({ issueReasonCode: value })}
          />
          {fieldErrors.reasonCode !== undefined && (
            <span id={reasonCodeErrorId} className="field-error">
              {fieldErrors.reasonCode}
            </span>
          )}
        </div>
        {/* 고를 폐기 거래처가 없으면 칸을 빼고 자체 폐기만 보인다(사용자 지시 2026-12-02). */}
        {!hasNoPartner && (
          <div className="field-cell">
            <span className="field-label">
              <label htmlFor={partnerId}>{t.issue.partnerLabel}</label>
              {/* 자체 폐기가 아니면 거래처를 골라야 요청된다 — 그때만 필수 표시. */}
              {!draft.isSelfDisposal && (
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              )}
            </span>
            <Select
              id={partnerId}
              options={partners.map((partner) => ({
                value: String(partner.partnerId),
                label: partner.label,
              }))}
              value={draft.partnerId === '' ? null : draft.partnerId}
              placeholder={t.issue.partnerPlaceholder}
              disabled={draft.isSelfDisposal}
              invalid={partnerError !== undefined}
              onChange={(value) => onChange({ partnerId: value })}
            />
            {partnerError !== undefined && <span className="field-error">{partnerError}</span>}
          </div>
        )}
        {/* 폐기 업체가 없으면 거래처 칸이 빠진 자리까지 쓰고, 안내를 체크 오른쪽에 둔다(사용자 지시 2026-12-02). */}
        <div
          className={
            hasNoPartner
              ? 'field-cell disposal-request-self form-grid-full is-locked'
              : 'field-cell disposal-request-self'
          }
        >
          <Checkbox
            /*
             * ⛔ **이름을 `aria-label` 로 «못박는다».** 자식 글만 두면 실기 브라우저에서 접근성
             * 이름이 「on」으로 잡힌다(실측).
             */
            aria-label={t.issue.selfDisposal}
            checked={draft.isSelfDisposal}
            /* 폐기 업체가 없으면 자체 폐기로 고정한다 — 풀면 요청할 길이 없다. */
            disabled={hasNoPartner}
            /* ⭐ 체크하면 거래처 값을 «함께» 비운다 — 남겨 두면 도착지 짝이 어긋난다. */
            onChange={(event) => onChange({ isSelfDisposal: event.target.checked, partnerId: '' })}
          >
            {t.issue.selfDisposal}
          </Checkbox>
          {hasNoPartner && (
            <p className="iqc-inspection-action-note" data-tone="info" role="status">
              <Icon name="info" size={16} aria-hidden />
              {t.issue.noPartnerNote}
            </p>
          )}
        </div>
        {/* 처분 사유를 옮겨 둔 기본값이라는 안내는 라벨 옆 ⓘ — DS 라벨은 글자만 받아 같은 `id` 로 잇는다. */}
        <div className="field-cell form-grid-full">
          <InfoLabel
            htmlFor={requestReasonId}
            label={t.request.reasonLabel}
            info={t.request.reasonHelp}
            required
          />
          <TextArea
            id={requestReasonId}
            value={draft.reason}
            required
            fullWidth
            rows={3}
            maxLength={REASON_MAX}
            /* ⭐ 화면의 판정과 서버가 준 사유를 «함께» 본다 — 서버 것이 뒤에 와도 사라지지 않는다. */
            error={(showError ? reasonError(draft.reason) : undefined) ?? fieldErrors.reason}
            onChange={(event) => onChange({ reason: event.target.value })}
          />
        </div>
      </div>
      {(route.kind === 'missing' || route.kind === 'failed') && (
        <AlertBanner variant="error">
          {route.kind === 'missing' ? t.request.routeMissing : t.request.routeFailed}
        </AlertBanner>
      )}
    </section>
  );
};
