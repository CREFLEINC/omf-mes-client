# PDA 자재 피킹 봉지 라벨 연속 스캔 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PDA 자재 피킹에서 봉지 라벨을 찍으면 수량이 자동으로 들어가고, 다음 봉지를 찍을 때 앞 봉지가 저장되어 총 피킹 수량에 더해진다.

**Architecture:** 판단 규칙(자동 수량 · 중복 봉지 · 품목 총 피킹)은 `picking.ts` 순수 함수로 두고, `screen.tsx` 는 스캔 처리에서 «앞 봉지 저장 → 새 봉지 적용» 순서를 지킨다. 저장은 기존 `pick()`(대체 LOT 경로 포함)을 그대로 부르고 결과를 돌려받게만 바꾼다. 서버는 바꾸지 않는다.

**Tech Stack:** React 19 · TanStack Query · Vitest + Testing Library · `@omf-mes/i18n`(ko · vi)

**Spec:** `docs/superpowers/specs/2026-12-22-pda-bag-scan-pick-design.md`

## Global Constraints

- 서버 · 관리웹 · 생산창고 출고 · 제품 피킹은 바꾸지 않는다.
- 자동 입력 수량 = min(그 LOT 의 지시 창고 · 줄 위치 재고(`stockNow`), 남은 요청 수량(`remainingQtyOf`)). 봉지 100 · 남은 30 → 30.
- 사용자에게 보이는 문구는 `packages/i18n/src/ko/material-picking.ts` 와 `vi/material-picking.ts` 에 함께 넣는다. 코드 안 하드코딩 금지.
- 시험 명령: `apps/mobile` 에서 `npx -y pnpm@11.20.0 exec vitest run src/screens/material-picking` · 타입: `npx -y pnpm@11.20.0 run typecheck`.
- 커밋 메시지 끝: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. 이슈 번호 `(#2594)` 를 제목에 단다.

## Review Focus

1. 자동 입력된 칸에 사람이 숫자를 «덧붙여» 치는 경우 — 기존 시험의 `user.type(수량, '3')` 은 자동 값 뒤에 붙는다. 고치려면 칸을 비우고 넣어야 한다(시험도 `user.clear` 후 입력으로 바꾼다).
2. 앞 봉지 저장이 오프라인 대기열로 간 뒤 다음 봉지를 찍는 경우 — 새 봉지는 적용되지만 `waitingForSplit` 으로 피킹 기록이 막혀야 한다(앞 봉지는 사라지지 않음).
3. 앞 봉지 저장이 서버에서 거부된 경우 — 새 봉지로 넘어가지 않고 앞 봉지와 거부 안내가 그대로 남아야 한다.
4. 포장 정보가 있는 LOT(BAG 10 × 100) — 자동 값이 봉지 단위로 나누어떨어지면 봉지 단위로, 아니면 낱개(EA) 단위로 채운다.
5. 재고 조회가 끝나기 전에 찍은 경우 — 재고가 들어온 뒤 한 번만 채우고, 사람이 칸을 비운 뒤에는 다시 채우지 않는다.

---

### Task 1: 판단 규칙 순수 함수

**Files:**
- Modify: `apps/mobile/src/screens/material-picking/picking.ts`
- Test: `apps/mobile/src/screens/material-picking/picking.test.ts`

**Interfaces:**
- Produces:
  - `export interface AutoFill { qty: string; entryUnit: EntryUnit }`
  - `export const autoFillOf = (stock: number | null, remaining: number, unit: PackageUnit | null): AutoFill | null` — `min(stock, remaining)` 이 0 이하이거나 `stock === null` 이면 `null`. `unit` 이 있고 값이 `unit.qtyPerPackage` 로 나누어떨어지면 `{ qty: 봉지 수, entryUnit: 'package' }`, 아니면 `{ qty: 낱개 수, entryUnit: 'base' }`. 숫자는 `formatPackQty` 가 아니라 쉼표 없는 문자열(`String`)로 — 수량 칸 값이다.
  - `export interface SessionBag { lotNo: string; itemId: number; qtyText: string }`
  - `export const isBagAlreadyPicked = (lotNo: string, lines: PickingLine[], bags: readonly SessionBag[], queued: QueuedPick[] = []): boolean` — 이번 세션 목록에 있거나, 같은 `lotNo` 의 줄이 `pickedQtyOf(line, queued) > 0` 이면 참.
  - `export const itemPickedTotalOf = (lines: PickingLine[], itemId: number, queued: QueuedPick[] = []): number` — 같은 품목 줄들의 `pickedQtyOf` 합(대체 LOT 분할로 줄이 갈려도 한 품목 총량).

