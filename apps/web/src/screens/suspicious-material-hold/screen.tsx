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
          <section className="pane suspicious-material-hold-card" aria-label={t.card.title}>
            <div className="suspicious-material-hold-card-head">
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
                <SuspiciousMaterialHoldImpact selection={lotsReady} />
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
