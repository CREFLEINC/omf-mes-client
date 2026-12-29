const MATERIAL_ISSUE_REQUESTS_PATH = '/production/material-issue-requests';
const MATERIAL_READINESS_PATH = '/production/material-readiness';

export const issueRequestHref = (workOrderNo: string, materialIssueRequestId: number): string =>
  `${MATERIAL_ISSUE_REQUESTS_PATH}?${new URLSearchParams({
    q: workOrderNo,
    id: String(materialIssueRequestId),
  }).toString()}`;

export const materialReadinessHref = (
  workOrderNo: string,
  workOrderId: number,
  productionDate: string | null | undefined,
): string =>
  `${MATERIAL_READINESS_PATH}?${new URLSearchParams({
    ...(productionDate == null ? {} : { from: productionDate, to: productionDate }),
    no: workOrderNo,
    id: String(workOrderId),
  }).toString()}`;
