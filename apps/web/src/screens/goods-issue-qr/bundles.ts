import { demandLineCodes, type components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages, fetchNewestPages } from '../../patterns/fetch-all-pages';
import type { BundleSheetFields } from '../../patterns/label/bundle-sheet';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { runRequest } from '../../patterns/request';
import { issuedRangeOf, type LabelState, type LabelRange } from './split-lots';

export type GoodsIssueBundle = components['schemas']['GoodsIssueBundle'];

export const bundleKeys = {
  all: ['goods-issue-bundles'] as const,
  list: (plantId: number | null, state: LabelState, period: LabelRange) =>
    [...bundleKeys.all, plantId, state, state === 'PRINTED' ? period : null] as const,
};

export interface BundleList {
  items: GoodsIssueBundle[];
  unprintedCount: number;
  truncated: boolean;
}

export const useGoodsIssueBundles = (
  plantId: number | null,
  state: LabelState,
  period: LabelRange,
): UseQueryResult<BundleList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: bundleKeys.list(plantId, state, period),
    enabled: plantId !== null,
    queryFn: async ({ signal }) => {
      let unprintedCount = 0;
      const range = state === 'PRINTED' ? issuedRangeOf(period) : {};
      const fetchPage = async (page: number, size: number) => {
        const data = await runRequest(() =>
          client.GET('/logistics/goods-issue-bundles', {
            params: {
              query: { plantId: plantId ?? 0, labelState: state, page, size, ...range },
            },
            signal,
          }),
        );

        if (page === 1) unprintedCount = data.unprintedCount;

        return data;
      };
      const all =
        state === 'UNPRINTED'
          ? await fetchNewestPages(fetchPage, (bundle) => bundle.labelLineId)
          : await fetchAllPages(fetchPage);

      return { items: all.items, unprintedCount, truncated: all.truncated };
    },
  });
};

export const bundleQrContent = (bundle: GoodsIssueBundle): string =>
  ['OMF-GIB', bundle.labelLineId, bundle.goodsIssueNo, bundle.labelLineNo].join('|');

export const needsBundleReason = (bundle: GoodsIssueBundle): boolean => bundle.labelIssue !== null;

export const nextBundleSeq = (bundle: GoodsIssueBundle): number =>
  (bundle.labelIssue?.lastIssueSeq ?? 0) + 1;

export const compareBundles = (left: GoodsIssueBundle, right: GoodsIssueBundle): number =>
  left.issuedAt.localeCompare(right.issuedAt) ||
  left.goodsIssueId - right.goodsIssueId ||
  left.labelLineNo - right.labelLineNo;

export interface BundleGroup {
  goodsIssueId: number;
  bundles: GoodsIssueBundle[];
}

export const groupBundles = (bundles: readonly GoodsIssueBundle[]): BundleGroup[] => {
  const groups = new Map<number, GoodsIssueBundle[]>();

  for (const bundle of bundles)
    groups.set(bundle.goodsIssueId, [...(groups.get(bundle.goodsIssueId) ?? []), bundle]);

  return [...groups].map(([goodsIssueId, members]) => ({
    goodsIssueId,
    bundles: [...members].sort(compareBundles),
  }));
};

export const matchesBundle = (bundle: GoodsIssueBundle, query: string): boolean => {
  const needle = query.trim().toLocaleLowerCase('en-US');

  if (needle === '') return true;

  return [
    bundleQrContent(bundle),
    bundle.goodsIssueNo,
    bundle.item.itemCode,
    bundle.item.itemName,
    ...bundle.lots.map((lot) => lot.lotNo),
  ].some((value) => value.toLocaleLowerCase('en-US').includes(needle));
};

export const isExactBundleCode = (bundle: GoodsIssueBundle, code: string): boolean =>
  bundleQrContent(bundle) === code || bundle.lots.some((lot) => lot.lotNo === code);

export const toBundleFields = (bundle: GoodsIssueBundle, issueSeq: number): BundleSheetFields => ({
  itemCode: bundle.item.itemCode,
  qty: bundle.qty,
  uomCode: bundle.uomCode,
  lotCount: bundle.lots.length,
  goodsIssueNo: bundle.goodsIssueNo,
  issuedOn: toPlantDateTimeParts(bundle.issuedAt)?.date ?? null,
  issueSeq,
  qrContent: bundleQrContent(bundle),
  lineCodes: demandLineCodes(bundle.demandWorkOrders),
});
