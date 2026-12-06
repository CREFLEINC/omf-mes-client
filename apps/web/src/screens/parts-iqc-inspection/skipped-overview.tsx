import { messages } from '@omf-mes/i18n';
import { Icon, Tabs } from '@crefle/web-ui';
import type { ReactNode } from 'react';

import { DetailHead } from '../../patterns/detail-head';
import { useInspectionPlan, usePlanVersion } from './queries';

const t = messages.partsIqcInspection;

export interface SkippedOverviewFact {
  key: string;
  label: string;
  value: ReactNode;
}

export interface SkippedOverviewProps {
  /** PQC · OQC 는 제목 줄을 이 부품이 그린다. IQC 는 생략 건에 제목을 두지 않는다(사용자 지시 2026-12-07). */
  title?: string;
  /** 품목코드 · 품목명 두 칸의 이름(품목 표기 분리). */
  itemLabels: { code: string; name: string };
  itemParts: { code: string; name: string } | null;
  planCode: string;
  planAction: ReactNode;
  requestNo: string;
  lotNo: string;
  /** LOT 번호 뒤에 오는 검사별 칸(IQC 공급업체 · PQC 작업지시 · OQC 출하 지시서 등). */
  lotFacts: SkippedOverviewFact[];
  /** 「검사 진행」 뒤에 붙는 탭(검사 이력 등). 주면 IQC 처럼 탭으로 묶는다(사용자 지시 2026-11-23 · #353). */
  tabs?: SkippedOverviewTab[];
}

export interface SkippedOverviewTab {
  value: string;
  label: string;
  content: ReactNode;
}

/**
 * 생략 띠 — IQC 판정 띠(합격 확정)와 같은 생김새: 상태 아이콘 + 굵은 「검사 생략」, 세로선 뒤 까닭(사용자 지시 2026-12-07 「합격
 * 확정 표시처럼」). 색은 판정(초록 · 빨강 · 노랑)과 겹치지 않는 파랑. IQC · PQC · OQC 상세 공통(종전 안내 줄 · #353).
 */
export const SkippedBand = () => (
  <div className="iqc-verdict-band" data-tone="skip" role="group" aria-label={t.skipped.band}>
    <span className="iqc-verdict-band-state">
      <Icon name="skip_next" size={20} aria-hidden />
      {t.skipped.band}
    </span>
    <span className="iqc-verdict-band-item">{t.skipped.notice}</span>
  </div>
);

/** 검사 기준서 관리번호 — 기준 버전 → 기준. 못 읽으면 「-」. */
export const usePlanCode = (versionId: number | null): string => {
  const version = usePlanVersion(versionId);
  const plan = useInspectionPlan(version.data?.inspectionPlanId ?? null);
  return plan.data?.inspectionPlanCode ?? '-';
};

/**
 * 생략으로 닫힌 의뢰의 읽기 전용 요약 — IQC · PQC · OQC 가 같은 틀을 쓴다(사용자 지시 2026-11-23 · #353).
 * ① 품목 · 검사 기준서(+기준 조회) · 의뢰번호 ② LOT 정보(LOT 번호 + 검사별 칸).
 */
export const SkippedOverview = (props: SkippedOverviewProps) => {
  /* 띠가 맨 위, 그 아래 머리 표 — IQC 상세 정보 탭과 같은 차례(사용자 지시 2026-12-06 「중요도 순으로」). */
  const cards = (
    <div className="parts-iqc-detail-body iqc-inbound-detail">
      <SkippedBand />
      <SkippedCards {...props} />
    </div>
  );
  return (
    <>
      {props.title !== undefined && (
        <div className="parts-iqc-detail-head">
          <h2 className="pane-title">{props.title}</h2>
        </div>
      )}
      {props.tabs === undefined ? (
        cards
      ) : (
        <Tabs
          className="parts-iqc-detail-tabs"
          size="md"
          aria-label={props.title ?? t.dialog.title}
          items={[
            { value: 'input', label: t.skipped.detailTab, content: cards },
            /* 이력 탭은 아래 참고 상자와 같은 모양(이력 줄 · 숨긴 부품 제목)으로 — 그 상자의 틀을 그대로 쓴다. */
            ...props.tabs.map((tab) => ({
              ...tab,
              content: (
                <div className="oqc-inspection-fold oqc-inspection-history-card">{tab.content}</div>
              ),
            })),
          ]}
        />
      )}
    </>
  );
};

/**
 * 생략 건 머리 격자 표 — IQC · PQC · OQC 상세와 같은 모양(사용자 지시 2026-12-06 「검사 조회·판정 상세를 입고 관리 상세처럼」).
 * 품목코드 · 품목명 / LOT 번호(여러 개면 한 줄 전체) / 의뢰번호 · 검사별 칸 / 검사 기준 + [기준 조회] 한 줄. 종전에는 품목 상자와
 * 「LOT 정보」 상자 두 개였다.
 */
const SkippedCards = (props: SkippedOverviewProps) => (
  <DetailHead
    label={t.target.heading}
    className="parts-iqc-skipped"
    cells={[
      {
        key: 'itemCode',
        label: props.itemLabels.code,
        value: props.itemParts?.code ?? '-',
        code: true,
      },
      {
        key: 'itemName',
        label: props.itemLabels.name,
        value: props.itemParts?.name ?? '-',
        size: 'wide',
      },
      { key: 'lotNo', label: t.lot.lotNo, value: props.lotNo, size: 'row' },
      { key: 'requestNo', label: t.skipped.requestNo, value: props.requestNo },
      ...props.lotFacts.map((fact) => ({ key: fact.key, label: fact.label, value: fact.value })),
      {
        key: 'plan',
        label: t.target.plan,
        size: 'row',
        valueClassName: 'detail-head-action',
        value: (
          <>
            <span>{props.planCode}</span>
            {props.planAction}
          </>
        ),
      },
    ]}
  />
);
