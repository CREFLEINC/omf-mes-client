import type { components, paths } from '@omf-mes/api-client';

type GoodsIssueCreate = components['schemas']['GoodsIssueCreate'];

export const SOURCE_DOCUMENT_TYPE_CODE: GoodsIssueCreate['sourceDocumentTypeCode'] =
  'DISPOSITION_DECISION';

export const DISPOSAL_DISPOSITION_TYPE: NonNullable<
  NonNullable<
    paths['/quality/disposition-decisions']['get']['parameters']['query']
  >['dispositionTypeCode']
> = 'SCRAP';

export const ISSUE_TYPE_OTHER = 'OTHER';

type PartnerRoleCode = components['schemas']['PartnerRole']['roleTypeCode'];

export const DISPOSAL_PARTNER_ROLE: PartnerRoleCode = 'DISPOSAL';

export const ROUTE_LOOKUP_APPROVAL_TYPE: NonNullable<
  NonNullable<paths['/app/approval-routes']['get']['parameters']['query']>['approvalTypeCode']
> = 'GOODS_ISSUE_DISPOSAL';