- [ ] **Step 1: Write the failing tests** (`describe('봉지 연속 스캔 규칙')`)
  - `autoFillOf(100, 30, null)` → `{ qty: '30', entryUnit: 'base' }`
  - `autoFillOf(100, 400, null)` → `{ qty: '100', entryUnit: 'base' }`
  - `autoFillOf(1000, 400, { unitName: '봉지', qtyPerPackage: 100 })` → `{ qty: '4', entryUnit: 'package' }`
  - `autoFillOf(1000, 250, { unitName: '봉지', qtyPerPackage: 100 })` → `{ qty: '250', entryUnit: 'base' }`
  - `autoFillOf(null, 30, null)` · `autoFillOf(0, 30, null)` · `autoFillOf(50, 0, null)` → `null`
  - `isBagAlreadyPicked('LOT-B', [line({ lotNo: 'LOT-A' })], [{ lotNo: 'LOT-B', itemId: 31, qtyText: '100 EA' }])` → `true`
  - `isBagAlreadyPicked('LOT-A', [line({ lotNo: 'LOT-A', pickedQty: 0 })], [])` → `false`(추천 LOT 을 처음 찍는 것)
  - `isBagAlreadyPicked('LOT-A', [line({ lotNo: 'LOT-A', pickedQty: 5 })], [])` → `true`
  - `itemPickedTotalOf([line({ itemId: 31, pickedQty: 4 }), line({ pickingLineId: 42, itemId: 31, pickedQty: 3 }), line({ pickingLineId: 43, itemId: 99, pickedQty: 9 })], 31)` → `7`

- [ ] **Step 2: Run to verify they fail** — 위 시험 명령, `autoFillOf is not a function` 류로 실패.
- [ ] **Step 3: Implement** the three functions and two types in `picking.ts`(`PackageUnit` · `EntryUnit` 은 `../../patterns/package-qty` 에서 가져온다).
- [ ] **Step 4: Run to verify they pass** — 위 명령, material-picking 전부 PASS.
- [ ] **Step 5: Commit** — `feat(mobile): 봉지 연속 스캔 판단 규칙 (#2594)`

### Task 2: 스캔하면 수량 자동 입력

**Files:**
- Modify: `apps/mobile/src/screens/material-picking/screen.tsx`
- Modify: `apps/mobile/src/screens/material-picking/screen.test.tsx`

**Interfaces:**
- Consumes: `autoFillOf` (Task 1)

- [ ] **Step 1: Write the failing tests** (`describe('봉지 연속 스캔(#2594)')`, `mountPackaged` 와 같은 꼴의 스텁 — 봉지 LOT `LOT-B`(lotId 5, `package: null`) 재고 100, 줄 plannedQty 30 · lotNo `LOT-A`)
  - `봉지를 찍으면 남은 요청과 봉지 재고 중 작은 값이 수량 칸에 들어간다` — `LOT-B` 스캔 뒤 `(screen.getByLabelText(/출고 수량/) as HTMLInputElement).value` 가 `'30'`.
  - `자동 값을 지운 뒤에는 다시 채우지 않는다` — `user.clear(수량)` 후 재고 재조회를 기다려도 값이 `''`.
  - 기존 `패키징 입력` 시험 `시안 B 시작 단위 = 소포장` 은 줄 400 · 재고 1000 이라 이제 칸이 `'4'`(봉지) 로 열린다 — 단위 기대(봉지)는 그대로 두고, 「피킹 0 / 4 봉지」 대신 바뀐 표시를 기대값으로 고친다.
