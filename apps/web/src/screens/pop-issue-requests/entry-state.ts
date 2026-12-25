export const ISSUE_REQUESTS_PATH = '/pop/issue-requests';

export interface IssueRequestsEntryState {
  pickingOrderId: number;
}

export const entryOrderIdOf = (state: unknown): number | null =>
  typeof state === 'object' &&
  state !== null &&
  'pickingOrderId' in state &&
  typeof state.pickingOrderId === 'number'
    ? state.pickingOrderId
    : null;
