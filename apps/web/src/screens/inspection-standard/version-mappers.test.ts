import { describe, expect, it } from 'vitest';

import { inspectionPlanVersionFixtures } from './fixtures';
import type { VersionFormValues } from './types';
import {
  emptyVersionFormValues,
  isSameVersionValues,
  toVersionCreate,
  toVersionUpdate,
  versionToFormValues,
} from './version-mappers';

const filled: VersionFormValues = {
  effectiveFrom: '2026-08-01',
  effectiveTo: '2026-08-31',
  samplingMethodCode: 'PENDING',
  samplingRatio: '30',
  samplingQty: '',
  aqlValue: '1',
  aqlInspectionLevelCode: '',
  acceptanceNumber: '0',
  rejectionNumber: '2',
  guideText: '장갑 착용',
  inspectionMethodText: null,
};

describe('versionToFormValues', () => {
  it('계약의 값을 폼 문자열로 옮긴다', () => {
    expect(versionToFormValues(inspectionPlanVersionFixtures[0]!)).toEqual({
      effectiveFrom: '2026-08-01',
      effectiveTo: '',
      samplingMethodCode: 'PENDING',
      samplingRatio: '30',
      samplingQty: '',
      aqlValue: '',
      aqlInspectionLevelCode: '',
      acceptanceNumber: '0',
      rejectionNumber: '2',
      guideText: '',
      inspectionMethodText: '',
    });
  });

  it('지시문 한 칸을 옮긴다', () => {
    expect(
      versionToFormValues({ ...inspectionPlanVersionFixtures[0]!, guideText: '장갑 착용' }),
    ).toMatchObject({ guideText: '장갑 착용' });
    expect(
      versionToFormValues({ ...inspectionPlanVersionFixtures[0]!, guideText: null }),
    ).toMatchObject({ guideText: '' });
  });

  it('0은 빈 문자열이 되지 않는다', () => {
    expect(versionToFormValues(inspectionPlanVersionFixtures[0]!).acceptanceNumber).toBe('0');
  });

  it('소수 비율의 자릿수를 잃지 않는다', () => {
    expect(versionToFormValues(inspectionPlanVersionFixtures[1]!).samplingRatio).toBe('2.5');
  });

  it('비율 키가 없는 응답은 빈 문자열이 된다', () => {
    const { samplingRatio: _omitted, ...withoutRatio } = inspectionPlanVersionFixtures[0]!;

    expect(versionToFormValues(withoutRatio).samplingRatio).toBe('');
  });
});

describe('emptyVersionFormValues', () => {
  it('검사 방식은 전수검사, 합격 허용 불량 수는 0, 나머지 칸은 빈 폼을 만든다', () => {
    const { samplingMethodCode, acceptanceNumber, inspectionMethodText, ...rest } =
      emptyVersionFormValues();

    expect(samplingMethodCode).toBe('FULL_INSPECTION');
    expect(acceptanceNumber).toBe('0');
    expect(inspectionMethodText).toBeNull();
    expect(Object.values(rest).every((value) => value === '')).toBe(true);
  });
});

