import type { components, ToolLabelTarget, ToolLabelTargetQuery } from '@omf-mes/api-client';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { masterName } from '../../patterns/master-name';
import { keepWhilePaging, type PcPageAt } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import { DISPOSED_STATUS_CODE } from '../tool-usage/types';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import type { SharedMasterReader } from '../../patterns/shared-master-list';

export type Mold = components['schemas']['Mold'];
export type Equipment = components['schemas']['Equipment'];
type DocumentIssueSummary = components['schemas']['DocumentIssueSummary'];

export const LABEL_TARGETS = ['MOLD', 'EQUIPMENT'] as const;
export type LabelTarget = (typeof LABEL_TARGETS)[number];

export const DOCUMENT_TYPE_OF = {
  MOLD: 'TOOL_LABEL',
  EQUIPMENT: 'EQUIPMENT_LABEL',
} as const satisfies Record<LabelTarget, string>;

const TYPE_GROUP_OF: Record<LabelTarget, string> = {
  MOLD: 'TOOL_TYPE',
  EQUIPMENT: 'EQUIPMENT_TYPE',
};

const SUMMARY_CHUNK = 1000;
const TYPE_NAMES_FRESH_MS = 5 * 60 * 1000;

export type LabelState = 'UNPRINTED' | 'PRINTED';

export interface ToolLabelIssue {
  issueCount: number;
  lastIssuedAt: string | null;
  lastPrintOutcome: DocumentIssueSummary['lastPrintOutcome'];
}

export interface LabelSource {
  id: number;
  code: string;
  name: string;
  typeCode: string;
  cavityCount: number | null;
}

export interface ToolLabelRow {
  target: LabelTarget;
  id: number;
  code: string;
  name: string;
  typeName: string;
  cavityCount: number | null;
  labelIssue: ToolLabelIssue | null;
  state: LabelState;
}

export interface ToolLabelList {
  rows: ToolLabelRow[];
  unprintedCount: number;
}

export const toolLabelKeys = {
  all: ['pop-tool-label'] as const,
  list: (target: LabelTarget) => ['pop-tool-label', 'list', target] as const,
  types: (target: LabelTarget) => ['pop-tool-label', 'types', target] as const,
  pages: (target: LabelTarget, state: LabelState | null, q: string) =>
    ['pop-tool-label', 'pages', target, state, q] as const,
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

  return [row.code, row.name].some((value) => value.toLocaleLowerCase('en-US').includes(needle));
};

export const findByCode = (
  rows: readonly ToolLabelRow[],
  code: string,
): ToolLabelRow | undefined => {
  const needle = code.trim().toLocaleUpperCase('en-US');

  return rows.find((row) => row.code.toLocaleUpperCase('en-US') === needle);
};

type Client = ReturnType<typeof useApiClient>['client'];

export const moldSourceOf = (mold: Mold): LabelSource => ({
  id: mold.moldId,
  code: mold.moldCode,
  name: mold.moldName,
  typeCode: mold.toolTypeCode,
  cavityCount: mold.cavityCount,
});

export const equipmentSourceOf = (equipment: Equipment): LabelSource => ({
  id: equipment.equipmentId,
  code: equipment.equipmentCode,
  name: equipment.equipmentName,
  typeCode: equipment.equipmentTypeCode,
  cavityCount: null,
});

const fetchMolds = async (client: Client): Promise<LabelSource[]> => {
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

  return all.items.filter((mold) => mold.statusCode !== DISPOSED_STATUS_CODE).map(moldSourceOf);
};

const fetchEquipments = async (client: Client): Promise<LabelSource[]> => {
  const all = await fetchAllPages((page, size) =>
    runRequest(() =>
      client.GET('/mdm/equipments', {
        params: { query: { includeInactive: false, page, size } },
      }),
    ).then((data) => ({
      items: data.items,
      page: data.page ?? { page, size, total: data.items.length },
    })),
  );

  return all.items
    .filter((equipment) => equipment.statusCode !== DISPOSED_STATUS_CODE)
    .map(equipmentSourceOf)
    .sort((a, b) => a.code.localeCompare(b.code, 'en-US'));
};

const fetchSummaries = async (
  client: Client,
  target: LabelTarget,
  targetIds: readonly number[],
): Promise<Map<number, DocumentIssueSummary>> => {
  const byId = new Map<number, DocumentIssueSummary>();

  for (let start = 0; start < targetIds.length; start += SUMMARY_CHUNK) {
    const chunk = targetIds.slice(start, start + SUMMARY_CHUNK);
    const data = await runRequest(() =>
      client.GET('/app/document-issues/summary', {
        params: {
          query: {
            targetTypeCode: target,
            targetIds: [...chunk],
            documentTypeCode: DOCUMENT_TYPE_OF[target],
          },
        },
      }),
    );

    for (const summary of data.items) byId.set(summary.targetId, summary);
  }

  return byId;
};

