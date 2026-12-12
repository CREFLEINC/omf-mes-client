import { describe, expect, it } from 'vitest';

import { partnerRoleFixtures } from './fixtures';
import {
  isSamePartnerRoleSelection,
  releasedPartnerRoles,
  toPartnerRoleChoices,
  toPartnerRoleDraft,
  toPartnerRoleOptions,
  toPartnerRolesPayload,
  togglePartnerRole,
  type PartnerRoleRow,
} from './partner-role-draft';
import { PARTNER_ROLE_CODES } from './partner-role-vocab';

const UNKNOWN_CODE = 'SAMPLE-ROLE-X';

const codesOf = (options: readonly { roleTypeCode: string }[]): string[] =>
  options.map((option) => option.roleTypeCode);

describe('toPartnerRoleDraft — 서버가 준 역할에서 초안을 세운다', () => {
  it('코드만 들고 다닌다 — 치환 본문에 코드 말고 실을 자리가 없다', () => {
    expect(toPartnerRoleDraft(partnerRoleFixtures)).toEqual([
      UNKNOWN_CODE,
      PARTNER_ROLE_CODES.disposal,
      PARTNER_ROLE_CODES.customer,
    ]);
  });

  it('같은 코드가 두 번 와도 한 번만 담는다', () => {
    const roles: PartnerRoleRow[] = [
      { roleTypeCode: PARTNER_ROLE_CODES.supplier },
      { roleTypeCode: PARTNER_ROLE_CODES.supplier },
    ];

    expect(toPartnerRoleDraft(roles)).toEqual([PARTNER_ROLE_CODES.supplier]);
  });

  it('역할이 하나도 없으면 빈 초안이다', () => {
    expect(toPartnerRoleDraft([])).toEqual([]);
  });
});

describe('togglePartnerRole — 체크칸 하나를 켜고 끈다', () => {
  it('꺼져 있던 역할을 켠다', () => {
    expect(togglePartnerRole([PARTNER_ROLE_CODES.customer], PARTNER_ROLE_CODES.supplier)).toEqual([
      PARTNER_ROLE_CODES.customer,
      PARTNER_ROLE_CODES.supplier,
    ]);
  });

  it('켜져 있던 역할을 끈다', () => {
    expect(
      togglePartnerRole(
        [PARTNER_ROLE_CODES.customer, PARTNER_ROLE_CODES.supplier],
        PARTNER_ROLE_CODES.customer,
      ),
    ).toEqual([PARTNER_ROLE_CODES.supplier]);
  });

  it('어휘 밖 역할도 끌 수 있다', () => {
    expect(togglePartnerRole([UNKNOWN_CODE], UNKNOWN_CODE)).toEqual([]);
  });

  it('받은 배열을 고치지 않는다', () => {
    const selected = [PARTNER_ROLE_CODES.customer];

    togglePartnerRole(selected, PARTNER_ROLE_CODES.supplier);

    expect(selected).toEqual([PARTNER_ROLE_CODES.customer]);
  });
});

describe('isSamePartnerRoleSelection — 고친 것이 있는가', () => {
  it('순서가 달라도 같은 집합이면 같다', () => {
    expect(
      isSamePartnerRoleSelection(
        [PARTNER_ROLE_CODES.customer, PARTNER_ROLE_CODES.disposal],
        [PARTNER_ROLE_CODES.disposal, PARTNER_ROLE_CODES.customer],
      ),
    ).toBe(true);
  });

  it('하나가 빠지면 다르다', () => {
    expect(
      isSamePartnerRoleSelection(
        [PARTNER_ROLE_CODES.customer],
        [PARTNER_ROLE_CODES.customer, PARTNER_ROLE_CODES.disposal],
      ),
    ).toBe(false);
  });

  it('하나가 늘면 다르다', () => {
    expect(
      isSamePartnerRoleSelection(
        [PARTNER_ROLE_CODES.customer, PARTNER_ROLE_CODES.disposal],
        [PARTNER_ROLE_CODES.customer],
      ),
    ).toBe(false);
  });

  it('둘 다 비면 같다', () => {
    expect(isSamePartnerRoleSelection([], [])).toBe(true);
  });
});