- [ ] **Step 2: Run to verify they fail.**
- [ ] **Step 3: Implement** — `scanSeq` 마다 한 번(`useRef<number>` 로 채운 스캔 번호 기억) `lotMatched && !lotStock.isFetching && stockNow !== null && qty === ''` 이면 `autoFillOf(stockNow, remainingQtyOf(line, queued), packageUnit)` 결과로 `setQty` · `setEntryUnit`. 기존 「LOT 이 맞으면 봉지 단위로 연다」 효과는 자동 값이 있으면 건드리지 않게 순서를 맞춘다.
- [ ] **Step 4: 기존 시험 정리** — 스캔 뒤 `user.type(수량, n)` 으로 넣는 기존 시험(예: `동일 품목 대체 LOT` 의 `scanB`, 숫자판 시험)은 입력 전에 `user.clear` 를 넣는다. 기대 수량은 바꾸지 않는다.
- [ ] **Step 5: Run** material-picking 전부 PASS · `typecheck` 통과.
- [ ] **Step 6: Commit** — `feat(mobile): 자재 피킹 봉지 스캔 시 수량 자동 입력 (#2594)`

### Task 3: 다음 봉지를 찍으면 앞 봉지를 저장하고 넘어간다

**Files:**
- Modify: `apps/mobile/src/screens/material-picking/screen.tsx`
- Modify: `apps/mobile/src/screens/material-picking/screen.test.tsx`
- Modify: `packages/i18n/src/ko/material-picking.ts`, `packages/i18n/src/vi/material-picking.ts`

**Interfaces:**
- Consumes: `isBagAlreadyPicked`, `SessionBag` (Task 1)
- Produces: `pick` 은 `Promise<PickResult>` 를 돌려준다 — `type PickResult = 'sent' | 'queued' | 'failed' | 'skipped'`(`skipped` = 막힘 조건에 걸려 아무것도 안 함). 새 문구 묶음 `messages.materialPicking.bag`: `duplicate: (lotNo: string) => string`(「이미 찍은 봉지입니다: {lotNo}」), `heldBack: string`(「앞 봉지를 저장하지 못해 새 봉지로 넘어가지 않았습니다. 수량을 확인해 주세요.」).

- [ ] **Step 1: Write the failing tests**
  - `다음 봉지를 찍으면 앞 봉지를 자동 값으로 저장하고 새 봉지 값을 채운다` — 줄 plannedQty 300, 봉지 `LOT-B`·`LOT-C` 각 재고 100. B 스캔 → C 스캔 → `sent.picks` 1건, 본문 `{ lotId: 5, pickedQty: 100 }`; 칸 값 `'100'`(C).
  - `고친 값으로 앞 봉지를 저장한다` — B 스캔 → `user.clear` · `80` → C 스캔 → 첫 본문 `pickedQty: 80`.
  - `앞 봉지 수량이 남은 요청보다 많으면 저장하지 않고 앞 봉지에 머문다` — B 스캔 → 칸 `999` → C 스캔 → `sent.picks` 0건, `bag.heldBack` 문구, 칸 값 `'999'` 유지.
  - `앞 봉지 저장이 거부되면 새 봉지로 넘어가지 않는다` — pick 스텁 `rejected` → C 스캔 뒤에도 C 로 바뀌지 않고 거부 안내가 보인다.
  - `같은 봉지를 다시 찍으면 더하지 않고 알린다` — B 스캔 → C 스캔(B 저장) → B 재스캔 → `bag.duplicate('LOT-B')`, `sent.picks` 추가 없음.
  - `앞 봉지가 전송 대기로 가면 새 봉지는 적용되지만 피킹 기록은 막힌다` — pick `offline` → C 스캔 → 「피킹 기록」 disabled(기존 `waitingForSplit`).
