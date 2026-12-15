import { describe, expect, it } from 'vitest';

import type { MeasurementDrafts } from '../pqc-inspection/measurement-draft';
import type { MeasurementRow } from '../pqc-inspection/measurement-rows';
import { judgmentFromItems } from './judgment';

const row = (key: string, required: boolean) => ({ key, required }) as MeasurementRow;
const drafts = (entries: Record<string, string>): MeasurementDrafts =>
  Object.fromEntries(
    Object.entries(entries).map(([key, judgment]) => [
      key,
      { judgment, value: '', judgmentByPerson: true },
    ]),
  );

describe('#508 judgmentFromItems', () => {
  const rows = [row('a', true), row('b', true), row('c', false)];

  it('필수 항목이 모두 OK 면 선택 항목을 비워 두어도 합격', () => {
    expect(judgmentFromItems(rows, drafts({ a: 'ACCEPTED', b: 'ACCEPTED' }))).toBe('ACCEPTED');
  });

  it('NG 가 하나라도 있으면 다른 항목을 넣기 전이어도 불합격', () => {
    expect(judgmentFromItems(rows, drafts({ c: 'REJECTED' }))).toBe('REJECTED');
  });

  it('필수 항목이 비어 있으면 정하지 않는다', () => {
    expect(judgmentFromItems(rows, drafts({ a: 'ACCEPTED', c: 'ACCEPTED' }))).toBeNull();
  });

  it('항목이 없거나 아무것도 넣지 않았으면 정하지 않는다', () => {
    expect(judgmentFromItems([], {})).toBeNull();
    expect(judgmentFromItems([row('c', false)], {})).toBeNull();
  });
});