describe('toPartnerRoleOptions — 체크칸으로 설 역할 목록', () => {
  it('어휘 다섯이 결정된 차례로 서고 어휘 밖 코드가 뒤에 붙는다', () => {
    expect(codesOf(toPartnerRoleOptions(partnerRoleFixtures))).toEqual([
      PARTNER_ROLE_CODES.customer,
      PARTNER_ROLE_CODES.supplier,
      PARTNER_ROLE_CODES.subcontractor,
      PARTNER_ROLE_CODES.disposal,
      PARTNER_ROLE_CODES.other,
      UNKNOWN_CODE,
    ]);
  });

  it('붙은 역할이 하나도 없어도 어휘 다섯은 전부 선다', () => {
    expect(toPartnerRoleOptions([])).toHaveLength(5);
  });

  it('어휘 안의 역할은 이 화면의 표시명으로 푼다', () => {
    const options = toPartnerRoleOptions([]);

    expect(options.map((option) => option.label)).toEqual([
      '고객사',
      '공급사',
      '외주 제작사',
      '폐기 업체',
      '기타',
    ]);
  });

  it('어휘 밖 역할은 서버가 준 이름으로 풀고 모르는 역할로 표시한다', () => {
    const unknown = toPartnerRoleOptions(partnerRoleFixtures).at(-1);

    expect(unknown).toEqual({
      roleTypeCode: UNKNOWN_CODE,
      label: '샘플 역할 엑스',
      isKnown: false,
    });
  });

  it('어휘 안의 역할에는 모르는 역할 표시가 붙지 않는다', () => {
    const known = toPartnerRoleOptions(partnerRoleFixtures).slice(0, 5);

    expect(known.every((option) => option.isKnown)).toBe(true);
  });

  it('같은 어휘 밖 코드가 두 번 와도 체크칸은 하나다', () => {
    const roles: PartnerRoleRow[] = [
      { roleTypeCode: UNKNOWN_CODE, roleTypeName: '샘플 역할 엑스' },
      { roleTypeCode: UNKNOWN_CODE, roleTypeName: '샘플 역할 엑스' },
    ];

    expect(codesOf(toPartnerRoleOptions(roles))).toHaveLength(6);
  });
});

describe('toPartnerRoleChoices — 지금 체크된 상태', () => {
  it('초안에 있는 역할이 체크돼 있고 나머지는 꺼져 있다', () => {
    const baseline = toPartnerRoleDraft(partnerRoleFixtures);
    const checked = toPartnerRoleChoices(partnerRoleFixtures, baseline)
      .filter((choice) => choice.isSelected)
      .map((choice) => choice.roleTypeCode);

    expect(checked).toEqual([
      PARTNER_ROLE_CODES.customer,
      PARTNER_ROLE_CODES.disposal,
      UNKNOWN_CODE,
    ]);
  });

  it('선택을 바꾸면 체크 상태가 따라온다', () => {
    const choices = toPartnerRoleChoices(partnerRoleFixtures, [PARTNER_ROLE_CODES.supplier]);

    expect(
      choices.filter((choice) => choice.isSelected).map((choice) => choice.roleTypeCode),
    ).toEqual([PARTNER_ROLE_CODES.supplier]);
  });
});

const VOCABULARY_ONLY_ROLES: PartnerRoleRow[] = [
  { roleTypeCode: PARTNER_ROLE_CODES.customer, roleTypeName: null },
  { roleTypeCode: PARTNER_ROLE_CODES.disposal, roleTypeName: '폐기처리' },
];

