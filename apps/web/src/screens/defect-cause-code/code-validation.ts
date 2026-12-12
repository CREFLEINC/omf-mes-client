import { messages } from '@omf-mes/i18n';

import { hasChildren, isCategory } from './hierarchy';
import type { CodeFormValues, HierarchyCode } from './types';

const t = messages.defectCauseCode.validation;

export interface CodeHierarchyContext {
  items: readonly HierarchyCode[];
  editingId: number | null;
  savedParentId: string;
}

export const CODE_FORM_FIELDS: readonly (keyof CodeFormValues)[] = ['code', 'name', 'parentId'];

export const validateCode = (
  values: CodeFormValues,
  context: CodeHierarchyContext,
): Partial<Record<keyof CodeFormValues, string>> => {
  const errors: Partial<Record<keyof CodeFormValues, string>> = {};

  if (values.code === '') {
    errors.code = t.required;
  } else if (values.code.trim() === '') {
    errors.code = t.codeBlank;
  }

  if (values.name.trim() === '') {
    errors.name = t.required;
  }

  if (values.parentId === '') return errors;

  const parentId = Number(values.parentId);
  const { editingId, items, savedParentId } = context;

  if (editingId !== null && parentId === editingId) {
    errors.parentId = t.parentSelfReference;
    return errors;
  }

  const isChangingParent = editingId === null || values.parentId !== savedParentId;

  if (editingId !== null && isChangingParent && hasChildren(items, editingId)) {
    errors.parentId = t.parentBlockedByChildren;
    return errors;
  }

  const parent = items.find((item) => item.id === parentId);
  if (isChangingParent && parent !== undefined && !isCategory(parent)) {
    errors.parentId = t.parentMustBeCategory;
  }

  return errors;
};
