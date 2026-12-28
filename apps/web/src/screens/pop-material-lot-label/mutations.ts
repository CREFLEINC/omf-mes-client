import type {
  ApiClient,
  ApiError,
  MaterialLotBatchCreate,
  MaterialLotBatchCreated,
  MaterialLotVoidResult,
} from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import {
  createMaterialLotLabelIssue as createIssue,
  drawMaterialLotLabel as buildLabel,
  printMaterialLotLabel,
  reportMaterialLotLabelPrint as reportPrint,
  type IssueView,
} from '../../patterns/material-lot-label-print';
import { readLabelPaper } from '../../patterns/label/label-paper';
import { LabelOverflowError } from '../../patterns/label/sheet';
import { renditionShell } from '../../patterns/pop-print';
import { runRequest, toApiError } from '../../patterns/request';

import { toIssueFailure } from './failure';
import type { IssueUnit } from './issue-unit';
import { lookupMaterialLot, materialLotKeys } from '../../patterns/material-lot-precreate';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';

import type { LabelLot } from './types';

type Client = ApiClient['client'];

export type IssueStep = 'issue' | 'render' | 'print' | 'report';

export interface IssueRunResult {
  lotId: number;
  isPrinted: boolean;
  failedAt: IssueStep | null;
  hasPrintedLabel: boolean;
  issue: IssueView | null;
  error: ApiError | null;
  labelOverflow?: boolean;
}

export interface IssueCommand {
  lot: LabelLot;
  printerName: string | null;
  reissueReasonCode: string | null;
  verifyUnissued?: boolean;
  plantId?: number;
  shellPrinterName?: string | null;
}

interface IssueKeys {
  issue: Map<number, { key: string; signature: string }>;
}

interface IssueDeps {
  client: Client;
  workerNo: string;
  keys: IssueKeys;
  onStep: (step: IssueStep) => void;
}

export const PRINT_CHUNK = 10;

interface PreparedLabel {
  command: IssueCommand;
  issue: IssueView;
  bytes: Uint8Array;
}

const prepareLabel = async (
  deps: IssueDeps,
  command: IssueCommand,
): Promise<PreparedLabel | IssueRunResult> => {
  const { client, workerNo, keys, onStep } = deps;
  const { lot, printerName, reissueReasonCode } = command;
  const lotId = lot.lotId;
  let at: IssueStep = 'issue';
  let issue: IssueView | null = null;

  try {
    const paper = await readLabelPaper(command.shellPrinterName);

    at = 'render';
    onStep('render');
    buildLabel(
      {
        lot,
        issue: {
          documentIssueLogId: 0,
          issueSeq: (lot.lastIssue?.issueSeq ?? 0) + 1,
          lotNo: null,
          printOutcome: 'PENDING',
        },
      },
      paper,
    );

    at = 'issue';
    onStep('issue');
    const signature = `${String(lotId)}|${printerName ?? ''}|${reissueReasonCode ?? ''}`;
    const held = keys.issue.get(lotId);
    const issueKey = held?.signature === signature ? held.key : createIdempotencyKey();
    keys.issue.set(lotId, { key: issueKey, signature });

    issue = await createIssue(
      client,
      { lotId, printerName, reissueReasonCode },
      workerNo,
      issueKey,
    );
    keys.issue.delete(lotId);

    at = 'render';
    onStep('render');
    const bytes = buildLabel({ lot, issue }, paper);

    return { command, issue, bytes };
  } catch (cause) {
    const labelOverflow = cause instanceof LabelOverflowError;

    if (issue !== null && at === 'render') {
      const reason = cause instanceof Error ? cause.message : '라벨을 짜지 못했습니다.';

      await reportPrint(client, issue.documentIssueLogId, reason, workerNo).catch(() => undefined);
    }

    return {
      lotId,
      isPrinted: false,
      failedAt: at,
      hasPrintedLabel: false,
      issue,
      error: toApiError(cause),
      ...(labelOverflow ? { labelOverflow: true } : {}),
    };
  }
};

const isPrepared = (value: PreparedLabel | IssueRunResult): value is PreparedLabel =>
  'bytes' in value;

const concatLabels = (parts: readonly Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let offset = 0;

  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }

  return out;
};

