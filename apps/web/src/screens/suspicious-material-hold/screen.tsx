import { Breadcrumb, Chip, EmptyState, Icon, PageHeader, Tabs } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { usePageHub } from '../../patterns/page-hub';
import type { SelectedLotSnapshot } from './candidate-model';
import { SuspiciousMaterialCandidatePane } from './candidate-pane';
import { SuspiciousMaterialHoldExecution } from './hold-execution';
import {
  type HoldInputLot,
  SuspiciousMaterialHoldBand,
  SuspiciousMaterialHoldImpact,
  SuspiciousMaterialHoldInputPane,
} from './hold-input-pane';
import { AffectedProductionLotsSection, MaterialDefectPane } from './material-defect-pane';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import { useAffectedProductionLots } from '../material-defect/queries';

type Body = components['schemas']['LotHoldCreate'];
const t = messages.suspiciousMaterialHold;
const SUSPICIOUS_MATERIAL_TARGET_LOT_STATUS_CODE = 'INSPECTION_PENDING';

type HoldTab = 'hold' | 'defect' | 'affected';

/** 탭 이름 옆 건수 — 흐린 숫자(검사 조회·판정 상세 탭과 같다). */
const TabCount = ({ count }: { count: number }) => (
  <span className="suspicious-material-hold-tab-count">{count}</span>
);

interface SuspiciousMaterialHoldFlowProps {
  targetLotStatusCode: string | null;
}

