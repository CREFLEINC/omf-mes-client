import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import { DISPOSED_STATUS_CODE } from '../tool-usage/types';

export type Mold = components['schemas']['Mold'];
type DocumentIssueSummary = components['schemas']['DocumentIssueSummary'];

export const DOCUMENT_TYPE_CODE = 'TOOL_LABEL';
export const TARGET_TYPE_CODE = 'MOLD';
const TOOL_TYPE_GROUP_CODE = 'TOOL_TYPE';

const SUMMARY_CHUNK = 1000;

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
  toolTypeName: string;
  cavityCount: number;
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

export const labelStateOf = (issue: ToolLabelIssue | null): LabelState =>
  issue === null || issue.issueCount === 0 || issue.lastPrintOutcome === 'FAILED'
    ? 'UNPRINTED'
    : 'PRINTED';

export const needsReissueReason = (row: ToolLabelRow): boolean =>
  row.labelIssue !== null && row.labelIssue.issueCount > 0;

export const matchesTool = (row: ToolLabelRow, query: string): boolean => {
  const needle = query.trim().toLocaleLowerCase('en-US');

  if (needle === '') return true;

  return [row.toolCode, row.toolName].some((value) =>
    value.toLocaleLowerCase('en-US').includes(needle),
  );
};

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
