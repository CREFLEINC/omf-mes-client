import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  type XrfMaterialFormValues,
  formValuesFrom,
  limitFieldKey,
  newLimitDraft,
  toXrfMaterialWrite,
  validateXrfMaterial,
  withoutLimitErrors,
} from './material-form';

const tf = messages.xrfMaterial.form;

const values = (patch: Partial<XrfMaterialFormValues> = {}): XrfMaterialFormValues => ({
  materialCode: 'RESIN-PE',
  materialName: '수지 · PE',
  nameVi: '',
  limits: [newLimitDraft('Cr', '700'), newLimitDraft('Cd', '70')],
  ...patch,
});

describe('XRF 재질 입력', () => {
  it('코드 · 이름 · 원소 · 상한이 다 차면 오류가 없다', () => {
    expect(validateXrfMaterial(values())).toEqual({});
  });

  it('빈 코드 · 이름과 원소 0줄을 막는다', () => {
    expect(
      validateXrfMaterial(values({ materialCode: ' ', materialName: '', limits: [] })),
    ).toEqual({
      materialCode: tf.required,
      materialName: tf.required,
      limits: tf.limitsEmpty,
    });
  });

  it('줄마다 원소 빠짐 · 같은 원소 · 숫자 아닌 상한을 그 줄 칸에 단다', () => {
    const errors = validateXrfMaterial(
      values({
        limits: [
          newLimitDraft('Cr', '700'),
          newLimitDraft('Cr', '1e3'),
          newLimitDraft('', ''),
          newLimitDraft('Pb', '-1'),
        ],
      }),
    );

    expect(errors).toEqual({
      [limitFieldKey(1, 'elementCode')]: tf.duplicateElement,
      [limitFieldKey(1, 'upperLimitPpm')]: tf.ppmInvalid,
      [limitFieldKey(2, 'elementCode')]: tf.required,
      [limitFieldKey(2, 'upperLimitPpm')]: tf.required,
      [limitFieldKey(3, 'upperLimitPpm')]: tf.ppmInvalid,
    });
    expect(withoutLimitErrors({ ...errors, materialCode: 'x' })).toEqual({ materialCode: 'x' });
  });

  it('보낼 때 앞뒤 공백을 떼고 빈 베트남어 이름은 null, 상한은 숫자로 보낸다', () => {
    expect(
      toXrfMaterialWrite(
        values({
          materialCode: ' RESIN-PE ',
          limits: [newLimitDraft('Sb', ' 1000 '), newLimitDraft('Cd', '0.5')],
        }),
      ),
    ).toEqual({
      materialCode: 'RESIN-PE',
      materialName: '수지 · PE',
      nameVi: null,
      limits: [
        { elementCode: 'Sb', upperLimitPpm: 1000 },
        { elementCode: 'Cd', upperLimitPpm: 0.5 },
      ],
    });
  });

  it('재질을 고쳐 열면 서버 한도를 줄마다 글자로 채운다', () => {
    const form = formValuesFrom({
      xrfMaterialId: 1,
      materialCode: 'METAL-BRASS-ZINC',
      materialName: '금속 · BRASS-ZINC',
      nameVi: null,
      isActive: true,
      limits: [
        { elementCode: 'Cr', upperLimitPpm: 700 },
        { elementCode: 'Sb', upperLimitPpm: 1000 },
      ],
    });

    expect(form.nameVi).toBe('');
    expect(form.limits.map((row) => [row.elementCode, row.upperLimitPpm])).toEqual([
      ['Cr', '700'],
      ['Sb', '1000'],
    ]);
    expect(new Set(form.limits.map((row) => row.key)).size).toBe(2);
  });
});
