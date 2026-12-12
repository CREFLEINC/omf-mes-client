import type { components } from '@omf-mes/api-client';

import { toBusinessDate, toOccurredAt } from './issue-request';
import type { IssueView } from './types';

type PostRequest = components['schemas']['PostRequest'];

export interface PostRequestInput {
  issue: Pick<IssueView, 'issuedAt'>;
  now: Date;
}

export const toPostRequest = (input: PostRequestInput): PostRequest => ({
  businessDate: toBusinessDate(input.issue.issuedAt),
  occurredAt: toOccurredAt(input.now),
});