describe('toVersionUpdate', () => {
  it('폼 문자열을 계약의 숫자로 옮긴다', () => {
    expect(toVersionUpdate(filled)).toEqual({
      samplingMethodCode: 'PENDING',
      samplingRatio: 30,
      samplingQty: null,
      aqlValue: 1,
      aqlInspectionLevelCode: null,
      acceptanceNumber: 0,
      rejectionNumber: 1,
      guideText: '장갑 착용',
    });
  });

  it('검사 방법 글은 걷어 싣고, 칸이 없으면 싣지 않는다', () => {
    expect(
      toVersionUpdate({ ...filled, inspectionMethodText: ' Kiểm tra bằng mắt ' })
        .inspectionMethodText,
    ).toBe('Kiểm tra bằng mắt');
    expect(
      toVersionUpdate({ ...filled, inspectionMethodText: '  ' }).inspectionMethodText,
    ).toBeNull();
    expect('inspectionMethodText' in toVersionUpdate(filled)).toBe(false);
  });

  it('합격 허용 불량 수가 비면 불합격 판정 불량 수도 비운다', () => {
    expect(toVersionUpdate({ ...filled, acceptanceNumber: '' }).rejectionNumber).toBeNull();
  });

  it('AQL 샘플링이면 검사 수준을 싣고 판정 수는 null 로 보낸다', () => {
    const body = toVersionUpdate({
      ...filled,
      samplingMethodCode: 'AQL',
      samplingRatio: '',
      aqlValue: '0.4',
      aqlInspectionLevelCode: 'G-II',
    });

    expect(body).toMatchObject({
      aqlValue: 0.4,
      aqlInspectionLevelCode: 'G-II',
      acceptanceNumber: null,
      rejectionNumber: null,
    });
  });

  it('새 버전은 합격 허용 불량 수 0 으로 시작한다', () => {
    expect(emptyVersionFormValues()).toMatchObject({
      acceptanceNumber: '0',
      aqlValue: '',
      rejectionNumber: '',
    });
  });

  it('검사 주기 · 주기 값 · 주기 단위를 싣지 않는다', () => {
    const body = toVersionUpdate(filled);

    expect('inspectionFrequencyCode' in body).toBe(false);
    expect('frequencyIntervalValue' in body).toBe(false);
    expect('frequencyIntervalUomCode' in body).toBe(false);
  });

  it('안내 문구는 앞뒤 공백을 걷고, 비우면 널로 지운다(#252)', () => {
    expect(toVersionUpdate({ ...filled, guideText: '  도면 확인  ' }).guideText).toBe('도면 확인');
    expect(toVersionUpdate({ ...filled, guideText: '   ' }).guideText).toBeNull();
  });

  it('전수검사면 남아 있는 비율을 싣지 않는다', () => {
    expect(
      toVersionUpdate({ ...filled, samplingMethodCode: 'FULL_INSPECTION' }).samplingRatio,
    ).toBeNull();
  });

  it('비운 선택 값은 널로 보낸다', () => {
    const body = toVersionUpdate({
      ...filled,
      samplingRatio: '',
      aqlValue: '',
      acceptanceNumber: '',
      rejectionNumber: '',
    });

    expect(body.samplingRatio).toBeNull();
    expect(body.acceptanceNumber).toBeNull();
  });

  it('입력한 비율을 그대로 싣는다 — 100으로 곱하거나 나누지 않는다', () => {
    const body = toVersionUpdate({ ...filled, samplingRatio: '30' });

    expect(body.samplingRatio).toBe(30);
    expect(body.samplingRatio).not.toBe(0.3);
    expect(body.samplingRatio).not.toBe(3000);
  });

  it('소수 비율도 자릿수 그대로 싣는다', () => {
    expect(toVersionUpdate({ ...filled, samplingRatio: '30.5' }).samplingRatio).toBe(30.5);
    expect(toVersionUpdate({ ...filled, samplingRatio: '2.5' }).samplingRatio).toBe(2.5);
  });

  it('샘플 개수를 숫자로 싣고, 전수검사면 개수도 싣지 않는다', () => {
    const byQty = toVersionUpdate({ ...filled, samplingRatio: '', samplingQty: '5' });

    expect(byQty.samplingRatio).toBeNull();
    expect(byQty.samplingQty).toBe(5);
    expect(
      toVersionUpdate({ ...filled, samplingMethodCode: 'FULL_INSPECTION', samplingQty: '5' })
        .samplingQty,
    ).toBeNull();
  });

  it('기준 번호·판 번호·상태를 싣지 않는다', () => {
    const body = toVersionUpdate(filled) as unknown as Record<string, unknown>;

    expect('inspectionPlanId' in body).toBe(false);
    expect('planVersion' in body).toBe(false);
    expect('statusCode' in body).toBe(false);
  });
});

describe('toVersionCreate', () => {
  it('등록 본문에는 기준 번호가 실린다', () => {
    expect(toVersionCreate(filled, 3001).inspectionPlanId).toBe(3001);
  });

  it('등록 본문에도 판 번호와 상태를 싣지 않는다', () => {
    const body = toVersionCreate(filled, 3001) as unknown as Record<string, unknown>;

    expect('planVersion' in body).toBe(false);
    expect('statusCode' in body).toBe(false);
  });
});

describe('isSameVersionValues', () => {
  it('모든 칸이 같으면 같다고 본다', () => {
    expect(isSameVersionValues(filled, { ...filled })).toBe(true);
  });

  it('한 칸이라도 다르면 다르다고 본다', () => {
    expect(isSameVersionValues(filled, { ...filled, samplingRatio: '31' })).toBe(false);
    expect(isSameVersionValues(filled, { ...filled, effectiveTo: '' })).toBe(false);
  });
});
