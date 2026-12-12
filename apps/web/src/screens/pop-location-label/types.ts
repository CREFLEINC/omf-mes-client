import type { components } from '@omf-mes/api-client';

export type Warehouse = components['schemas']['Warehouse'];
export type Location = components['schemas']['Location'];
export type DocumentIssue = components['schemas']['DocumentIssue'];
export type DocumentIssueCreate = components['schemas']['DocumentIssueCreate'];
export type DocumentIssueSummary = components['schemas']['DocumentIssueSummary'];
export type Printer = components['schemas']['Printer'];
export type CodeValue = components['schemas']['CodeValue'];

export const DOCUMENT_TYPE_CODE = 'LOCATION_LABEL';

export const TARGET_TYPE_CODE = 'LOCATION';

export const REISSUE_REASON_GROUP_CODE = 'REISSUE_REASON';

export const MAX_TARGETS = 1000;

export const LOCATION_PAGE_SIZE = 50;

export type LocationUsage = 'active' | 'inactive' | 'all';