const printChunk = async (
  deps: IssueDeps,
  prepared: readonly PreparedLabel[],
): Promise<{ failureReason: string | null; done: Promise<IssueRunResult[]> }> => {
  const { client, workerNo, onStep } = deps;
  const first = prepared[0];

  if (first === undefined) return { failureReason: null, done: Promise.resolve([]) };

  onStep('print');
  const label = `lots-${String(first.issue.documentIssueLogId)}-x${String(prepared.length)}`;
  const bytes = concatLabels(prepared.map((each) => each.bytes));
  const failureReason = await printMaterialLotLabel(
    renditionShell(),
    bytes,
    label,
    first.command.shellPrinterName,
  );
  const isPrinted = failureReason === null;

  onStep('report');
  const done = Promise.all(
    prepared.map(({ command, issue }) =>
      reportPrint(client, issue.documentIssueLogId, failureReason, workerNo).then(
        (): IssueRunResult => ({
          lotId: command.lot.lotId,
          isPrinted,
          failedAt: isPrinted ? null : 'print',
          hasPrintedLabel: isPrinted,
          issue,
          error: null,
        }),
        (cause: unknown): IssueRunResult => ({
          lotId: command.lot.lotId,
          isPrinted: false,
          failedAt: 'report',
          hasPrintedLabel: isPrinted,
          issue,
          error: toApiError(cause),
        }),
      ),
    ),
  );

  return { failureReason, done };
};

export const stopsBatch = (result: IssueRunResult): boolean => {
  const failure = toIssueFailure(result);

  return failure === 'printFailed' || failure === 'issueForbidden';
};

export interface IssueRunOptions {
  workerNo: string | null;
}

export interface BatchIssueHandle {
  run: (commands: readonly IssueCommand[], every?: IssueUnit) => void;
  resume: () => void;
  stop: () => void;
  reset: () => void;
  isRunning: boolean;
  isStopping: boolean;
  currentLotId: number | null;
  step: IssueStep | null;
  order: readonly number[];
  results: ReadonlyMap<number, IssueRunResult>;
  skipped: ReadonlySet<number>;
  notRun: ReadonlySet<number>;
  remaining: number;
  nextCount: number;
}

interface LaterQueue {
  commands: IssueCommand[];
  every: IssueUnit;
}

const NO_LATER: LaterQueue = { commands: [], every: null };

const without = <T>(set: ReadonlySet<T>, drop: readonly T[]): Set<T> => {
  const next = new Set(set);

  for (const value of drop) next.delete(value);

  return next;
};

