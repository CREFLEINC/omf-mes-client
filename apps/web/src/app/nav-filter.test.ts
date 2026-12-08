import { describe, expect, it } from 'vitest';

import { toWebAccess, type WebAccess } from '../patterns/web-access';
import {
  filterNavGroups,
  filterNavGroupsByAccess,
  hasNoNavMatch,
  isNavEntryAllowed,
  matchesNavEntry,
} from './nav-filter';
import { NAV_GROUPS, type NavEntry, type NavGroup } from './nav-tree';

/**
 * 사이드바 거르기(`nav-filter.ts`)를 **합성 트리**로 잰다.
 *
 * ⭐ **실제 트리를 쓰지 않는다.** 실제 트리로 재면 항목 이름이 바뀔 때마다 이 감지기가 깨지고,
 * 깨진 까닭이 「거르는 규칙이 틀렸다」인지 「이름이 바뀌었다」인지 갈리지 않는다. 화면에 그려진
 * 모양은 `layout.test.tsx` 의 검색·권한 감지기가 잰다.
 */

const PLAIN: NavEntry = { to: '/plain', icon: 'p', label: '평범한 화면', labelVi: 'Plain' };

/** 탭 묶음 — 묶음 이름과 탭 이름이 서로 다른 글자를 갖게 지었다(어느 쪽으로 걸렸는지 가르려고). */
const HUB: NavEntry = {
  to: '/hub/first',
  icon: 'h',
  label: '공구 묶음',
  labelVi: 'Tool hub',
  tabs: [
    { to: '/hub/first', label: '첫째 마스터', labelVi: 'First master' },
    { to: '/hub/second', label: '둘째 환산', labelVi: 'Second conversion' },
    { to: '/hub/third', label: '셋째 환산', labelVi: 'Third conversion' },
  ],
};

const GROUPS: readonly NavGroup[] = [
  { label: '가 섹션', labelVi: 'Section A', icon: 'a', items: [PLAIN, HUB] },
  {
    label: '나 섹션',
    labelVi: 'Section B',
    icon: 'b',
    items: [{ to: '/other', icon: 'o', label: '다른 화면', labelVi: 'Other' }],
  },
];

/** 허용 주소 목록으로 권한을 세운다 — `toWebAccess` 의 코드 대조는 `patterns/web-access` 가 잰다. */
const allowing = (...paths: string[]): WebAccess => ({
  state: 'ready',
  allows: (path) => paths.includes(path),
});

