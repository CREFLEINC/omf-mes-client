import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import { DISPOSED_STATUS_CODE } from '../tool-usage/types';

/**
 * P-05-03 금형 QR 라벨 발행의 목록 — 이 단말 공장의 툴과 그 툴 QR 라벨의 발행 요약을 묶는다.
 *
 * ⭐ 자원 이름은 금형(`Mold`)이지만 담는 것은 모든 도구다(툴 사용실적 · 툴 마스터와 같다). 공장은 서버가 단말
 *    공장으로 채운다(`GET /mdm/molds` 단말 범위).
 * ⭐ 발행 여부는 서버가 센다 — `GET /app/document-issues/summary`(대상 `MOLD` · 종류 `TOOL_LABEL`). 화면이 세지 않는다.
 */
export type Mold = components['schemas']['Mold'];
type DocumentIssueSummary = components['schemas']['DocumentIssueSummary'];

export const DOCUMENT_TYPE_CODE = 'TOOL_LABEL';
export const TARGET_TYPE_CODE = 'MOLD';
const TOOL_TYPE_GROUP_CODE = 'TOOL_TYPE';

/** 요약 한 번에 묻는 대상 수 — 서버가 1 ~ 1000 건을 받는다(단말 범위 가드). */
const SUMMARY_CHUNK = 1000;

/** 발행 대기(발행한 적 없음 · 마지막 인쇄 실패) / 재발행(발행해 인쇄됨). */
export type LabelState = 'UNPRINTED' | 'PRINTED';

export interface ToolLabelIssue {
  issueCount: number;
  lastIssuedAt: string | null;
  lastPrintOutcome: DocumentIssueSummary['lastPrintOutcome'];
}

export interface ToolLabelRow {
  moldId: number;
  toolCode: string;
  toolName: string;
  toolTypeCode: string;
  /** 도구 유형 이름 — 코드 사전에 없으면 코드 그대로. */
  toolTypeName: string;
  cavityCount: number;
  /** 발행 기록 — 한 번도 발행하지 않았으면 `null`. */
  labelIssue: ToolLabelIssue | null;
  state: LabelState;
}

export interface ToolLabelList {
  rows: ToolLabelRow[];
  unprintedCount: number;
}

export const toolLabelKeys = {
  all: ['pop-tool-label'] as const,
  list: ['pop-tool-label', 'list'] as const,
};

/** 인쇄가 실패한 발행은 발행 대기에 남긴다 — 종이가 나오지 않았다(직접 등록 LOT 라벨과 같은 판정). */
export const labelStateOf = (issue: ToolLabelIssue | null): LabelState =>
  issue === null || issue.issueCount === 0 || issue.lastPrintOutcome === 'FAILED'
    ? 'UNPRINTED'
    : 'PRINTED';

/** 한 번이라도 발행했으면 회차가 오르므로 서버가 재발행 사유를 받는다. */
export const needsReissueReason = (row: ToolLabelRow): boolean =>
  row.labelIssue !== null && row.labelIssue.issueCount > 0;

/** 찾기 칸 — 툴코드 · 툴명. 대소문자는 가리지 않는다. */
export const matchesTool = (row: ToolLabelRow, query: string): boolean => {
  const needle = query.trim().toLocaleLowerCase('en-US');

  if (needle === '') return true;

  return [row.toolCode, row.toolName].some((value) =>
    value.toLocaleLowerCase('en-US').includes(needle),
  );
};

/** 스캐너가 읽은 값과 툴코드가 같은 줄(대소문자 무시) — QR 에는 툴코드만 실린다. */
export const findByCode = (
  rows: readonly ToolLabelRow[],
  code: string,
): ToolLabelRow | undefined => {
  const needle = code.trim().toLocaleUpperCase('en-US');

  return rows.find((row) => row.toolCode.toLocaleUpperCase('en-US') === needle);
};

type Client = ReturnType<typeof useApiClient>['client'];

const fetchTools = async (client: Client): Promise<Mold[]> => {
  const all = await fetchAllPages((page, size) =>
    runRequest(() =>
      client.GET('/mdm/molds', {
        params: { query: { includeInactive: false, sort: 'CODE', page, size } },
      }),
    ).then((data) => ({
      items: data.items,
      page: data.page ?? { page, size, total: data.items.length },
    })),
  );

  /* 폐기된 툴은 툴 사용실적이 받지 않는다 — 라벨을 찍을 까닭이 없다. */
  return all.items.filter((mold) => mold.statusCode !== DISPOSED_STATUS_CODE);
};

const fetchSummaries = async (
  client: Client,
  moldIds: readonly number[],
): Promise<Map<number, DocumentIssueSummary>> => {
  const byId = new Map<number, DocumentIssueSummary>();

  for (let start = 0; start < moldIds.length; start += SUMMARY_CHUNK) {
    const targetIds = moldIds.slice(start, start + SUMMARY_CHUNK);
    const data = await runRequest(() =>
      client.GET('/app/document-issues/summary', {
        params: {
          query: {
            targetTypeCode: TARGET_TYPE_CODE,
            targetIds: [...targetIds],
            documentTypeCode: DOCUMENT_TYPE_CODE,
          },
        },
      }),
    );

    for (const summary of data.items) byId.set(summary.targetId, summary);
  }

  return byId;
};

/** 도구 유형 이름 — 읽지 못하면 코드 그대로 보인다(목록은 막지 않는다). */
const fetchToolTypeNames = async (client: Client): Promise<Map<string, string>> => {
  try {
    const data = await runRequest(() =>
      client.GET('/mdm/code-values', {
        params: { query: { codeGroupCode: TOOL_TYPE_GROUP_CODE, includeInactive: true } },
      }),
    );

    return new Map(data.items.map((item) => [item.code, masterName(item, item.codeName)]));
  } catch {
    return new Map();
  }
};

export const toToolLabelRows = (
  molds: readonly Mold[],
  summaries: ReadonlyMap<number, DocumentIssueSummary>,
  typeNames: ReadonlyMap<string, string>,
): ToolLabelRow[] =>
  molds.map((mold) => {
    const summary = summaries.get(mold.moldId);
    const labelIssue =
      summary === undefined || summary.issueCount === 0
        ? null
        : {
            issueCount: summary.issueCount,
            lastIssuedAt: summary.lastIssuedAt ?? null,
            lastPrintOutcome: summary.lastPrintOutcome ?? null,
          };

    return {
      moldId: mold.moldId,
      toolCode: mold.moldCode,
      toolName: mold.moldName,
      toolTypeCode: mold.toolTypeCode,
      toolTypeName: typeNames.get(mold.toolTypeCode) ?? mold.toolTypeCode,
      cavityCount: mold.cavityCount,
      labelIssue,
      state: labelStateOf(labelIssue),
    };
  });

/** 단말 공장의 툴 전부와 발행 요약. 사번과 무관하게 읽는다(읽기는 단말 토큰으로 선다). */
export const useToolLabelList = (): UseQueryResult<ToolLabelList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: toolLabelKeys.list,
    queryFn: async () => {
      const [molds, typeNames] = await Promise.all([
        fetchTools(client),
        fetchToolTypeNames(client),
      ]);
      const summaries = await fetchSummaries(
        client,
        molds.map((mold) => mold.moldId),
      );
      const rows = toToolLabelRows(molds, summaries, typeNames);

      return { rows, unprintedCount: rows.filter((row) => row.state === 'UNPRINTED').length };
    },
  });
};
