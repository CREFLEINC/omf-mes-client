import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { soleProcessIdOf } from './pop-identity';
import type { TerminalProcessRow } from './pop-registration';
import { runRequest, toApiError } from './request';
import { serverReasonOf } from './server-reason';
import { localName } from './master-name';

type TerminalProcess = components['schemas']['TerminalProcess'];
type WorkOrder = components['schemas']['WorkOrder'];

export type PopGateFlag =
  | 'canStartWork'
  | 'canCompleteWork'
  | 'canInputMaterial'
  | 'canInputResult'
  | 'canPrintLabel'
  | 'canCloseWorkOrder';

export type PopGateVerdict = 'allowed' | 'denied' | 'unavailable' | 'unidentified' | 'checking';

export interface PopProcessGate {
  verdict: PopGateVerdict;
  processName: string | null;
  retry: () => void;
}

export const popGateProcessId = (
  workOrderProcessId: number | null | undefined,
  processes: readonly TerminalProcessRow[] | null,
): number | null => workOrderProcessId ?? soleProcessIdOf(processes);

export const popProcessGateKeys = {
  terminal: (terminalId: number) => ['pop-terminal-processes', terminalId] as const,
};

export interface PopProcessGateInput {
  terminalId: number | null;
  processId: number | null;
  workOrder?: Partial<PopWorkOrderProcess>;
  flag: PopGateFlag;
}

export const usePopProcessGate = ({
  terminalId,
  processId,
  workOrder,
  flag,
}: PopProcessGateInput): PopProcessGate => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: popProcessGateKeys.terminal(terminalId ?? 0),
    enabled: terminalId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      if (terminalId === null) throw new Error('단말을 모르면 기능 구성을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}/processes', {
          params: { path: { terminalId } },
        }),
      );

      return data.items as TerminalProcess[];
    },
  });

  const row =
    processId === null ? undefined : query.data?.find((item) => item.processId === processId);

  const verdict = ((): PopGateVerdict => {
    if (terminalId === null) return 'unidentified';
    if (processId === null) {
      if (workOrder?.isPending === true) return 'checking';
      if (workOrder?.isError === true && (workOrder.failureReason ?? null) === null) {
        return 'unavailable';
      }

      return 'unidentified';
    }
    if (query.isError) return 'unavailable';
    if (query.isPending) return 'checking';

    return row?.[flag] === true ? 'allowed' : 'denied';
  })();

  return {
    verdict,
    processName: localName(row?.processName, row?.processNameVi) ?? workOrder?.processName ?? null,
    retry: () => {
      void query.refetch();
      workOrder?.refetch?.();
    },
  };
};

export const popGateDeniedText = (gate: Pick<PopProcessGate, 'processName'>, flag: PopGateFlag) => {
  const t = messages.popChrome.processGate;
  const feature = messages.terminalProcessMap.flags[flag];
  const menuPath = messages.terminalProcessMap.menuPath;

  return gate.processName === null
    ? t.deniedUnknownProcess(feature, menuPath)
    : t.denied(gate.processName, feature, menuPath);
};

export const popWorkOrderKeys = {
  detail: (workOrderId: number) => ['pop-work-order', workOrderId] as const,
};

export const usePopWorkOrder = (workOrderId: number | null, refetchIntervalMs?: number) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popWorkOrderKeys.detail(workOrderId ?? 0),
    enabled: workOrderId !== null,
    ...(refetchIntervalMs === undefined ? {} : { refetchInterval: refetchIntervalMs }),
    queryFn: async (): Promise<WorkOrder> => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 상세를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId } },
        }),
      );
    },
  });
};

export interface PopWorkOrderProcess {
  processId: number | null;
  processName: string | null;
  isPending: boolean;
  isError: boolean;
  failureReason: string | null;
  refetch: () => void;
}

export const usePopWorkOrderProcess = (workOrderId: number | null): PopWorkOrderProcess => {
  const query = usePopWorkOrder(workOrderId);
  const error = query.isError ? toApiError(query.error) : null;
  const isUnauthorized = error?.kind === 'http' && error.status === 401;

  return {
    processId: query.data?.processId ?? null,
    processName: localName(query.data?.processName, query.data?.processNameVi) ?? null,
    isPending: workOrderId !== null && query.isPending,
    isError: query.isError,
    failureReason: error !== null && isUnauthorized ? (serverReasonOf(error) ?? '') : null,
    refetch: () => {
      void query.refetch();
    },
  };
};

const WORK_ORDER_STATE_REASON =
  /^이 W\/O 는 (취소됐습니다|마감됐습니다|완료됐습니다|배포 전입니다)/;

export const isWorkOrderStateReason = (reason: string | null): reason is string =>
  reason !== null && WORK_ORDER_STATE_REASON.test(reason.trim());

export const popGateUnidentifiedText = (screenText: string, failureReason: string | null) => {
  if (isWorkOrderStateReason(failureReason)) return failureReason.trim();
  const t = messages.popChrome.processGate;
  const parts = [screenText, t.checkMapping(messages.terminalProcessMap.menuPath)];
  if (failureReason !== null && failureReason !== '') parts.push(t.serverReason(failureReason));

  return parts.join(' ');
};