describe('filterNavGroups — 탭 묶음 검색', () => {
  it('빈 검색어는 원본을 같은 참조로 돌려준다', () => {
    expect(filterNavGroups(GROUPS, '   ')).toBe(GROUPS);
  });

  /**
   * ⭐ **묶음 이름으로만 걸리면 묶음의 화면(탭)이 모두 선다** — 검색 결과에는 묶음 줄이 서지 않는다(omf-all-around#465).
   */
  it('묶음 이름으로만 걸리면 묶음 줄 대신 그 묶음의 탭이 모두 선다', () => {
    const result = filterNavGroups(GROUPS, '공구');

    expect(result).toHaveLength(1);
    expect(result[0]?.items.map((item) => [item.to, item.label, item.icon])).toEqual([
      ['/hub/first', '첫째 마스터', 'h'],
      ['/hub/second', '둘째 환산', 'h'],
      ['/hub/third', '셋째 환산', 'h'],
    ]);
  });

  /**
   * ⭐ **탭 이름으로 걸리면 걸린 탭만 제 주소로 선다.** 묶음 이름만 서면 걸린 글자가 화면에 없어
   * 왜 걸렸는지 읽을 수 없다. 걸리지 않은 형제 탭은 서지 않고, 탭은 묶음의 아이콘을 물려받는다.
   */
  it('탭 이름으로 걸리면 걸린 탭들이 묶음의 아이콘으로 펼쳐져 선다', () => {
    const result = filterNavGroups(GROUPS, '환산');

    expect(result.map((group) => group.label)).toEqual(['가 섹션']);
    expect(result[0]?.items).toEqual([
      /* 보이는 이름은 탭(화면) 이름만이다(omf-all-around#465) — 묶음 이름을 붙이면 사이드바 폭에서 화면 이름이 잘린다. */
      {
        to: '/hub/second',
        label: '둘째 환산',
        labelVi: 'Second conversion',
        icon: 'h',
      },
      {
        to: '/hub/third',
        label: '셋째 환산',
        labelVi: 'Third conversion',
        icon: 'h',
      },
    ]);
  });

  /**
   * 묶음 이름과 탭 이름이 둘 다 걸리면 **걸린 탭만** 선다 — 묶음 줄과 같은 화면이 두 번 서지 않는다
   * (omf-all-around#465 · 「품목」에 「품목·BOM 정보」와 「품목」이 함께 서던 것).
   */
  it('묶음 이름과 탭 이름이 함께 걸리면 걸린 탭만 선다', () => {
    const both: NavEntry = { ...HUB, label: '환산 묶음' };
    const result = filterNavGroups(
      [{ label: '가 섹션', labelVi: 'A', icon: 'a', items: [both] }],
      '환산',
    );

    expect(result[0]?.items.map((item) => [item.to, item.label])).toEqual([
      ['/hub/second', '둘째 환산'],
      ['/hub/third', '셋째 환산'],
    ]);
  });

  /**
   * 화면 안 탭(`screenTabLinks` · omf-all-around#465)도 탭 묶음의 탭처럼 탭 이름으로 선다 — 「설비」가
   * 「생산라인 관리」 화면 안 탭이라 검색에서 빠지던 것을 막는다. 주소는 그 탭을 여는 주소 그대로다.
   */
  it('화면 안 탭 이름으로 걸리면 그 탭이 제 이름으로 선다', () => {
    const screen: NavEntry = {
      to: '/screen',
      icon: 's',
      label: '라인 화면',
      labelVi: 'Line screen',
      screenTabs: true,
      screenTabLinks: [
        { to: '/screen', label: '라인', labelVi: 'Line' },
        { to: '/screen?view=machine', label: '기계', labelVi: 'Machine' },
      ],
    };
    const groups: readonly NavGroup[] = [
      { label: '가 섹션', labelVi: 'A', icon: 'a', items: [screen] },
    ];

    expect(filterNavGroups(groups, '기계')[0]?.items).toEqual([
      {
        to: '/screen?view=machine',
        icon: 's',
        label: '기계',
        labelVi: 'Machine',
      },
    ]);
    expect(hasNoNavMatch([screen], '기계')).toBe(false);
    /* 항목 이름도 걸리면 걸린 탭만 선다 — 항목 줄과 같은 화면이 두 번 서지 않는다. */
    expect(filterNavGroups(groups, '라인')[0]?.items.map((item) => [item.to, item.label])).toEqual([
      ['/screen', '라인'],
    ]);
    /* 항목 이름만 걸리면 화면 안 탭이 모두 선다. */
    expect(filterNavGroups(groups, '화면')[0]?.items.map((item) => item.label)).toEqual([
      '라인',
      '기계',
    ]);
  });

  /** 띄어쓰기 · 가운뎃점을 가리지 않는다(omf-all-around#465) — 「역할 권한 관리」로 「역할·권한 관리」를 찾는다. */
  it('띄어쓰기와 가운뎃점을 가리지 않고 찾는다', () => {
    const hub: NavEntry = {
      ...HUB,
      label: '연동 현황·이력',
      tabs: [
        { to: '/hub/first', label: '연동 현황·이력', labelVi: 'Sync' },
        { to: '/hub/second', label: '역할·권한 관리', labelVi: 'Roles' },
      ],
    };
    const groups: readonly NavGroup[] = [
      { label: '가 섹션', labelVi: 'A', icon: 'a', items: [hub] },
    ];

    expect(filterNavGroups(groups, '역할 권한 관리')[0]?.items.map((item) => item.label)).toEqual([
      '역할·권한 관리',
    ]);
    expect(filterNavGroups(groups, '연동현황 이력')[0]?.items.map((item) => item.label)).toEqual([
      '연동 현황·이력',
    ]);
    expect(hasNoNavMatch([hub], '역할권한')).toBe(false);
  });

  it('묶음 밖 항목은 종전대로 제 이름으로 걸린다', () => {
    expect(filterNavGroups(GROUPS, '평범')[0]?.items).toEqual([PLAIN]);
  });

  it('맞는 것이 없는 섹션은 빠진다', () => {
    expect(filterNavGroups(GROUPS, '다른').map((group) => group.label)).toEqual(['나 섹션']);
  });

  /** 대소문자·둘레 공백을 고른다 — 라벨에 영문이 섞여 있다. 탭 이름에도 같은 규칙이 선다. */
  it('탭 이름도 대소문자와 둘레 공백을 가리지 않는다', () => {
    const hub: NavEntry = {
      ...HUB,
      tabs: [
        { to: '/hub/first', label: 'IQC 기준', labelVi: 'IQC' },
        { to: '/hub/second', label: 'PQC 기준', labelVi: 'PQC' },
      ],
    };
    const result = filterNavGroups(
      [{ label: '가 섹션', labelVi: 'A', icon: 'a', items: [hub] }],
      '  pqc ',
    );

    expect(result[0]?.items.map((item) => item.to)).toEqual(['/hub/second']);
  });
});

