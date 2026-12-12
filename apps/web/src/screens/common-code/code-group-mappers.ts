import type { components } from '@omf-mes/api-client';

import type { CodeGroup, CodeGroupFormValues } from './types';

type CodeGroupCreate = components['schemas']['CodeGroupCreate'];
type CodeGroupUpdate = components['schemas']['CodeGroupUpdate'];

export const codeGroupToFormValues = (codeGroup: CodeGroup): CodeGroupFormValues => ({
  groupCode: codeGroup.groupCode,
  groupName: codeGroup.groupName,
  description: codeGroup.description ?? '',
});

export const emptyCodeGroupFormValues = (): CodeGroupFormValues => ({
  groupCode: '',
  groupName: '',
  description: '',
});

export const toCodeGroupUpdate = (values: CodeGroupFormValues): CodeGroupUpdate => ({
  groupCode: values.groupCode.trim(),
  groupName: values.groupName.trim(),
  description: values.description.trim() === '' ? null : values.description.trim(),
});

export const toCodeGroupCreate = (values: CodeGroupFormValues): CodeGroupCreate =>
  toCodeGroupUpdate(values);

export const isSameCodeGroupValues = (a: CodeGroupFormValues, b: CodeGroupFormValues): boolean =>
  a.groupCode === b.groupCode && a.groupName === b.groupName && a.description === b.description;
