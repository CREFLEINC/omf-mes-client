import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { inspectionTypeLabel } from './code-options';
import { RoutingSummary } from './plan-pane';
import type { ItemNameParts, RoutingRevision } from './queries';
import type { InspectionPlan } from './types';

const t = messages.inspectionStandard;

/**
 * 품목명 · 기준명은 길어 한 줄로 — 그래도 넘치면 말줄임, 커서를 두면 다 보인다(사용자 지시 2026-12-07).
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
  /** 기준의 라우팅 Rev. 없거나 아직 받지 못했으면 undefined — 칸을 두지 않는다 */
  routingRevision: RoutingRevision | undefined;
}

/**
 * 검사 기준 상세의 기본 정보 — 고칠 수 없는 이름표 | 값 표(사용자 지시 2026-12-07 「기본 정보 수정 창 · 단추 없애기」).
 * [검사 유형 | 기준코드] [품목코드 | 품목명] [기준명] [라우팅] 순서. 제목은 버전 띠 맨 앞에 있고(안 B), 기본 생략 · 검사 수준 ·
 * 사용 유무는 아래 「운영 조건」 표로 옮겼다.
 */
export const PlanDetailHead = ({ plan, itemParts, routingRevision }: PlanDetailHeadProps) => {
  const cells: DetailHeadCell[] = [
    {
      key: 'type',
      label: t.fields.inspectionType,
      value: inspectionTypeLabel(plan.inspectionTypeCode),
    },
    {
      key: 'code',
      label: t.fields.inspectionPlanCode,
      size: 'wide',
      value: plan.inspectionPlanCode,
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
    {
      key: 'name',
      label: t.fields.inspectionPlanName,
      size: 'row',
      value: <OneLine text={plan.inspectionPlanName} />,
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
    <DetailHead label={t.detail.title} className="inspection-standard-plan-facts" cells={cells} />
  );
};
