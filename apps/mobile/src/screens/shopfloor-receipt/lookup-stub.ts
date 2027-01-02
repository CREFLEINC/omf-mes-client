import type { ReceiptLookup, ReceiptLookupCandidate } from '@omf-mes/api-client';

import { jsonResponse, type StubFetch } from '../../test/api-harness';

type Candidate = ReceiptLookupCandidate;

class Refused extends Error {
  constructor(readonly response: Response) {
    super('거절된 스텁 응답');
  }
}

export const answerReceiptLookup = (stub: StubFetch): StubFetch => {
  const read = async <T>(origin: string, path: string): Promise<T> => {
    const response = await stub(new Request(`${origin}${path}`));
    if (!response.ok) throw new Refused(response);

    return (await response.json()) as T;
  };

  const lookup = async ({ origin, searchParams }: URL): Promise<ReceiptLookup> => {
    const issuesBy = async (query: string) =>
      (
        await read<{ items: Candidate['goodsIssue'][] }>(
          origin,
          `/logistics/goods-issues?${query}&size=200`,
        )
      ).items;
    const withLines = async (goodsIssue: Candidate['goodsIssue']): Promise<Candidate> => {
      const { items } = await read<{ items: Candidate['lines'] }>(
        origin,
        `/logistics/goods-issues/${String(goodsIssue.goodsIssueId)}/lines`,
      );
      const candidate = { goodsIssue, lines: items, materialIssueRequest: null };
      if (goodsIssue.sourceDocumentTypeCode !== 'PICKING_ORDER') return candidate;

      const { pickingOrder } = await read<{
        pickingOrder: { sourceDocumentTypeCode: string; sourceDocumentId: number };
      }>(origin, `/logistics/picking-orders/${String(goodsIssue.sourceDocumentId)}`);
      if (pickingOrder.sourceDocumentTypeCode !== 'MATERIAL_ISSUE_REQUEST') return candidate;

      const { materialIssueRequest } = await read<{
        materialIssueRequest: NonNullable<Candidate['materialIssueRequest']>;
      }>(origin, `/logistics/material-issue-requests/${String(pickingOrder.sourceDocumentId)}`);

      return {
        ...candidate,
        materialIssueRequest: {
          issueRequestNo: materialIssueRequest.issueRequestNo,
          requestTypeCode: materialIssueRequest.requestTypeCode ?? 'WORK_ORDER',
          workOrderId: materialIssueRequest.workOrderId,
          workOrderNo: materialIssueRequest.workOrderNo ?? null,
          destinationLocationId: materialIssueRequest.destinationLocationId,
        },
      };
    };

    const lineId = searchParams.get('goodsIssueLineId');
    if (lineId !== null) {
      const [issue] = await issuesBy(`goodsIssueLineId=${lineId}`);
      if (issue !== undefined) return { lot: null, candidates: [await withLines(issue)] };
    }

    const code = searchParams.get('code');
    if (code === null) return { lot: null, candidates: [] };

    const { items } = await read<{ items: { lotId: number; lotNo: string }[] }>(
      origin,
      `/trace/lots?lotNo=${encodeURIComponent(code)}`,
    );
    const lot = items.find(({ lotNo }) => lotNo === code);
    if (lot === undefined) {
      const issue = (await issuesBy(`q=${encodeURIComponent(code)}`)).find(
        ({ goodsIssueNo }) => goodsIssueNo === code,
      );
      return { lot: null, candidates: issue === undefined ? [] : [await withLines(issue)] };
    }

    const waiting = await issuesBy(`lotId=${String(lot.lotId)}&awaitingShopfloorReceiptOnly=true`);
    const partial = await issuesBy(`lotId=${String(lot.lotId)}&partiallyReceivedOnly=true`);
    const waitingIds = new Set(waiting.map(({ goodsIssueId }) => goodsIssueId));
    const found = await Promise.all(
      [...waiting, ...partial.filter((each) => !waitingIds.has(each.goodsIssueId))]
        .sort((a, b) => (a.issuedAt < b.issuedAt ? -1 : 1))
        .map(withLines),
    );

    return {
      lot: { lotId: lot.lotId, lotNo: lot.lotNo },
      candidates: found.filter(({ goodsIssue, lines }) => {
        const received = lines.some((line) => (line.receivedQty ?? 0) > 0);
        const open = lines.some((line) => (line.remainingQty ?? line.issueQty) > 0);
        return waitingIds.has(goodsIssue.goodsIssueId) || (received && open);
      }),
    };
  };

  return async (request) => {
    const url = new URL(request.url);
    if (url.pathname !== '/logistics/shopfloor-receipts:lookup') return stub(request);

    try {
      return jsonResponse(await lookup(url));
    } catch (error) {
      if (error instanceof Refused) return error.response;
      throw error;
    }
  };
};
