const MATERIAL_ISSUE_REQUESTS_PATH = '/production/material-issue-requests';

export const issueRequestHref = (workOrderNo: string, materialIssueRequestId: number): string =>
  `${MATERIAL_ISSUE_REQUESTS_PATH}?${new URLSearchParams({
    q: workOrderNo,
    id: String(materialIssueRequestId),
  }).toString()}`;
