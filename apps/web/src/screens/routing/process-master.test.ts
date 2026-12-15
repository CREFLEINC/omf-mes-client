import { describe, expect, it } from 'vitest';

import { processFixtures } from './fixtures';
import { processToFormValues } from './process-master';

describe('processToFormValues — 베트남어 목록 이름이 저장되지 않는다(omf-all-around#501)', () => {
  it('목록 응답의 원래 이름(registeredName)으로 공정명 칸을 채운다', () => {
    const process = processFixtures[0]!;
    const row = { ...process, processName: 'Ép phun', nameVi: 'Ép phun', registeredName: '사출' };
    expect(processToFormValues(row).processName).toBe('사출');
    expect(processToFormValues(process).processName).toBe(process.processName);
  });
});