export const useBatchIssue = ({ workerNo }: IssueRunOptions): BatchIssueHandle => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const stopRequested = useRef(false);
  const keys = useRef<IssueKeys>({ issue: new Map() });

  const [isRunning, setIsRunning] = useState(false);
  useHoldWarehouse('running', isRunning);
  const [isStopping, setIsStopping] = useState(false);
  const [currentLotId, setCurrentLotId] = useState<number | null>(null);
  const [step, setStep] = useState<IssueStep | null>(null);
  const [order, setOrder] = useState<readonly number[]>([]);
  const [results, setResults] = useState<ReadonlyMap<number, IssueRunResult>>(new Map());
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set());
  const [notRun, setNotRun] = useState<ReadonlySet<number>>(new Set());
  const later = useRef<LaterQueue>(NO_LATER);
  const [laterCount, setLaterCount] = useState({ remaining: 0, next: 0 });

  const holdLater = useCallback((queue: LaterQueue) => {
    later.current = queue;
    setLaterCount({
      remaining: queue.commands.length,
      next: Math.min(queue.every ?? queue.commands.length, queue.commands.length),
    });
  }, []);

  const dropLater = useCallback((): number[] => {
    const ids = later.current.commands.map((command) => command.lot.lotId);

    holdLater(NO_LATER);

    return ids;
  }, [holdLater]);

  const run = useCallback(
    (commands: readonly IssueCommand[], every: IssueUnit = null) => {
      if (workerNo === null || commands.length === 0) return;
      if (running.current) return;

      running.current = true;
      stopRequested.current = false;
      setIsRunning(true);
      setIsStopping(false);

      const now = every === null ? [...commands] : commands.slice(0, every);
      holdLater({ commands: every === null ? [] : commands.slice(every), every });

      const ids = commands.map((command) => command.lot.lotId);

      setOrder((previous) => [...previous, ...ids.filter((id) => !previous.includes(id))]);
      setResults((previous) => {
        const next = new Map(previous);

        for (const id of ids) next.delete(id);

        return next;
      });
      setSkipped((previous) => without(previous, ids));
      setNotRun((previous) => without(previous, ids));

      const execute = async (): Promise<void> => {
        const deps: IssueDeps = {
          client,
          workerNo,
          keys: keys.current,
          onStep: setStep,
        };

        try {
          const queue = await verifyCommands(client, now, (gone) => {
            setSkipped((previous) => new Set([...previous, ...gone]));
          });
          let halted = false;
          const reporting: Promise<void>[] = [];
          const record = (result: IssueRunResult): void => {
            setResults((previous) => new Map(previous).set(result.lotId, result));
          };
          const haltFrom = (index: number): void => {
            const rest = queue.slice(index).map((left) => left.lot.lotId);
            const dropped = dropLater();

            setNotRun((previous) => new Set([...previous, ...rest, ...dropped]));
            halted = true;
          };

          for (let start = 0; start < queue.length && !halted; start += PRINT_CHUNK) {
            const chunk = queue.slice(start, start + PRINT_CHUNK);
            const prepared: PreparedLabel[] = [];

            for (const [offset, command] of chunk.entries()) {
              if (stopRequested.current) {
                haltFrom(start + offset);
                break;
              }

              setCurrentLotId(command.lot.lotId);
              const outcome = await prepareLabel(deps, command);

              if (isPrepared(outcome)) {
                prepared.push(outcome);
                continue;
              }

              record(outcome);
              if (stopsBatch(outcome)) {
                haltFrom(start + offset + 1);
                break;
              }
            }

            const printed = await printChunk(deps, prepared);

            reporting.push(
              printed.done.then((results) => {
                for (const result of results) record(result);
              }),
            );

            if (printed.failureReason !== null && !halted) haltFrom(start + chunk.length);
          }

          if (!halted && stopRequested.current) {
            const dropped = dropLater();

            setNotRun((previous) => new Set([...previous, ...dropped]));
          }

          await Promise.all(reporting);
        } finally {
          running.current = false;
          stopRequested.current = false;
          setIsRunning(false);
          setIsStopping(false);
          setCurrentLotId(null);
          setStep(null);
          await queryClient.invalidateQueries({ queryKey: materialLotKeys.all });
        }
      };

      void execute();
    },
    [client, queryClient, workerNo, holdLater, dropLater],
  );

  const resume = useCallback(() => {
    const { commands, every } = later.current;

    run(commands, every);
  }, [run]);

  const stop = useCallback(() => {
    if (running.current) {
      stopRequested.current = true;
      setIsStopping(true);

      return;
    }

    const dropped = dropLater();

    if (dropped.length > 0) setNotRun((previous) => new Set([...previous, ...dropped]));
  }, [dropLater]);

  const reset = useCallback(() => {
    if (running.current) return;

    holdLater(NO_LATER);
    setOrder([]);
    setResults(new Map());
    setSkipped(new Set());
    setNotRun(new Set());
  }, [holdLater]);

  return {
    run,
    resume,
    stop,
    reset,
    isRunning,
    isStopping,
    currentLotId,
    step,
    order,
    results,
    skipped,
    notRun,
    remaining: laterCount.remaining,
    nextCount: laterCount.next,
  };
};

const verifyCommands = async (
  client: Client,
  commands: readonly IssueCommand[],
  onGone: (lotIds: number[]) => void,
): Promise<IssueCommand[]> => {
  const plantId = commands.find((command) => command.verifyUnissued === true)?.plantId;

  if (plantId === undefined) return [...commands];

  const unissued = new Map<number, boolean>();
  const targets = commands.filter((command) => command.verifyUnissued === true);

  try {
    for (let start = 0; start < targets.length; start += VERIFY_CHUNK) {
      const chunk = targets.slice(start, start + VERIFY_CHUNK);
      const found = await Promise.all(
        chunk.map((command) => lookupMaterialLot(client, plantId, command.lot.lotNo)),
      );

      chunk.forEach((command, index) => {
        unissued.set(command.lot.lotId, found[index]?.tab === 'UNPRINTED');
      });
    }
  } catch {
    return [...commands];
  }

  const queue: IssueCommand[] = [];
  const gone: number[] = [];

  for (const command of commands) {
    if (command.verifyUnissued === true && unissued.get(command.lot.lotId) !== true) {
      gone.push(command.lot.lotId);
    } else {
      queue.push(command);
    }
  }

  if (gone.length > 0) onGone(gone);

  return queue;
};

const VERIFY_CHUNK = 10;

export const createMaterialLotBatch = async (
  client: Client,
  body: MaterialLotBatchCreate,
  workerNo: string,
  idempotencyKey: string,
): Promise<MaterialLotBatchCreated> =>
  runRequest(() =>
    client.POST('/logistics/material-lot-batches', {
      params: { header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo } },
      body,
    }),
  );

export const voidMaterialLots = async (
  client: Client,
  lotIds: readonly number[],
  workerNo: string,
): Promise<MaterialLotVoidResult> =>
  runRequest(() =>
    client.POST('/trace/lots:void', {
      params: { header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': workerNo } },
      body: { lotIds: [...lotIds] },
    }),
  );
