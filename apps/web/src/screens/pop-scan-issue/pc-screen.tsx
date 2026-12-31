import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { PcChoices, PcSearchField, usePcShortcuts } from '../../patterns/pop-pc';
import { PuScreen } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelHubViews } from '../pop-label-print/hub-views';
import { BeforePane } from './before-pane';
import { IssuedPane } from './issued-pane';
import { useScanIssue } from './use-scan-issue';
import './pc.css';

const t = messages.popScanIssue;

type View = 'before' | 'after';
const VIEWS: readonly View[] = ['before', 'after'];

export const PcScanIssue = ({
  warehouseId,
  workerNo,
}: {
  warehouseId: number;
  workerNo: string | null;
}) => {
  const work = useScanIssue(warehouseId, workerNo);
  const [view, setView] = useState<View>('before');
  const [code, setCode] = useState('');
  const [query, setQuery] = useState('');
  const [issuedId, setIssuedId] = useState<number | null>(null);
  const isLocked = work.isBusy || work.isUnsettled;
  const isBefore = view === 'before';

  const submit = (): void => {
    setCode('');
    void work.scan(code);
  };

  usePcShortcuts({
    F8: work.orders.refetch,
    F9: () => {
      if (isBefore) work.request();
    },
  });

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.view}>
      <h1 className="psi-title">{t.view}</h1>
      <PopWorkerMissingBanner workerNo={workerNo} />
      <PuScreen className="psi-body">
        <div className="psi-cond">
          <LabelHubViews current="scan" isLocked={isLocked} />
          <div className="psi-cell">
            {t.state}
            <PcChoices
              label={t.state}
              value={view}
              options={VIEWS.map((value) => ({ value, text: t.states[value] }))}
              isLocked={isLocked}
              onChange={setView}
            />
          </div>
          {isBefore ? (
            <PcSearchField
              key="scan"
              label={t.scan}
              placeholder={messages.materialPicking.bags.scanPlaceholder}
              value={code}
              isLocked={work.isBusy}
              onChange={setCode}
              onSubmit={submit}
            />
          ) : (
            <PcSearchField
              key="search"
              label={messages.popStockInquiry.search.label}
              placeholder={t.search}
              value={query}
              onChange={setQuery}
              onSubmit={() => undefined}
            />
          )}
        </div>
        {isBefore ? (
          <BeforePane
            work={work}
            onOpenIssued={(goodsIssueId) => {
              setQuery('');
              setIssuedId(goodsIssueId);
              setView('after');
            }}
          />
        ) : (
          <IssuedPane
            warehouseId={warehouseId}
            workerNo={workerNo}
            query={query}
            chosenId={issuedId}
            onChoose={setIssuedId}
          />
        )}
      </PuScreen>
    </main>
  );
};
