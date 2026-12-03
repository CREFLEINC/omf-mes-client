import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * POP 탈출 경로 감지기 — **화면에 들어간 작업자가 나올 수 있는가**를 본다.
 *
 * ⛔ **렌더 테스트로는 잡히지 않는다.** `vitest.config.ts` 가 `css: false` 라 스타일이
 * 테스트에 도달하지 않는다 — 단추는 DOM 에 있고 눌리기까지 하므로 게이트가 전부 초록인 채로
 * **단말에서만 보이지 않는다.** 그래서 원문을 읽어 규칙 자체를 겨눈다(`pop-spacing.test.ts`
 * 와 같은 방식).
 *
 * 실측으로 겪은 것: 출하 실적의 라벨 모드가 액션 줄을 통째로 `display: none` 으로 숨겼는데
 * **되돌아가는 단추가 그 안에 있었다.** 개발용 브라우저는 새로고침으로 빠져나오지만 현장
 * 단말은 주소창이 없어 작업자가 갇힌다(88단계 2회차 · #1092). 그 화면(P-04-01)은 서버와 함께 걷어 냈다
 * (사용자 결정 2026-12-03) — 남은 감지는 긴 번호가 표 폭을 밀어내는지다.
 */
const read = (file: string): string =>
  readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

/*
 * ⛔ **긴 LOT 번호가 다른 열을 밀어내면 값이 화면 밖으로 나간다**(#1092).
 *
 * 이것도 렌더 테스트로는 잡히지 않는다 — 값은 DOM 에 다 있고 표도 멀쩡히 뜬다. 폭이 실제로
 * 어떻게 나뉘는지는 브라우저가 정하므로, 폭을 «못박았는지»를 원문으로 겨눈다.
 *
 * 현장에서 GS1 스캔값이 그대로 들어오면 LOT 이 32자를 넘는다. 공통 표(`pu-table`)는 짧은 칸을 글자만큼(`fit`)
 * 두는 자동 배치라, 번호 칸을 `fit` 으로 두려면 상한(`max-width`)을 못박아야 그 칸이 남의 폭을 가져가지 않는다.
 */
describe('POP 표 — 긴 번호가 다른 열을 밀어내지 않는다', () => {
  /*
   * 통일 본문(#295)의 표는 화면 CSS(`screens/<화면>/uniform.css`)가 번호 칸 상한을 못박는다. 옛 `pop.css` 규칙
   * (`.pop-repack-contents` · `.pop-split-row` · `.pop-slabel-table`)은 화면과 함께 걷었다. 구획 안
   * 스크롤 대신 표 높이에 맞춘 쪽 넘김을 쓰므로 「표가 0 으로 깔림」 감지는 쪽 크기(`useFitTableRows`, 최소 1)가 맡는다.
   */
  const cappedColumn = (scope: string, column: string): RegExp =>
    new RegExp(`\\.${scope}\\s+\\.pu-table\\s+td\\.${column}\\s*\\{[^}]*max-width:\\s*\\d+px`, 'u');

  it('분할 LOT 표가 LOT 번호 칸 폭을 못박는다 — 긴 번호가 끝 열을 밀어내지 않는다', () => {
    expect(read('src/screens/goods-issue-qr/uniform.css')).toMatch(
      cappedColumn('giq-table', 'giq-lotcol'),
    );
  });

  it('자재 관리 LOT 표 · 적재 위치 표도 번호(코드) 칸 폭을 못박는다', () => {
    // 자재 관리 LOT 표는 칸마다 값 하나(#295) — 번호 칸 머리에 폭(px)을 주고, 값 칸은 공통 표의
    // `max-width: 0` 말줄임을 그대로 받는다(풀어 버리면 긴 LOT 번호가 다른 칸을 밀어낸다).
    const mllCss = read('src/screens/pop-material-lot-label/uniform.css');
    expect(mllCss).toMatch(
      /\.mll-table\s+\.pu-table\s+th\.mll-lotcol\s*\{[^}]*(?<![-\w])width:\s*\d+px/u,
    );
    expect(mllCss).not.toMatch(/td\.mll-lotcol[^{]*\{[^}]*max-width:\s*none/u);
    expect(read('src/app/pop-uniform.css')).toMatch(/\.pu-table\s+td\s*\{[^}]*max-width:\s*0/u);
    expect(read('src/screens/pop-location-label/uniform.css')).toMatch(
      cappedColumn('ll-table', 'll-code'),
    );
  });
});
