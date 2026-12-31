import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';

export type LabelPrintOutcome =
  'printed' | 'printFailed' | 'issueFailed' | 'issueForbidden' | 'notSent';

export interface LabelPrintResult {
  outcome: LabelPrintOutcome;
  message: string | null;
}

export interface LabelPrintOptions {
  printerName: string | null;
  shellPrinterName: string | null;
  reissueReasonCode: string | null;
  canGoOn?: () => Promise<boolean>;
}

export interface LabelPrintRun<Item, Options, Result> {
  run: (items: readonly Item[], options: Options) => Promise<Result[]>;
  isRunning: boolean;
  progress: { done: number; total: number } | null;
}

export const useLabelPrintRun = <
  Item,
  Options extends Pick<LabelPrintOptions, 'canGoOn'>,
  Result extends LabelPrintResult,
>(
  workerNo: string | null,
  {
    queryKey,
    print,
    notSent,
  }: {
    queryKey: QueryKey;
    print: (workerNo: string, item: Item, options: Options) => Promise<Result>;
    notSent: (item: Item) => Result;
  },
): LabelPrintRun<Item, Options, Result> => {
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  useHoldWarehouse('running', isRunning);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const run = async (items: readonly Item[], options: Options): Promise<Result[]> => {
    if (workerNo === null || items.length === 0 || running.current) return [];

    running.current = true;
    setIsRunning(true);

    const results: Result[] = [];
    let halted = false;

    try {
      for (const [index, item] of items.entries()) {
        setProgress({ done: index, total: items.length });

        if (!halted && options.canGoOn !== undefined) halted = !(await options.canGoOn());
        if (halted) {
          results.push(notSent(item));
          continue;
        }

        const result = await print(workerNo, item, options);

        results.push(result);
        halted = result.outcome === 'printFailed' || result.outcome === 'issueForbidden';
      }
    } finally {
      running.current = false;
      setIsRunning(false);
      setProgress(null);
      await queryClient.invalidateQueries({ queryKey });
    }

    return results;
  };

  return { run, isRunning, progress };
};
