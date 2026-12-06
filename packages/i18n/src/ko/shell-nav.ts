/**
 * 관리웹 사이드바의 **조작 문구**.
 *
 * 화면 이름과 묶음 이름은 여기 없다 - 그것은 차례와 배치 근거가 함께 사는
 * apps/web/src/app/nav-tree.ts 가 갖는다. 여기 있는 것은 검색·접기처럼
 * 사람이 사이드바에 하는 일의 이름뿐이다.
 */
export const shellNav = {
  search: {
    /*
     * 보이는 라벨을 두지 않는다 - 사이드바에서 한 줄이 비싸다. 접근명으로만 쓴다. 보이는 흐린 글과 같은 말로 둔다 —
     * 흐린 글만 「메뉴 검색」으로 줄이고 이 이름이 옛말로 남아 읽는 이름과 보이는 글자가 갈렸다(#1914).
     */
    label: '메뉴 검색',
    /* 사이드바 200px 에서 잘리지 않게 줄였다(사용자 지시 2026-12-05 · 「화면 이름으로 찾기」). */
    placeholder: '메뉴 검색',
    /* 맞는 것이 없을 때. 「없다」로 끝내지 않고 무엇을 하면 되는지 말한다. */
    empty: '일치하는 화면이 없습니다. 이름의 일부만 입력해 보세요.',
  },
  /** 「검사 조회·판정」 줄·IQC 탭의 대기 배지 접근명(피처 002, US4). 줄이지 않은 실제 수다. */
  iqcPending: (count: number) => `IQC 대기 ${String(count)}건`,
  /** PQC · OQC 탭의 대기 배지 접근명(사용자 지시 2026-10-29 · #197). */
  pqcPending: (count: number) => `PQC 대기 ${String(count)}건`,
  oqcPending: (count: number) => `OQC 대기 ${String(count)}건`,
  /** 「검사 조회·판정」 메뉴 줄 — IQC · PQC · OQC 대기 합(사용자 지시 2026-10-30). */
  inspectionPending: (count: number) => `검사 대기 ${String(count)}건`,
  approvalPending: (count: number) => `결재 대기 ${String(count)}건`,
  notificationUnread: (count: number) => `미확인 알림 ${String(count)}건`,
  group: {
    /*
     * 묶음 손잡이의 접근명. 펼쳤는지는 aria-expanded 가 말하므로 여기 넣지 않는다 -
     * 넣으면 같은 말을 두 번 하고 음성 제어에서 이름이 상태에 따라 바뀐다.
     * 항목 수는 넣는다 - 접힌 묶음은 이름만 남아 누르기 전에는 안을 알 수 없다.
     */
    name: (label: string, count: number) => `${label} (화면 ${count}개)`,
    /** 닫힌 묶음 안에 대기 작업이 있다는 점의 접근명(피처 002 — IQC 대기). */
    hasWork: '대기 작업 있음',
  },
  version: {
    /*
     * 탑바 시스템 이름 옆 뱃지의 **읽어 주는 이름**(#1320). 보이는 글자는 `v0.3.10` 만이라,
     * 숫자만 들으면 무엇의 값인지 모르는 쪽을 위해 여기에 「버전」을 붙인다.
     */
    release: (version: string) => `버전 ${version}`,
    /* 릴리스 태그 없이 만든 빌드 - 빈칸이나 「알 수 없음」 대신 무엇인지 말한다. */
    dev: '개발 빌드',
  },
} as const;