const fetchTypeNames = async (
  reader: SharedMasterReader,
  client: Client,
  target: LabelTarget,
): Promise<Map<string, string>> => {
  const data = await fetchCodeValueList(reader, client, {
    codeGroupCode: TYPE_GROUP_OF[target],
    includeInactive: true,
  });

  return new Map(data.items.map((item) => [item.code, masterName(item, item.codeName)]));
};

const noTypeNames = (): Map<string, string> => new Map();

export const toToolLabelRows = (
  target: LabelTarget,
  sources: readonly LabelSource[],
  summaries: ReadonlyMap<number, DocumentIssueSummary>,
  typeNames: ReadonlyMap<string, string>,
): ToolLabelRow[] =>
  sources.map((source) => {
    const summary = summaries.get(source.id);
    const labelIssue =
      summary === undefined || summary.issueCount === 0
        ? null
        : {
            issueCount: summary.issueCount,
            lastIssuedAt: summary.lastIssuedAt ?? null,
            lastPrintOutcome: summary.lastPrintOutcome ?? null,
          };

    return {
      target,
      id: source.id,
      code: source.code,
      name: source.name,
      typeName: typeNames.get(source.typeCode) ?? source.typeCode,
      cavityCount: source.cavityCount,
      labelIssue,
      state: labelStateOf(labelIssue),
    };
  });

export const useToolLabelList = (target: LabelTarget): UseQueryResult<ToolLabelList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: toolLabelKeys.list(target),
    queryFn: async (context) => {
      const [sources, typeNames] = await Promise.all([
        target === 'MOLD' ? fetchMolds(client) : fetchEquipments(client),
        fetchTypeNames(context, client, target).catch(noTypeNames),
      ]);
      const summaries = await fetchSummaries(
        client,
        target,
        sources.map((source) => source.id),
      );
      const rows = toToolLabelRows(target, sources, summaries, typeNames);

      return { rows, unprintedCount: rows.filter((row) => row.state === 'UNPRINTED').length };
    },
  });
};

const rowOf = (
  target: LabelTarget,
  typeNames: ReadonlyMap<string, string>,
  each: ToolLabelTarget,
): ToolLabelRow => ({
  target,
  id: each.targetId,
  code: each.code,
  name: each.name,
  typeName: typeNames.get(each.typeCode) ?? each.typeCode,
  cavityCount: each.cavityCount,
  labelIssue:
    each.issueCount === 0
      ? null
      : {
          issueCount: each.issueCount,
          lastIssuedAt: each.lastIssuedAt,
          lastPrintOutcome: each.lastPrintOutcome,
        },
  state: each.labelState,
});

const useFetchTargets = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return async (
    target: LabelTarget,
    query: Omit<ToolLabelTargetQuery, 'targetTypeCode'>,
  ): Promise<{ rows: ToolLabelRow[]; total: number }> => {
    const [data, typeNames] = await Promise.all([
      runRequest(() =>
        client.GET('/app/tool-label-targets', {
          params: { query: { targetTypeCode: target, ...query } },
        }),
      ),
      queryClient
        .fetchQuery({
          queryKey: toolLabelKeys.types(target),
          queryFn: (context) => fetchTypeNames(context, client, target),
          staleTime: TYPE_NAMES_FRESH_MS,
        })
        .catch(noTypeNames),
    ]);

    return {
      rows: data.items.map((each) => rowOf(target, typeNames, each)),
      total: data.page.total,
    };
  };
};

export const useToolLabelPage = (
  target: LabelTarget,
  state: LabelState | null,
  q: string,
  { page, size }: PcPageAt,
) => {
  const fetchTargets = useFetchTargets();
  const listKey = toolLabelKeys.pages(target, state, q);

  return useQuery({
    queryKey: [...listKey, page, size],
    placeholderData: keepWhilePaging(listKey),
    queryFn: () =>
      fetchTargets(target, {
        ...(state === null ? {} : { labelState: state }),
        ...(q === '' ? {} : { q }),
        page,
        size,
      }),
  });
};

export const useFindTool = () => {
  const fetchTargets = useFetchTargets();

  return async (target: LabelTarget, code: string): Promise<ToolLabelRow | null> =>
    (await fetchTargets(target, { code, page: 1, size: 1 })).rows[0] ?? null;
};
