import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { scanFailureText } from '../../patterns/pop-scan-timeout';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  PuActionBar,
  PuButton,
  PuNote,
  PuScanField,
  PuScreen,
  PuStack,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { toApiError } from '../../patterns/request';
import { useWorkerSession } from '../../patterns/worker-session';
import { ConfirmView } from './confirm-view';
import {
  directCodeOf,
  isAlreadyCompleted,
  isCompletable,
  lookupFailureOf,
  type Completion,
  type CompletionResult,
} from './model';
import { AlreadyView, ResultView } from './outcome-views';
import {
  openedShipmentRequestKey,
  useLookupShipmentRequest,
  useOpenedShipmentRequest,
} from './queries';
import { SearchDialog, WaitingRequests } from './search-dialog';
import { useCompleteRun } from './use-complete-run';
import './uniform.css';

const t = messages.popShipmentComplete;

type Via = 'scan' | 'search' | 'direct';

type View =
  | { kind: 'idle' }
  | { kind: 'confirm'; completion: Completion; via: Via }
  | { kind: 'already'; completion: Completion }
  | { kind: 'done'; result: CompletionResult };

interface ScanNotice {
  tone: 'error' | 'warning';
  text: string;
  detail?: string;
}

export const TouchShipmentComplete = () => {
  const titleId = useId();
  const inputId = useId();
  const identity = usePopIdentity();
  const workerSession = useWorkerSession();
  const workerNo = identity.workerNo?.trim() || workerSession?.worker.workerNo?.trim() || null;
  const workerLabel =
    workerNo !== null &&
    workerSession?.worker.workerNo === workerNo &&
    workerSession.worker.workerName
      ? `${workerSession.worker.workerName} (${workerNo})`
      : workerNo;

  const [view, setView] = useState<View>({ kind: 'idle' });
  const [notice, setNotice] = useState<ScanNotice | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const lastVia = useRef<Via>('scan');

  const queryClient = useQueryClient();
  const lookup = useLookupShipmentRequest();
  const complete = useCompleteRun({
    onDone: (result) => {
      setNotice(null);
      setView({ kind: 'done', result });
    },
    onBlocked: (completion, blockers) => {
      setView({
        kind: 'confirm',
        completion: { ...completion, blockers },
        via: lastVia.current,
      });
    },
    reread: (completion, onRead) => {
      open(completion.code, lastVia.current, true, onRead);
    },
  });
  const { failure } = complete;

  const show = (completion: Completion, via: Via): void => {
    lastVia.current = via;
    setView(
      isAlreadyCompleted(completion)
        ? { kind: 'already', completion }
        : { kind: 'confirm', completion, via },
    );
  };

  const shownRequestNo =
    view.kind === 'confirm' || view.kind === 'already'
      ? view.completion.shipmentRequestNo
      : view.kind === 'done'
        ? view.result.completion.shipmentRequestNo
        : null;

  const open = (
    code: string,
    via: Via,
    keepFailure = false,
    onOpened?: (completion: Completion) => void,
    typed?: string,
  ): void => {
    if (complete.isPending || (keepFailure && lookup.isPending)) return;
    setNotice(null);
    if (!keepFailure) complete.clearFailure();
    lookup.mutate(code, {
      onSuccess: (completion) => {
        complete.resetKey();
        queryClient.setQueryData(openedShipmentRequestKey(completion.code), completion);
        show(completion, via);
        onOpened?.(completion);
      },
      onError: (error) => {
        const reason = lookupFailureOf(toApiError(error));

        if (reason === 'otherBusinessUnit') {
          setNotice({
            tone: 'error',
            text: t.bu012.otherBusinessUnit,
            detail: t.bu012.otherBusinessUnitDetail,
          });
          return;
        }

        const text =
          via === 'direct' && reason !== 'failed'
            ? t.scan.directNotFound(typed ?? code)
            : reason === 'notCode'
              ? t.scan.notCode(code)
              : reason === 'notFound'
                ? t.scan.notFound(code)
                : scanFailureText(error, t.scan.failed);
        setNotice({
          tone: 'error',
          text,
          ...(shownRequestNo === null ? {} : { detail: t.scan.previousStill(shownRequestNo) }),
        });
      },
    });
  };

  const send = (raw: string): void => {
    const code = raw.trim();
    if (code === '') return;
    setDraft('');
    open(code, 'scan');
    inputRef.current?.focus();
  };

  const sendDirect = (entered: string): void => {
    const typed = entered.trim();
    if (typed === '') return;
    setDraft('');
    open(directCodeOf(typed), 'direct', false, undefined, typed);
    inputRef.current?.focus();
  };

  const [searchParams, setSearchParams] = useSearchParams();
  const passedNo = useRef(searchParams.get('no')?.trim() ?? '');
  useEffect(() => {
    const no = passedNo.current;
    if (no === '') return;
    passedNo.current = '';
    setSearchParams({}, { replace: true });
    open(directCodeOf(no), 'direct', false, undefined, no);
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 들어올 때 받은 요청서 번호로 한 번만 연다. */
  }, []);

  const openedCode =
    view.kind === 'confirm' || view.kind === 'already' ? view.completion.code : null;
  const opened = useOpenedShipmentRequest(openedCode);
  useEffect(() => {
    const fresh = opened.data;
    if (fresh === undefined) return;
    setView((current) => {
      if (
        (current.kind !== 'confirm' && current.kind !== 'already') ||
        current.completion.code !== fresh.code ||
        current.completion === fresh
      )
        return current;
      if (isAlreadyCompleted(fresh)) return { kind: 'already', completion: fresh };
      return {
        kind: 'confirm',
        completion: fresh,
        via: current.kind === 'confirm' ? current.via : lastVia.current,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 새로 받은 때만 바꾼다(409 가 그린 사유를 덮지 않게)
  }, [opened.dataUpdatedAt]);
  useEffect(() => {
    if (opened.errorUpdatedAt === 0 || shownRequestNo === null) return;
    setNotice({ tone: 'error', text: t.scan.failed, detail: t.scan.previousStill(shownRequestNo) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 실패한 때만 알린다
  }, [opened.errorUpdatedAt]);

  useEffect(() => {
    if (!lookup.isPending && !complete.isPending && !isSearching) inputRef.current?.focus();
  }, [lookup.isPending, complete.isPending, isSearching]);

  const confirm = view.kind === 'confirm' ? view : null;
  const canComplete =
    confirm !== null && isCompletable(confirm.completion) && workerNo !== null && !lookup.isPending;

  const runComplete = (): void => {
    if (confirm === null || workerNo === null || !canComplete) return;
    complete.run(confirm.completion, workerNo);
  };

  const isOpened = view.kind !== 'idle';

  const actionBar = (
    <PuActionBar label={t.bar.label}>
      <PuButton
        variant="primary"
        disabled={!canComplete || complete.isPending}
        onClick={runComplete}
      >
        {complete.isPending ? t.bar.completing : t.bar.complete}
      </PuButton>
    </PuActionBar>
  );

  return (
    <main className="pop-ui pu-wh" aria-labelledby={titleId}>
      <h1 id={titleId} className="psc-title">
        {t.title}
      </h1>

      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen actionBar={actionBar}>
        <PuStack fill>
          <div className="psc-top" role="group" aria-label={t.scan.label}>
            <PuScanField
              bare
              label={t.scan.label}
              inputRef={inputRef}
              value={draft}
              done={isOpened}
              pendingText={lookup.isPending ? messages.popUniform.scan.checking : undefined}
              disabled={complete.isPending}
              error={
                notice === null ? undefined : (
                  <>
                    <span>{notice.text}</span>
                    {notice.detail !== undefined && <span> {notice.detail}</span>}
                  </>
                )
              }
              manual={{ label: t.scan.manualLabel }}
              onChange={setDraft}
              onSubmit={send}
              onManualSubmit={sendDirect}
            />
            <PuButton
              className="psc-search-btn"
              icon="search"
              onClick={() => {
                setIsSearching(true);
              }}
            >
              {t.scan.search}
            </PuButton>
          </div>
          <div className="psc-content">
            {lookup.isPending && <PuNote live>{t.scan.looking}</PuNote>}
            {failure !== null && <PuNote tone="bad">{failure}</PuNote>}
            {view.kind === 'idle' && failure === null && (
              <WaitingRequests
                onPick={(code) => {
                  open(code, 'search');
                }}
              />
            )}
            {view.kind === 'confirm' && (
              <ConfirmView key={view.completion.code} completion={view.completion} />
            )}
            {view.kind === 'already' && <AlreadyView completion={view.completion} />}
            {view.kind === 'done' && <ResultView result={view.result} workerNo={workerLabel} />}
          </div>
        </PuStack>
      </PuScreen>

      {isSearching && (
        <SearchDialog
          onClose={() => setIsSearching(false)}
          onPick={(code) => {
            setIsSearching(false);
            open(code, 'search');
          }}
        />
      )}
    </main>
  );
};
