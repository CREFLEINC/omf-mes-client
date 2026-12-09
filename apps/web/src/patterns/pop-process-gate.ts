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

/**
 * POP 단말 기능 판정 — **이 단말이 «이 작업지시의 공정»에서 이 기능을 할 수 있는가.**
 *
 * 단말에는 공정이 여럿 매핑될 수 있다(공유계약 F-4). 어느 공정으로 판정할지는 업무가 정하고,
 * 작업지시를 다루는 화면은 그 W/O 의 공정이다. 공정을 싣지 않는 서버면 단말의 유일한 공정으로
 * 판정한다 — 공정이 하나인 단말은 예전과 같게 동작한다.
 *
 * ⛔ 보안 경계가 아니다. 없는 기능의 버튼을 막아 오조작을 줄이는 장치이고 집행은 서버가 한다.
 * ⛔ 조회 실패를 통과로 처리하지 않는다 — 막되 「확인할 수 없다」고 말한다(F-6).
 * ⛔ 플래그는 `=== true` 일 때만 연다. 행이 없거나 필드가 없으면 닫힘이다(계약 「기본은 닫힘」).
 */

export type PopGateFlag =
  | 'canStartWork'
  | 'canCompleteWork'
  | 'canInputMaterial'
  | 'canInputResult'
  | 'canPrintLabel'
  | 'canCloseWorkOrder';

/**
 * | 값 | 뜻 |
 * | --- | --- |
 * | `allowed` | 이 공정에서 그 기능이 켜져 있다 |
 * | `denied` | 꺼져 있거나 그 공정 행이 없다 |
 * | `unavailable` | 매핑을 읽지 못했다 — 다시 시도할 수 있다 |
 * | `unidentified` | 단말이나 판정할 공정을 모른다 |
 * | `checking` | 매핑이나 작업지시를 읽는 중 |
 */
export type PopGateVerdict = 'allowed' | 'denied' | 'unavailable' | 'unidentified' | 'checking';

export interface PopProcessGate {
  verdict: PopGateVerdict;
  /** 판정한 공정의 이름. 막힘 문구에 쓴다. 모르면 null */
  processName: string | null;
  retry: () => void;
}

/** 판정할 공정 — W/O 의 공정, 없으면(옛 서버) 단말의 유일한 공정. */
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
  /**
   * 공정을 정한 작업지시 조회. 읽는 중이면 「모른다」 대신 확인 중이고, 일시적으로 읽지 못했으면
   * 다시 시도할 수 있는 「확인할 수 없음」이다. 이름은 매핑 행에 없을 때 쓴다.
   */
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
    /*
     * 화면에 들어올 때마다 다시 읽는다 — 관리자가 매핑을 켠 직후 단말이 앞서 받은 값으로 계속
     * 막혀 보이지 않게.
     */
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
      /* 단말 권한(401) 거부는 기다려도 풀리지 않는다 — 원인·조치를 말하는 쪽(unidentified)이다. */
      if (workOrder?.isError === true && (workOrder.failureReason ?? null) === null) {
        return 'unavailable';
      }

      return 'unidentified';
    }
    if (query.isError) return 'unavailable';
    /* 조회 중에는 막는다 — 답이 오기 전에 눌린 버튼이 판정을 지나친다. */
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

/** 꺼져 있을 때의 문구 — 어느 공정의 무슨 기능이 꺼졌는지와 어디서 켜는지를 말한다. */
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

/**
 * POP 화면이 판정에 쓰는 작업지시 상세. 한 화면 안에서 같은 W/O 를 두 번 읽지 않게 키를 함께
 * 쓴다 — 유형 표시 등 다른 몫도 이것을 읽는다.
 */
export const usePopWorkOrder = (workOrderId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popWorkOrderKeys.detail(workOrderId ?? 0),
    enabled: workOrderId !== null,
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
  /** 아직 답을 기다리는가. 작업지시가 없으면(묻지 않으면) false */
  isPending: boolean;
  /** 작업지시를 읽지 못했다 */
  isError: boolean;
  /**
   * 읽지 못한 까닭이 단말 권한(401)이면 서버가 준 이유. 기다려서 풀리지 않으므로 「다시 시도」
   * 대신 원인·조치 문구 아래에 덧붙인다. 그 밖의 실패는 null — 다시 시도할 수 있다.
   */
  failureReason: string | null;
  refetch: () => void;
}

/** 판정에 쓸 작업지시의 공정. 공정을 싣지 않는 옛 서버면 null 이고, 판정은 단말의 유일한 공정으로 간다. */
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

/**
 * 서버가 «W/O 상태» 때문에 단말 읽기를 거절한 문구 — 「이 W/O 는 취소됐습니다/마감됐습니다/완료됐습니다/배포
 * 전입니다 — …」(서버 `workOrderOutOfScope`, 피처 017 P-02-03).
 *
 * ⚠ 서버는 이 거절을 「범위 밖」과 같은 401 · `PERMISSION_DENIED` · scope `screen` 으로 보내 구조로는 가를 수 없다.
 * 그래서 서버 문구의 머리(「이 W/O 는 」 + 네 상태)만 본다 — 문구가 바뀌면 지금처럼 매핑 안내를 붙이는 쪽으로
 * 물러날 뿐 막힘 자체는 그대로다. 서버가 따로 코드를 주면 그것으로 바꾼다.
 */
const WORK_ORDER_STATE_REASON =
  /^이 W\/O 는 (취소됐습니다|마감됐습니다|완료됐습니다|배포 전입니다)/;

export const isWorkOrderStateReason = (reason: string | null): reason is string =>
  reason !== null && WORK_ORDER_STATE_REASON.test(reason.trim());

/**
 * 판정할 공정을 모를 때의 문구 — 화면의 원인·조치 뒤에 매핑을 확인할 곳을 더하고, 작업지시를
 * 읽지 못했으면 서버가 준 이유를 덧붙인다. 서버 문구만으로는 할 일이 보이지 않는다.
 *
 * 단, 서버가 W/O 상태 때문에 거절했으면(마감·취소·완료·배포 전) 단말·매핑 탓이 아니므로 서버 문구만 그대로
 * 보인다(screens/P-02-03 노트 「서버 문구를 지금 거절 표시 자리에 그대로」).
 */
export const popGateUnidentifiedText = (screenText: string, failureReason: string | null) => {
  if (isWorkOrderStateReason(failureReason)) return failureReason.trim();
  const t = messages.popChrome.processGate;
  const parts = [screenText, t.checkMapping(messages.terminalProcessMap.menuPath)];
  if (failureReason !== null && failureReason !== '') parts.push(t.serverReason(failureReason));

  return parts.join(' ');
};
