import { Button, Chip, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { inspectionTypeLabel } from './code-options';
import { RoutingSummary } from './plan-pane';
import type { ItemNameParts, RoutingRevision } from './queries';
import type { InspectionPlan } from './types';

const t = messages.inspectionStandard;

/**
 * 품목명 · 기준명은 길어 두 짝 폭(`wide`)에 한 줄로 — 그래도 넘치면 말줄임, 커서를 두면 다 보인다(사용자 지시 2026-12-07).
 */
const OneLine = ({ text }: { text: string }) => (
  <CutHint className="cut-hint-text inspection-standard-fact-oneline" text={text}>
    {text}
  </CutHint>
);

export interface PlanDetailHeadProps {
  plan: InspectionPlan;
  /** 품목 이름 · 코드. 비었으면(전 품목 공통 기준) 「품목 미지정」 */
  itemParts: ItemNameParts | null;
  /** 기준의 라우팅 Rev. 없거나 아직 받지 못했으면 undefined — 「없음」 */
  routingRevision: RoutingRevision | undefined;
  onEdit: () => void;
  /** 사용 중인 기준에만 — 「기본 정보 수정」 옆 「사용 중지」(#208) */
  onDeactivate?: () => void;
  isDeactivating?: boolean;
  /** 미사용 기준을 다시 켠다 — 사용 중이면 두지 않는다(사용자 지시 2026-11-04). */
  onActivate?: () => void;
  isActivating?: boolean;
  /** 고른 버전이 있을 때만 — 그 버전의 설정 · 항목으로 다른 품목의 기준을 만든다(omf-all-around#255). */
  onCopy?: () => void;
  /** 품목이 있는 IQC 기준에만 — 「검사 수준」 칸의 값(칸 `dd` 는 머리 표가 그린다) · omf-all-around#357. */
  itemLevel?: ReactNode;
  /**
   * 수정 모드(사용자 결정 2026-12-07 시안 B) — 제목 옆 노란 칩(「버전 2 수정 중」), 오른쪽 단추 자리에 [취소] · [임시 저장].
   * 기준 단위 단추(사용 중지 · 복사 · 기본 정보 수정)는 수정 중에 두지 않는다.
   */
  editing?: { label: string; actions: ReactNode };
}

/**
 * 검사 기준 상세 카드의 머리(omf-all-around#196) — 기준명 · 기준 코드 · 승인/사용 칩 · 「유형 · 품목」 한 줄.
 * 기본 정보(코드 · 이름 · 유형 · 품목 · 라우팅)는 「기본 정보 수정」 창에서 고친다.
 */
export const PlanDetailHead = ({
  plan,
  itemParts,
  routingRevision,
  onEdit,
  onDeactivate,
  isDeactivating = false,
  onActivate,
  isActivating = false,
  onCopy,
  itemLevel,
  editing,
}: PlanDetailHeadProps) => {
  const skip = (plan.defaultSkip ?? plan.pqcSkipAllowed) === true;
  /*
   * 순서는 종전 그대로 — 어떤 기준인지(유형 · 품목 · 검사 수준)를 먼저, 이름 · 코드는 뒤(omf-all-around#256). 칸은 모두 한 짝 폭이라
   * 두 짝 폭에서 [유형 · 품목코드] [품목명 · 검사 수준] [기준명 · 기준코드] [기본 생략 · 사용 유무]로 순서대로 짝이 진다.
   */
  const cells: DetailHeadCell[] = [
    {
      key: 'type',
      label: t.fields.inspectionType,
      value: inspectionTypeLabel(plan.inspectionTypeCode),
    },
    /* 품목은 품목코드 · 품목명 두 칸(품목 표기 분리 · 목록 표와 같다). 부르는 중 · 실패 안내는 이름 칸에. */
    {
      key: 'itemCode',
      label: t.listColumns.itemCode,
      value: itemParts?.code ?? t.values.empty,
      code: itemParts !== null,
    },
    {
      key: 'itemName',
      label: t.listColumns.itemName,
      size: 'wide',
      value: <OneLine text={itemParts?.name ?? t.detail.itemUnset} />,
    },
    /* 품목 검사 수준 — IQC 기준에만, 품목 바로 뒤(검사 수준 설정 화면을 합쳤다 · omf-all-around#357). */
    ...(itemLevel === undefined
      ? []
      : [{ key: 'itemLevel', label: t.itemLevel.label, value: itemLevel }]),
    {
      key: 'name',
      label: t.fields.inspectionPlanName,
      size: 'wide',
      value: <OneLine text={plan.inspectionPlanName} />,
    },
    { key: 'code', label: t.fields.inspectionPlanCode, value: plan.inspectionPlanCode },
    /* 기본 생략(omf-all-around#212) — 켜진 기준이 걸리는 건은 검사 의뢰 없이 넘어간다. */
    {
      key: 'defaultSkip',
      label: t.detail.defaultSkipLabel,
      value: skip ? (
        <Chip variant="status" size="sm" status="info">
          {t.detail.pqcSkipOn}
        </Chip>
      ) : (
        /* 회색(idle) 칩은 바탕이 옅어 글자처럼 보인다 — 주의색으로 라벨임을 드러낸다(사용자 지시 2026-11-04). */
        <Chip variant="status" size="sm" status="warning">
          {t.detail.pqcSkipOff}
        </Chip>
      ),
    },
    /* 사용은 전용 액션으로만 바뀐다 — 값 표기로만 낸다(#258). 승인 여부는 승인 기능과 함께 걷었다(omf-all-around#357). */
    {
      key: 'active',
      label: t.detail.activeLabel,
      value: (
        <Chip variant="status" size="sm" status={plan.isActive ? 'success' : 'idle'}>
          {plan.isActive ? t.detail.chipActive : t.detail.chipInactive}
        </Chip>
      ),
    },
    /* 라우팅이 없으면 칸을 두지 않는다(사용자 지시 2026-11-05). */
    ...(routingRevision === undefined
      ? []
      : [
          {
            key: 'routing',
            label: t.fields.routing,
            size: 'row' as const,
            valueClassName: 'inspection-standard-plan-routing-fact',
            value: <RoutingSummary revision={routingRevision} />,
          },
        ]),
  ];

  return (
    /*
     * 첫 줄 — 「검사 기준 상세」 · 사용 칩, 오른쪽 끝 기본 정보 수정(사용자 시안 · #196).
     * 둘째 줄 — 기준명 · 기준코드 · 검사 유형 · 품목 · 공정 · 기본 생략 · 라우팅을 이름표와 함께. 시안에는 없으나 무엇을 보고 있는지 알 길이라 남긴다.
     */
    <div className="inspection-standard-plan-head-card">
      <div className="inspection-standard-plan-head">
        <div className="inspection-standard-plan-chips">
          <h2 className="pane-title">{t.detail.title}</h2>
          {editing === undefined ? null : (
            <Chip variant="status" size="sm" status="warning">
              {editing.label}
            </Chip>
          )}
        </div>
        {/* 「라우팅 조회」는 걷었다(사용자 지시 2026-11-27) — 라우팅은 라우팅 화면에서 본다. */}
        <div className="inspection-standard-plan-head-actions">
          {editing !== undefined ? editing.actions : null}
          {editing === undefined && onDeactivate !== undefined && (
            <Button variant="outlined" disabled={isDeactivating} onClick={onDeactivate}>
              {messages.common.deactivate}
            </Button>
          )}
          {editing === undefined && onActivate !== undefined && (
            <Button variant="outlined" disabled={isActivating} onClick={onActivate}>
              {t.actions.reactivate}
            </Button>
          )}
          {editing === undefined && onCopy !== undefined && (
            <Button
              variant="outlined"
              leadingIcon={<Icon name="content_copy" size={18} />}
              onClick={onCopy}
            >
              {t.actions.copy}
            </Button>
          )}
          {editing === undefined && (
            <Button
              variant="outlined"
              leadingIcon={<Icon name="edit" size={18} />}
              onClick={onEdit}
            >
              {t.detail.editBasic}
            </Button>
          )}
        </div>
      </div>
      {/*
       * 기본 정보 — 입고 관리 · 입하/입고 작업 기록 상세와 같은 이름표 | 값 격자 표(사용자 지시 2026-12-07 「입고 관리 탭의 상세 화면
       * 기본 정보 표처럼」 · 공용 `DetailHead`). 라우팅은 한 줄 전체. 종전에는 회색 상자 안 이름표 위 · 값 아래 칸(#196).
       */}
      <DetailHead label={t.detail.title} className="inspection-standard-plan-facts" cells={cells} />
    </div>
  );
};