export const SuspiciousMaterialHoldFlow = ({
  targetLotStatusCode,
}: SuspiciousMaterialHoldFlowProps) => {
  const queryClient = useQueryClient();
  const [selection, setSelection] = useState<SelectedLotSnapshot[]>([]);
  const [body, setBody] = useState<Body | null>(null);
  const [pinned, setPinned] = useState(false);
  const [candidateReady, setCandidateReady] = useState(false);
  const [notices, setNotices] = useState<string[]>([]);
  const inputSelection = useMemo<HoldInputLot[]>(
    () =>
      selection.map((lot) => ({
        ...lot,
        locationLabel: lot.locationLabel ?? null,
        uomLabel: lot.uomLabel ?? null,
      })),
    [selection],
  );
  const changePinned = useCallback(
    (next: boolean): void => {
      if (next) void queryClient.cancelQueries({ queryKey: ['suspicious-material-hold'] });
      setPinned(next);
    },
    [queryClient],
  );
  const [tab, setTab] = useState<HoldTab>('hold');
  const [defectPending, setDefectPending] = useState(0);
  const lotsReady = candidateReady ? inputSelection : [];
  /* 연관 생산 LOT 탭은 LOT 하나일 때만 — 여러 건이 되면 보류 탭으로 돌아간다. */
  const singleLotId =
    candidateReady && selection.length === 1 ? (selection[0]?.lotId ?? null) : null;
  const affected = useAffectedProductionLots(singleLotId);
  const affectedCount = singleLotId === null ? undefined : affected.data?.items.length;
  const shownTab: HoldTab = tab === 'affected' && selection.length !== 1 ? 'hold' : tab;
  const clear = (): void => {
    setSelection([]);
    setBody(null);
  };

  return (
    <div className="suspicious-material-hold-workspace">
      <SuspiciousMaterialCandidatePane
        isLocked={pinned}
        selection={selection}
        onSelectionChange={setSelection}
        onAvailabilityChange={setCandidateReady}
        detail={
          /*
           * 오른쪽 한 카드 「의심자재 보류 등록」 — 보류 입력 · [보류 등록] · 자재 불량 기록 · 영향 생산 LOT 을 가는 선으로
           * 가른 구획으로(사용자 시안 2026-11-02). 고르기 전에는 안내만.
           */
          <section className="pane suspicious-material-hold-card" aria-label={t.card.title}>
            {/*
             * 제목 줄 — 제목 바로 오른쪽에 고른 건수, 줄 오른쪽 끝에 등록을 막는 까닭 알약(사용자 2026-11-02).
             * 고른 건수는 목록 위가 아니라 여기 한 곳에만 둔다.
             */}
            <div className="suspicious-material-hold-card-head">
              {/* 고르기 전에는 제목 없이 안내만 — 고르면 제목과 입력이 선다(omf-all-around#228). */}
              {selection.length > 0 && <h2 className="pane-title">{t.card.title}</h2>}
              {selection.length > 0 && (
                <Chip size="sm" role="status">
                  {messages.suspiciousMaterialHold.candidate.values.selected(selection.length)}
                </Chip>
              )}
              {selection.length > 0 && notices.length > 0 && (
                <div className="suspicious-material-hold-card-notes">
                  {notices.map((notice) => (
                    <p
                      key={notice}
                      className="iqc-inspection-action-note"
                      data-tone="info"
                      title={notice}
                    >
                      <Icon name="info" size={14} aria-hidden />
                      <span className="iqc-inspection-action-note-text">{notice}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
            {selection.length === 0 ? (
              <EmptyState
                size="sm"
                icon={<PaneEmptyIcon name="layers" />}
                title={messages.lotStatusHistory.detail.pick}
                description={messages.lotStatusHistory.detail.pickHint}
              />
            ) : (
              <>
                {/* 고른 LOT 표 — 탭 위에 한 번(사용자 결정 2026-12-08 안 B). */}
                <SuspiciousMaterialHoldImpact selection={lotsReady} />
                {/*
                 * 탭 — 보류 · 불량 기록 · 연관 생산 LOT(LOT 하나일 때만). 탭마다 등록 단추가 하나라 무엇을 등록하는지 헷갈리지 않는다.
                 * 숨은 탭도 그려 둬서 탭을 오가도 넣던 값이 남는다.
                 */}
                <Tabs
                  className="suspicious-material-hold-tabs"
                  size="md"
                  aria-label={t.card.title}
                  value={shownTab}
                  onChange={(next) => setTab(next as HoldTab)}
                  items={[
                    {
                      value: 'hold',
                      label: t.tabs.hold,
                      content: (
                        <div className="suspicious-material-hold-tab-body">
                          <SuspiciousMaterialHoldBand count={selection.length} />
                          <SuspiciousMaterialHoldInputPane
                            selection={lotsReady}
                            targetLotStatusCode={targetLotStatusCode}
                            isLocked={pinned}
                            onBodyChange={setBody}
                            onNoticesChange={setNotices}
                          />
                          <SuspiciousMaterialHoldExecution
                            body={body}
                            selected={selection}
                            onConfirmationChange={changePinned}
                            onApplied={clear}
                            onReload={clear}
                          />
                        </div>
                      ),
                    },
                    {
                      value: 'defect',
                      label: t.tabs.defect,
                      ...(defectPending > 0 ? { badge: <TabCount count={defectPending} /> } : {}),
                      /* omf-all-around#108 — 고른 LOT 의 자재 불량 기록. */
                      content: (
                        <MaterialDefectPane
                          selection={candidateReady ? selection : []}
                          isLocked={pinned}
                          onPendingChange={setDefectPending}
                        />
                      ),
                    },
                    ...(selection.length === 1
                      ? [
                          {
                            value: 'affected',
                            label: t.tabs.affected,
                            ...(affectedCount === undefined
                              ? {}
                              : { badge: <TabCount count={affectedCount} /> }),
                            content: (
                              <AffectedProductionLotsSection
                                selection={candidateReady ? selection : []}
                              />
                            ),
                          },
                        ]
                      : []),
                  ]}
                />
              </>
            )}
          </section>
        }
      />
    </div>
  );
};

export const SuspiciousMaterialHoldScreen = () => {
  const hub = usePageHub();

  return (
    <div className="screen suspicious-material-hold-screen">
      {/* 탭 묶음 안이면 탭 막대가 화면 이름을 말한다 — 경로·제목을 세우지 않는다(omf-all-around#210). */}
      {hub === null && (
        <PageHeader
          title={t.title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}
      <SuspiciousMaterialHoldFlow
        targetLotStatusCode={SUSPICIOUS_MATERIAL_TARGET_LOT_STATUS_CODE}
      />
    </div>
  );
};