describe('hasNoNavMatch — 탭 묶음', () => {
  /** 탭 이름으로만 걸려도 「하나도 없다」가 아니다 — 그러면 결과 옆에 「없음」 안내가 함께 선다. */
  it('탭 이름으로만 걸려도 결과가 있다고 본다', () => {
    expect(hasNoNavMatch([HUB], '둘째')).toBe(false);
  });

  it('묶음 이름으로 걸려도 결과가 있다고 본다', () => {
    expect(hasNoNavMatch([HUB], '공구')).toBe(false);
  });

  it('아무것도 걸리지 않으면 없다고 본다', () => {
    expect(hasNoNavMatch([HUB, PLAIN], '없는 이름')).toBe(true);
  });

  it('빈 검색어는 「없다」가 아니다', () => {
    expect(hasNoNavMatch([], '')).toBe(false);
  });
});

describe('matchesNavEntry', () => {
  it('빈 검색어면 늘 걸린다', () => {
    expect(matchesNavEntry(PLAIN, '')).toBe(true);
  });

  it('이름의 일부로 걸린다', () => {
    expect(matchesNavEntry(PLAIN, '평범')).toBe(true);
    expect(matchesNavEntry(PLAIN, '다른')).toBe(false);
  });
});

describe('filterNavGroupsByAccess — 탭 묶음', () => {
  /** 판정할 근거가 없으면 거르지 않는다 — 원본을 그대로 돌려준다. */
  it('권한을 모르면 원본을 같은 참조로 돌려준다', () => {
    expect(filterNavGroupsByAccess(GROUPS, { state: 'unknown', allows: () => false })).toBe(GROUPS);
  });

  it('탭을 전부 볼 수 있으면 묶음이 그대로 남는다', () => {
    const result = filterNavGroupsByAccess(
      GROUPS,
      allowing('/plain', '/hub/first', '/hub/second', '/hub/third', '/other'),
    );

    expect(result[0]?.items[1]).toEqual(HUB);
  });

  /**
   * ⭐ **볼 수 있는 탭만 남기고, 그 첫 탭으로 건다.** 첫 탭을 못 보는 사람에게 묶음 주소(첫 탭)를
   * 그대로 걸면 누르는 순간 막힌 화면이 선다.
   */
  it('볼 수 있는 탭만 남기고 묶음 주소를 볼 수 있는 첫 탭으로 바꿔 건다', () => {
    const result = filterNavGroupsByAccess(GROUPS, allowing('/hub/second', '/hub/third'));

    expect(result.map((group) => group.label)).toEqual(['가 섹션']);
    expect(result[0]?.items).toEqual([
      {
        ...HUB,
        to: '/hub/second',
        tabs: [
          { to: '/hub/second', label: '둘째 환산', labelVi: 'Second conversion' },
          { to: '/hub/third', label: '셋째 환산', labelVi: 'Third conversion' },
        ],
      },
    ]);
  });

  /** 한 탭만 남아도 묶음 줄은 선다 — 그 한 탭을 건다(탭 막대를 세울지는 셸이 정한다). */
  it('한 탭만 볼 수 있으면 그 탭 하나를 품은 묶음으로 남는다', () => {
    const result = filterNavGroupsByAccess(GROUPS, allowing('/hub/third'));

    expect(result[0]?.items).toEqual([
      {
        ...HUB,
        to: '/hub/third',
        tabs: [{ to: '/hub/third', label: '셋째 환산', labelVi: 'Third conversion' }],
      },
    ]);
  });

  /** 볼 수 있는 탭이 없으면 묶음째 감춘다 — 누를 곳이 없는 줄을 세우지 않는다. */
  it('볼 수 있는 탭이 하나도 없으면 묶음이 빠진다', () => {
    const result = filterNavGroupsByAccess(GROUPS, allowing('/plain'));

    expect(result[0]?.items).toEqual([PLAIN]);
  });

  /**
   * ⚠ **묶음 자신의 주소로 판정하지 않는다.** 묶음 주소(첫 탭)가 막혀도 다른 탭이 열려 있으면
   * 묶음은 산다 — 묶음 주소로 재면 다른 탭으로 가는 길이 통째로 사라진다.
   */
  it('묶음 주소가 막혀도 다른 탭이 열려 있으면 묶음이 남는다', () => {
    const result = filterNavGroupsByAccess(GROUPS, allowing('/hub/second'));

    expect(result[0]?.items.map((item) => item.label)).toEqual(['공구 묶음']);
  });

  it('남은 항목이 없는 섹션은 빠진다', () => {
    expect(filterNavGroupsByAccess(GROUPS, allowing('/other')).map((group) => group.label)).toEqual(
      ['나 섹션'],
    );
  });

  /** 권한으로 거른 결과를 검색하면 볼 수 없는 탭은 검색으로도 되살아나지 않는다. */
  it('권한으로 거른 뒤 검색하면 볼 수 없는 탭이 걸리지 않는다', () => {
    const allowed = filterNavGroupsByAccess(GROUPS, allowing('/hub/second'));

    expect(filterNavGroups(allowed, '셋째')).toEqual([]);
    expect(filterNavGroups(allowed, '둘째')[0]?.items.map((item) => item.to)).toEqual([
      '/hub/second',
    ]);
  });
});

