import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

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
  blockersOfConflict,
  completeFailureOf,
  directCodeOf,
  isAlreadyCompleted,
  isCompletable,
  lookupFailureOf,
  serverMessageOf,
  type Completion,
  type CompletionResult,
} from './model';
import { AlreadyView, ResultView } from './outcome-views';
import {
  openedShipmentRequestKey,
  useCompleteShipment,
  useLookupShipmentRequest,
  useOpenedShipmentRequest,
} from './queries';
import { SearchDialog, WaitingRequests } from './search-dialog';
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

export const PopShipmentCompleteScreen = () => {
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
  const [failure, setFailure] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const lastVia = useRef<Via>('scan');

  const queryClient = useQueryClient();
  const lookup = useLookupShipmentRequest();
  const complete = useCompleteShipment();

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
    if (lookup.isPending || complete.isPending) return;
    setNotice(null);
    if (!keepFailure) setFailure(null);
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
                : t.scan.failed;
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

  const sending = useRef(false);

  const runComplete = (): void => {
    if (confirm === null || workerNo === null || !canComplete || complete.isPending) return;
    if (sending.current) return;
    sending.current = true;
    setFailure(null);
    complete.mutate(
      { completion: confirm.completion, workerNo },
      {
        onSettled: () => {
          sending.current = false;
        },
        onSuccess: (result) => {
          complete.resetKey();
          setNotice(null);
          setView({ kind: 'done', result });
        },
        onError: (error) => {
          const apiError = toApiError(error);
          const reason = completeFailureOf(apiError);
          const message = serverMessageOf(apiError);
          const withMessage = (base: string): string =>
            message === null || message === base ? base : t.failure.withMessage(base, message);
          if (reason === 'network' || reason === 'other') {
            setFailure(reason === 'network' ? t.failure.network : withMessage(t.failure.other));
            return;
          }
          complete.resetKey();
          const blockers = reason === 'blocked' ? blockersOfConflict(apiError) : null;
          if (blockers !== null) {
            setFailure(t.failure.blocked);
            setView({ ...confirm, completion: { ...confirm.completion, blockers } });
            return;
          }
          if (reason === 'blocked') setFailure(t.failure.blocked);
          if (reason === 'changed') setFailure(withMessage(t.failure.changed));
          open(confirm.completion.code, confirm.via, true, (reread) => {
            if (reason === 'alreadyCompleted' && !isAlreadyCompleted(reread)) {
              setFailure(withMessage(t.failure.alreadyNotDone));
            }
          });
        },
      },
    );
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
