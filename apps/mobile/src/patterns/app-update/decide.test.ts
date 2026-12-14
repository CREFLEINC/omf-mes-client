import type { MobileRelease } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { plantToday } from '../plant-time';
import { decideUpdate, updateBlockedByOutbox } from './decide';

const release = (over: Partial<MobileRelease> = {}): MobileRelease => ({
  versionCode: 2,
  versionName: '1.0.1',
  sha256: 'a'.repeat(64),
  sizeBytes: 1000,
  required: false,
  minRequiredVersionCode: 1,
  publishedAt: '2026-12-14T00:00:00Z',
  ...over,
});

const decide = (
  currentVersionCode: number,
  over: Partial<MobileRelease> = {},
  snoozedOn: string | null = null,
  today = '2026-12-14',
) =>
  decideUpdate({
    currentVersionCode,
    lookup: { status: 'found', release: release(over) },
    snoozedOn,
    today,
  });

describe('무선 갱신 판정', () => {
  it('서버 versionCode 가 현재보다 크면 optional', () => {
    const r = release({ versionCode: 2 });
    expect(decide(1)).toEqual({ kind: 'optional', release: r, snoozed: false });
  });

  it('현재 < minRequiredVersionCode 면 required', () => {
    const d = decide(1, { versionCode: 4, minRequiredVersionCode: 3 });
    expect(d.kind).toBe('required');
  });

  it('필수를 건너뛰었어도 required', () => {
    const d = decide(1, { versionCode: 3, required: false, minRequiredVersionCode: 2 });
    expect(d.kind).toBe('required');
  });

  it('현재가 min 이상이면 서버가 required 여도 optional', () => {
    const d = decide(3, { versionCode: 4, required: true, minRequiredVersionCode: 3 });
    expect(d.kind).toBe('optional');
  });

  it('서버 versionCode 가 현재 이하면 none', () => {
    expect(decide(2, { versionCode: 2 })).toEqual({ kind: 'none' });
    expect(decide(5, { versionCode: 2 })).toEqual({ kind: 'none' });
  });

  it('설치할 새 버전이 없으면 필수 기준이 높아도 none', () => {
    const d = decide(3, { versionCode: 3, required: true, minRequiredVersionCode: 4 });
    expect(d).toEqual({ kind: 'none' });
  });

  it('lookup none 이면 none', () => {
    const d = decideUpdate({ currentVersionCode: 1, lookup: { status: 'none' }, snoozedOn: null, today: '2026-12-14' });
    expect(d).toEqual({ kind: 'none' });
  });

  it('lookup failed 이면 check-failed', () => {
    const d = decideUpdate({ currentVersionCode: 1, lookup: { status: 'failed' }, snoozedOn: null, today: '2026-12-14' });
    expect(d).toEqual({ kind: 'check-failed' });
  });

  it('오늘 미룬 optional 은 snoozed true, 어제 미룬 것은 false', () => {
    expect(decide(1, {}, '2026-12-14', '2026-12-14')).toMatchObject({ kind: 'optional', snoozed: true });
    expect(decide(1, {}, '2026-12-14', '2026-12-15')).toMatchObject({ kind: 'optional', snoozed: false });
  });

  it('하노이 자정에 공장 날짜가 바뀌면 전날 미룬 것은 풀린다', () => {
    const before = plantToday(new Date('2026-12-14T16:59:00Z'));
    const after = plantToday(new Date('2026-12-14T17:00:00Z'));
    expect(before).toBe('2026-12-14');
    expect(after).toBe('2026-12-15');
    expect(decide(1, {}, before, before)).toMatchObject({ snoozed: true });
    expect(decide(1, {}, before, after)).toMatchObject({ snoozed: false });
  });

  it('required 는 미뤄도 snoozed false', () => {
    const d = decide(1, { versionCode: 4, minRequiredVersionCode: 3 }, '2026-12-14', '2026-12-14');
    expect(d).toMatchObject({ kind: 'required', snoozed: false });
  });

  it('updateBlockedByOutbox: 0 → false, 1 → true', () => {
    expect(updateBlockedByOutbox(0)).toBe(false);
    expect(updateBlockedByOutbox(1)).toBe(true);
  });
});
