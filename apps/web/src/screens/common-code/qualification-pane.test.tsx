import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { LookupSource } from '../../patterns/lookup-display';
import { createQualificationDraft, type QualificationDraft } from './qualification-draft';
import { QualificationPane } from './qualification-pane';
import type { LookupEntry } from './types';

const processEntries: LookupEntry[] = [{ value: '6001', label: '합성 공정 A', isActive: true }];
const certifierEntries: LookupEntry[] = [
  { value: '7001', label: 'SYN-LOGIN-01 · 합성 사용자 A', isActive: true },
];

const source = (
  entries: LookupEntry[] = processEntries,
  state: 'ready' | 'loading' | 'failed' = 'ready',
): LookupSource<LookupEntry> => ({
  entries,
  isError: state === 'failed',
  isLoading: state === 'loading',
});

const draft = (overrides: Partial<QualificationDraft> = {}): QualificationDraft => ({
  ...createQualificationDraft(),
  processId: '6001',
  certificateNo: 'SYN-CERT-01',
  validFrom: '2026-08-01',
  validTo: '2026-12-31',
  certifiedBy: 7001,
  ...overrides,
});

const renderPane = (overrides: Partial<Parameters<typeof QualificationPane>[0]> = {}) => {
  const onAdd = vi.fn<() => void>();
  const onEdit = vi.fn<(draftId: string) => void>();
  const onRemove = vi.fn<(draftId: string) => void>();
  const onSave = vi.fn<() => void>();
  const onCancel = vi.fn<() => void>();
  const props: Parameters<typeof QualificationPane>[0] = {
    drafts: [draft()],
    isLoading: false,
    processes: source(),
    certifiers: source(certifierEntries),
    loadError: null,
    banner: null,
    isDirty: true,
    isLocked: false,
    isSaving: false,
    onAdd,
    onEdit,
    onRemove,
    onSave,
    onCancel,
    ...overrides,
  };

  render(<QualificationPane {...props} />);

  return { onAdd, onEdit, onRemove, onSave, onCancel, user: userEvent.setup() };
};

describe('QualificationPane — 표', () => {
  it('행마다 편집·삭제 버튼의 이름이 다르다', async () => {
    const { onEdit, onRemove, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '합성 공정 A 자격 수정' }));
    await user.click(screen.getByRole('button', { name: '합성 공정 A 자격 삭제' }));

    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

describe('QualificationPane — 겹친 짝', () => {
  it('겹친 짝이 없으면 저장을 누를 수 있다', async () => {
    const { onSave, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

describe('QualificationPane — 액션', () => {
  it('자격 추가를 누르면 알린다', async () => {
    const { onAdd, user } = renderPane();

    await user.click(screen.getByRole('button', { name: '자격 추가' }));

    expect(onAdd).toHaveBeenCalledTimes(1);
  });
});