describe('isNavEntryAllowed', () => {
  it('항목 주소로 판정한다', () => {
    expect(isNavEntryAllowed(PLAIN, allowing('/plain'))).toBe(true);
    expect(isNavEntryAllowed(PLAIN, allowing('/other'))).toBe(false);
  });
});

describe('filterNavGroupsByAccess — 옛 화면을 품은 항목(`alsoFor`)', () => {
  const MERGED: NavEntry = {
    to: '/merged',
    icon: 'm',
    label: '합친 화면',
    labelVi: 'Merged',
    alsoFor: ['/old/register', '/old/post'],
  };
  const MERGED_GROUPS: readonly NavGroup[] = [
    { label: '합친 섹션', labelVi: 'Merged section', icon: 'm', items: [MERGED] },
  ];

  /** 화면을 합쳐도 옛 화면 권한만 가진 사람이 메뉴를 잃지 않는다 — 그 일을 이 화면에서 한다. */
  it('제 주소를 못 봐도 품은 옛 화면 하나를 볼 수 있으면 선다', () => {
    expect(filterNavGroupsByAccess(MERGED_GROUPS, allowing('/old/post'))[0]?.items).toEqual([
      MERGED,
    ]);
    expect(isNavEntryAllowed(MERGED, allowing('/old/register'))).toBe(true);
  });

  it('제 주소도 옛 화면도 못 보면 빠진다', () => {
    expect(filterNavGroupsByAccess(MERGED_GROUPS, allowing('/plain'))).toEqual([]);
    expect(isNavEntryAllowed(MERGED, allowing('/plain'))).toBe(false);
  });
});

/* 피처 012 T064 · FR-024 — 「출하 취소(송신 전)」(W-04-12)만 가진 역할에게도 출하 예정 목록(W-04-02) 메뉴가 선다. */
describe('filterNavGroupsByAccess — 피처 012 출하 예정 목록', () => {
  const shipmentEntries = (permissions: readonly string[]) =>
    filterNavGroupsByAccess(NAV_GROUPS, toWebAccess(permissions))
      .flatMap((group) => group.items)
      .map((entry) => entry.to);

  it('US5-5·Q15 W-04-12 만 가진 역할에게 W-04-02 메뉴가 선다(역할 저장값은 그대로)', () => {
    expect(shipmentEntries(['W-04-12'])).toContain('/shipment/shipment-schedule');
  });

  it('US5-2 출하 내역(W-04-12) · 긴급 직행(W-04-05) 항목은 권한이 있어도 메뉴에 없다', () => {
    const entries = shipmentEntries(['W-04-02', 'W-04-05', 'W-04-12']);

    expect(entries).toContain('/shipment/shipment-schedule');
    expect(entries).not.toContain('/shipment/shipment-confirm');
    expect(entries).not.toContain('/shipment/expedited-shipment');
  });

  it('둘 다 없으면 W-04-02 메뉴가 서지 않는다', () => {
    expect(shipmentEntries(['W-04-01'])).not.toContain('/shipment/shipment-schedule');
  });
});