- [ ] **Step 2: Run to verify they fail.**
- [ ] **Step 3: Implement**
  - `pick()` 의 조기 반환은 `'skipped'`, 저장 실패 · 거부는 `'failed'`, 나머지는 `pickOutcome` 과 같은 `'sent' | 'queued'` 를 돌려준다. 버튼 클릭 경로는 결과를 버린다.
  - `onScan(value)`: 코드가 지금 칸의 LOT 과 같거나 `isBagAlreadyPicked(code, lines, sessionBags, queued)` 이면 `bag.duplicate` 를 보이고 오류음, 끝. 지금 맞은 봉지가 칸에 값을 갖고 있으면(`line !== null && lotMatched && qty.trim() !== ''`) 먼저 `await pick()` — `'sent' | 'queued'` 면 새 스캔을 적용, 아니면 `bag.heldBack`(조기 반환 · 실패 모두) 을 보이고 오류음, 새 스캔은 버린다. 칸이 비어 있으면 지금처럼 바로 적용.
  - 저장 성공 시 `sessionBags` 에 `{ lotNo: foundLot.lotNo, itemId: line.itemId, qtyText: 저장한 수량 문구 }` 를 더한다(주문을 바꾸거나 `restart` 하면 비운다).
- [ ] **Step 4: Run** material-picking 전부 PASS · `typecheck`.
- [ ] **Step 5: Commit** — `feat(mobile): 다음 봉지 스캔 때 앞 봉지를 저장한다 (#2594)`

### Task 4: 총 피킹 수량 · 봉지 목록 · 저장 안 된 봉지 알림

**Files:**
- Modify: `apps/mobile/src/screens/material-picking/screen.tsx`, `screen.css`
- Modify: `apps/mobile/src/screens/material-picking/screen.test.tsx`
- Modify: `packages/i18n/src/ko/material-picking.ts`, `packages/i18n/src/vi/material-picking.ts`

**Interfaces:**
- Consumes: `itemPickedTotalOf`, `SessionBag` (Task 1), `sessionBags` 상태 (Task 3)
- Produces: 문구 `bag.total: (picked: string, requested: string) => string`(「총 피킹 {picked} / 요청 {requested}」), `bag.listTitle: string`(「찍은 봉지」), `bag.unsaved: string`(「저장하지 않은 봉지가 있습니다. 피킹 기록을 누르거나, 버리려면 한 번 더 뒤로 가세요.」).

- [ ] **Step 1: Write the failing tests**
  - `총 피킹 수량은 저장된 양과 지금 칸의 양을 더해 보인다` — B 저장(100) 뒤 C 칸 100 → `총 피킹 200 EA / 요청 300 EA`.
  - `이번에 찍은 봉지 목록을 LOT 번호와 수량으로 보인다` — B 저장 뒤 목록에 `LOT-B` · `100 EA`.
  - `저장 안 된 봉지를 두고 뒤로 가면 한 번 알리고, 다시 뒤로 가면 버린다` — C 칸 값이 있을 때 뒤로 → `bag.unsaved` 보이고 줄 유지 · `sent.picks` 그대로; 한 번 더 → 줄 닫힘.
  - `다른 줄을 눌러도 저장 안 된 봉지를 먼저 알린다` — 같은 규칙.
- [ ] **Step 2: Run to verify they fail.**
- [ ] **Step 3: Implement** — 총량 = `itemPickedTotalOf(lines, line.itemId, queued) + (entry?.problem === null ? entry.baseQty : 0)`, 요청 = 같은 품목 줄의 `plannedQty` 합. 표시는 기존 카드의 피킹 진행 자리 근처, `qtyText(..., baseUom, packageUnit)` 로. 봉지 목록은 `sessionBags` 중 지금 품목만. 알림은 `useBackStep` 과 `chooseLine` 에 «한 번 무장 → 두 번째에 버림» 상태(`useRef<boolean>`) 를 두고, 새 스캔 · 저장 · 줄 변경 때 해제한다. 브라우저 `confirm` 은 쓰지 않는다.
- [ ] **Step 4: Run** material-picking 전부 PASS · `typecheck` · `apps/mobile` 전체 `vitest run` PASS.
- [ ] **Step 5: Commit** — `feat(mobile): 봉지 총 피킹 수량 · 목록 · 저장 안 된 봉지 알림 (#2594)`