describe('releasedPartnerRoles — 저장하면 해제되는 역할 (결정 10)', () => {
  it('체크를 끈 역할만 나온다', () => {
    const released = releasedPartnerRoles(VOCABULARY_ONLY_ROLES, [PARTNER_ROLE_CODES.disposal]);

    expect(codesOf(released)).toEqual([PARTNER_ROLE_CODES.customer]);
  });

  it('어휘 밖 역할을 끄면 그 이름이 해제 목록에 든다', () => {
    const released = releasedPartnerRoles(partnerRoleFixtures, [
      PARTNER_ROLE_CODES.customer,
      PARTNER_ROLE_CODES.disposal,
    ]);

    expect(released).toEqual([
      { roleTypeCode: UNKNOWN_CODE, label: '샘플 역할 엑스', isKnown: false },
    ]);
  });

  it('어휘 밖 역할은 체크를 유지해도 해제 목록에 선다 — 계약이 실을 수 없게 했다', () => {
    const released = releasedPartnerRoles(
      partnerRoleFixtures,
      toPartnerRoleDraft(partnerRoleFixtures),
    );

    expect(codesOf(released)).toEqual([UNKNOWN_CODE]);
  });

  it('새로 켠 역할은 해제 목록에 들지 않는다', () => {
    const baseline = toPartnerRoleDraft(VOCABULARY_ONLY_ROLES);
    const released = releasedPartnerRoles(VOCABULARY_ONLY_ROLES, [
      ...baseline,
      PARTNER_ROLE_CODES.supplier,
    ]);

    expect(released).toEqual([]);
  });

  it('전부 끄면 붙어 있던 역할이 전부 표시 차례대로 나온다', () => {
    expect(codesOf(releasedPartnerRoles(partnerRoleFixtures, []))).toEqual([
      PARTNER_ROLE_CODES.customer,
      PARTNER_ROLE_CODES.disposal,
      UNKNOWN_CODE,
    ]);
  });

  it('어휘 안의 역할을 그대로 두면 해제되는 역할이 없다', () => {
    expect(
      releasedPartnerRoles(VOCABULARY_ONLY_ROLES, toPartnerRoleDraft(VOCABULARY_ONLY_ROLES)),
    ).toEqual([]);
  });

  it('붙어 있지 않던 역할을 껐다 켜도 해제 목록에 들지 않는다', () => {
    expect(releasedPartnerRoles([], [])).toEqual([]);
  });
});

describe('toPartnerRolesPayload — 통째 교체 본문', () => {
  it('어휘 다섯의 차례로 싣는다', () => {
    const payload = toPartnerRolesPayload(partnerRoleFixtures, [
      PARTNER_ROLE_CODES.disposal,
      PARTNER_ROLE_CODES.customer,
    ]);

    expect(payload).toEqual({
      roleTypeCodes: [PARTNER_ROLE_CODES.customer, PARTNER_ROLE_CODES.disposal],
    });
  });

  it('체크하지 않은 어휘는 싣지 않는다', () => {
    const payload = toPartnerRolesPayload(partnerRoleFixtures, [PARTNER_ROLE_CODES.supplier]);

    expect(payload.roleTypeCodes).toEqual([PARTNER_ROLE_CODES.supplier]);
  });

  it('중복을 싣지 않는다', () => {
    const payload = toPartnerRolesPayload(partnerRoleFixtures, [
      PARTNER_ROLE_CODES.customer,
      PARTNER_ROLE_CODES.customer,
    ]);

    expect(payload.roleTypeCodes).toEqual([PARTNER_ROLE_CODES.customer]);
  });

  it('전부 끄면 빈 배열을 싣는다', () => {
    expect(toPartnerRolesPayload(partnerRoleFixtures, []).roleTypeCodes).toEqual([]);
  });

  it('체크돼 있어도 어휘 밖 코드는 싣지 않는다 — 서버가 400으로 거절한다', () => {
    const payload = toPartnerRolesPayload(partnerRoleFixtures, [
      UNKNOWN_CODE,
      PARTNER_ROLE_CODES.customer,
    ]);

    expect(payload.roleTypeCodes).toEqual([PARTNER_ROLE_CODES.customer]);
  });

  it('본문에서 빠진 어휘 밖 코드는 반드시 해제 목록에 선다', () => {
    const selected = toPartnerRoleDraft(partnerRoleFixtures);
    const sent = new Set<string>(
      toPartnerRolesPayload(partnerRoleFixtures, selected).roleTypeCodes,
    );
    const released = new Set(codesOf(releasedPartnerRoles(partnerRoleFixtures, selected)));

    for (const code of selected) {
      expect(sent.has(code) || released.has(code)).toBe(true);
    }
    expect(sent.has(UNKNOWN_CODE)).toBe(false);
    expect(released.has(UNKNOWN_CODE)).toBe(true);
  });

  it.each(['customer', 'CUSTOMER_X', 'CUST OMER', 'toString'])(
    '어휘와 비슷하기만 한 코드(%s)도 싣지 않는다',
    (code) => {
      const roles: PartnerRoleRow[] = [{ roleTypeCode: code }];

      expect(toPartnerRolesPayload(roles, [code]).roleTypeCodes).toEqual([]);
    },
  );
});
