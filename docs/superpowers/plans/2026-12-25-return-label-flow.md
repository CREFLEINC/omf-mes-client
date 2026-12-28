# 생산 POP 반납 라벨 · 창고 반납 입고 자동 수량 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 생산 POP에서 반납하면 그 자리에서 같은 LOT 번호 · 반납 수량 라벨이 인쇄되고, 창고 POP 「반납 입고」에서 그 라벨을 스캔하면 반납 수량이 채워진다.

**Architecture:** 라벨 인쇄는 「재고 조회」 재인쇄가 쓰는 자재 LOT 라벨 경로(`reprintMaterialLotLabel`)를 감싼 공용 훅 `useReturnLabelPrint`(patterns)로 만들고, 라벨 수량(`labelQty`)만 반납 수량으로 바꾼다. 생산 POP 두 경로(반납 처리 · 남은 자재)와 창고 반납 입고(수량을 고친 경우)가 이 훅을 쓴다. 창고 반납 입고의 자동 수량은 서버가 LOT 조회 응답에 싣는 `fieldReturnPendingQty`를 우선한다.

**Tech Stack:** React 19 · TanStack Query · Vitest + Testing Library · `@omf-mes/i18n`(ko · vi) · openapi-typescript 생성 타입

**Spec:** `docs/superpowers/specs/2026-12-25-return-label-flow-design.md`

## Global Constraints

- 서버 선행: CREFLEINC/omf-mes-server#1855 가 머지되어 있어야 한다. 서버가 주는 것:
  - `MaterialReturnLotLookup.fieldReturnPendingQty: number`, `MaterialReturnWorkOrderLot.fieldReturnPendingQty: number`(반납 기록 없으면 0)
  - 재발행 사유 코드 `REISSUE_REASON` = `RETURN`(「반납」, 사람이 고를 수 있는 일반 코드)
  - 생산 POP 단말이 그 W/O 반납 LOT의 `MATERIAL_LOT_LABEL` 재발행을 할 수 있음
  - 최종 마감 W/O의 남은 자재 단계에서 단말 FIELD_RETURN 등록 허용
- LOT 번호는 바꾸지 않는다. 라벨 수량만 반납 수량(`MaterialLotLabelLot.labelQty`).
- 재발행 사유 코드는 상수 `RETURN_REISSUE_REASON = 'RETURN'` 하나로 쓴다.
- 인쇄 실패는 반납을 되돌리지 않는다. 「다시 인쇄」로만 다룬다.
- 화면 문구는 `packages/i18n/src/ko/*.ts` 와 `vi/*.ts` 에 함께 넣는다. 하드코딩 금지.
- 시험: `apps/web` 에서 `npx -y pnpm@11.20.0 exec vitest run <경로>` · 타입: 저장소 루트 `npx -y pnpm@11.20.0 run typecheck`.
- 커밋 제목 끝에 `(#2772)`, 메시지 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. 반납 등록 성공 → 인쇄 실패: 반납 목록 줄에 반납이 남고 「다시 인쇄」가 보여야 한다(반납 취소로 오인하지 않게).
2. 남은 자재 확인 중 일부 LOT만 등록되고 다음 LOT 등록이 실패: 이미 등록된 LOT은 다시 등록하지 않고(`doneRef`) 이미 인쇄된 LOT은 다시 인쇄하지 않는다.
3. 창고 반납 입고에서 `fieldReturnPendingQty` > `returnableQty`: 자동 값을 넣지 않고 비운다(지금 `defaultQtyTextOf` 규칙과 같다).
4. 같은 LOT을 두 번 스캔: 줄이 하나로 합쳐지고 수량이 덮이지 않는다(기존 `addLine` 동작 유지).
5. 오프라인으로 반납 입고가 대기열에 들어간 경우: 수량을 고쳤어도 재발행 창을 띄우지 않는다(결과가 없으므로).

---

### Task 1: 반납 라벨 인쇄 공용 훅

**Files:**
- Create: `apps/web/src/patterns/return-label-print.ts`
- Create: `apps/web/src/patterns/return-label-print.test.ts`
- Modify: `apps/web/src/screens/pop-stock-inquiry/reprint.ts` (`materialLabelOf` 를 export)

**Interfaces:**
- Produces:
  - `export const RETURN_REISSUE_REASON = 'RETURN';`
  - `export interface ReturnLabelLot { lotId: number; lotNo: string; itemCode: string; itemName: string; qty: number }`
  - `export interface ReturnLabelResult { lotId: number; outcome: ReprintOutcome; message: string | null }`
  - `export const useReturnLabelPrint = (workerNo: string | null, plantId: number | null): { print: (lots: readonly ReturnLabelLot[]) => Promise<ReturnLabelResult[]>; isPrinting: boolean }`
  - 인쇄기: 내부에서 `usePrinters` · `useShellSelectsPrinter` · `choosePrinter(…, storedPrinterName())` 로 고른다(「재고 조회」 `screen.tsx:88-97` 과 같은 방식).

- [ ] **Step 1: 실패하는 시험 작성** — `return-label-print.test.ts`
  - `print([{ lotId: 7, lotNo: 'A|500|…|0001-S2', itemCode, itemName, qty: 120 }])` → `reprintMaterialLotLabel` 이 `labelQty: 120`, `reissueReasonCode: 'RETURN'` 으로 불린다(모듈 mock).
  - 첫 LOT 인쇄 실패 → 그 결과 `outcome: 'printFailed'`, 다음 LOT은 `notSent`.
  - `workerNo === null` → 빈 배열, 아무것도 부르지 않음.
- [ ] **Step 2: 실패 확인** — `vitest run src/patterns/return-label-print.test.ts` → 모듈 없음으로 FAIL
- [ ] **Step 3: 구현** — `/trace/lots/{lotId}` 로 상세를 읽고 `materialLabelOf` 로 라벨 값을 만든 뒤 `{ ...label, labelQty: lot.qty }` 로 `reprintMaterialLotLabel` 을 부른다. 순서 · 중단 규칙은 `useStockReprint` 와 같다.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS, `vitest run src/screens/pop-stock-inquiry` 도 PASS
- [ ] **Step 5: 커밋** — `feat(pop): 반납 수량 라벨 인쇄 공용 훅 (#2772)`

### Task 2: 「반납 처리」(P-02-16) 반납 성공 시 라벨 인쇄

**Files:**
- Modify: `apps/web/src/screens/pop-field-return/screen.tsx` (`ReturnLots` 의 `submit` · `Registered` · 반납 목록 줄)
- Modify: `packages/i18n/src/ko/field-return.ts`, `packages/i18n/src/vi/field-return.ts`
- Test: `apps/web/src/screens/pop-field-return/screen.test.tsx`

**Interfaces:**
- Consumes: Task 1 `useReturnLabelPrint`
- Produces: `Registered` 에 `label?: 'printed' | 'failed'` 와 인쇄에 필요한 `lotId · itemCode · itemName · qty` 를 더한다.
- 문구(ko): `label.printed: (lotNo) => \`${lotNo} 반납 라벨을 인쇄했습니다. 자재에 붙여 창고로 가져가 주세요.\``, `label.failed: (reason) => …`, `label.retry: '다시 인쇄'`, `label.retryOf: (lotNo) => \`${lotNo} 반납 라벨 다시 인쇄\``, `cancelLabelHint: '붙인 반납 라벨을 떼어 주세요.'`

- [ ] **Step 1: 실패하는 시험** — 자재 LOT 반납 성공 → 인쇄 훅이 `{ lotId, qty: 반납 수량 }` 으로 한 번 불린다 · 인쇄 실패 → 반납 목록 줄이 남고 「다시 인쇄」 버튼이 보이며 누르면 다시 부른다 · 재공 LOT 되돌림(`lotReturn`)은 인쇄하지 않는다 · 반납 취소 성공 안내에 `cancelLabelHint` 가 붙는다.
- [ ] **Step 2: 실패 확인** — `vitest run src/screens/pop-field-return/screen.test.tsx` → FAIL
- [ ] **Step 3: 구현** — `create.mutate` 의 `onSuccess` 에서 `print([...])` 를 부르고 결과로 `mine` 줄의 `label` 을 채운다. 완료 안내는 인쇄 결과 문구로 바꾼다.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS
- [ ] **Step 5: 커밋** — `feat(pop): 반납 처리에서 반납 수량 라벨을 바로 인쇄한다 (#2772)`

### Task 3: 최종 마감 뒤 「남은 자재 → 반납」 수량 · 등록 · 인쇄

**Files:**
- Modify: `apps/web/src/screens/pop-field-return/leftover.ts` (`leftoverProblemOf` · `qtyLimitOf` · `leftoverQtyTextOf` 가 `'return'` 도 다룸)
- Modify: `apps/web/src/screens/pop-field-return/leftover-step.tsx` (`typedRows` 에 반납 포함, `confirm` 에서 FIELD_RETURN 등록 + 인쇄, 결과 화면)
- Modify: `packages/i18n/src/ko/field-return.ts`, `vi/field-return.ts` (`leftover.returnQty` 사용, `relabelHint` 삭제, 결과 줄 수량 · 인쇄 결과 문구)
- Test: `apps/web/src/screens/pop-field-return/leftover-step.test.tsx`, `leftover` 순수 함수 시험(같은 폴더에 없으면 `leftover.test.ts` 생성)

**Interfaces:**
- Consumes: Task 1 `useReturnLabelPrint`, 기존 `useFieldReturnCreate`
- Produces: `LeftoverProblem.choice` 가 `'return'` 을 포함. `'return'` 의 한도 = `returnableOf(lot)`, 기본값 = `leftQtyOf(lot)`(한도 넘으면 한도).

- [ ] **Step 1: 실패하는 시험** — 순수 함수: 반납 기본값 = 잔량, 0 · 빈칸 → `empty`, 한도 초과 → `over`. 화면: 반납 LOT에 수량 칸이 보이고 기본값이 잔량 · 확인 → FIELD_RETURN 등록(`kind: 'FIELD_RETURN'`, 입력 수량) 후 인쇄 · 결과 「창고로 가져갈 LOT」에 수량과 인쇄 결과 · 실패 시 「다시 인쇄」 · `relabelHint` 문구가 없다 · 두 번째 LOT 등록 실패 후 다시 확인 → 첫 LOT은 다시 등록 · 인쇄하지 않는다.
- [ ] **Step 2: 실패 확인** — `vitest run src/screens/pop-field-return` → FAIL
- [ ] **Step 3: 구현** — `confirm` 에서 `lotReturnRows` 처리 뒤 `returnRows` 를 `useFieldReturnCreate().mutateAsync` 로 등록하고 `doneRef` 에 기록, 이어서 등록된 LOT만 모아 한 번에 `print`. 결과 상태 `returned` 를 `{ lot, qty, label }` 로 바꾼다.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS
- [ ] **Step 5: 커밋** — `feat(pop): 남은 자재 반납도 수량을 받아 반납 기록과 라벨을 남긴다 (#2772)`

### Task 4: 생성 타입 갱신 + 창고 「반납 입고」 자동 수량 · 수량 변경 재발행

**Files:**
- Modify: `packages/api-client/src/generated/api.d.ts` (`npx -y pnpm@11.20.0 run gen:api`, 서버 #1855 계약 반영 뒤)
- Modify: `apps/web/src/screens/pop-material-return/lines.ts` (`ReturnLine.fieldReturnQty`, `lineOf` 기본 수량)
- Modify: `apps/web/src/screens/pop-material-return/find-by-wo.tsx` (W/O로 찾기 기본 수량)
- Modify: `apps/web/src/screens/pop-material-return/screen.tsx` (수량 힌트 표시, 입고 뒤 재발행 창)
- Modify: `apps/web/src/screens/pop-material-return/label-dialog.tsx` 또는 새 `return-relabel-dialog.tsx`
- Modify: `packages/i18n/src/ko/material-return.ts`, `vi/material-return.ts`
- Test: `lines` 시험(`apps/web/src/screens/pop-material-return/lines.test.ts`, 없으면 생성), `screen.test.tsx`, `find-by-wo.test.tsx`

**Interfaces:**
- Consumes: 생성 타입의 `fieldReturnPendingQty`, Task 1 `useReturnLabelPrint`
- Produces: `ReturnLine.fieldReturnQty: number | null`(0 이면 null). `defaultQtyTextOf(fieldReturnQty ?? suggestedQty, returnableQty)`.
- 문구(ko): `pop.fieldReturnHint: (qty) => \`생산 POP 반납 수량 ${qty}\``, `relabel.title: '받은 수량이 반납 라벨과 다릅니다'`, `relabel.body: (lotNo, qty) => \`${lotNo} 를 받은 수량 ${qty} 로 라벨을 다시 발행해 주세요.\``, `relabel.print: '라벨 다시 발행'`, `relabel.later: '나중에 (재고 조회에서 재인쇄)'`

- [ ] **Step 1: 타입 갱신** — `gen:api` 실행 후 `git diff --stat packages/api-client` 에 두 스키마의 `fieldReturnPendingQty` 만 늘었는지 확인
- [ ] **Step 2: 실패하는 시험** — `lineOf`: pending 3,560 · returnable 4,000 · suggested 100 → `qtyText '3560'`, `fieldReturnQty 3560` / pending 0 → 지금처럼 suggested / pending > returnable → 빈칸. 화면: 스캔 → 수량 칸 3560 과 「생산 POP 반납 수량」 힌트 · 3,000 으로 고쳐 입고 성공 → 재발행 창, 「라벨 다시 발행」 → 인쇄 훅이 `qty: 3000` 으로 불림 · 고치지 않고 입고 → 재발행 창 없음 · 대기열(queued) → 재발행 창 없음 · W/O로 찾기에서도 pending 기본값.
- [ ] **Step 3: 실패 확인** — `vitest run src/screens/pop-material-return` → FAIL
- [ ] **Step 4: 구현** — 위 Interfaces 대로. 재발행 대상 = 결과 줄 중 `fieldReturnQty !== null && 받은 수량 !== fieldReturnQty` 인 LOT. 기존 `labelUnprinted` 창이 같이 필요하면 미발행 창을 먼저, 재발행 창을 다음에 띄운다.
- [ ] **Step 5: 통과 확인** — 같은 명령 → PASS, 루트 typecheck PASS
- [ ] **Step 6: 커밋** — `feat(pop): 반납 입고 스캔 때 생산 POP 반납 수량을 채우고 수량을 고치면 라벨 재발행 (#2772)`

### Task 5: 마무리 확인

- [ ] **Step 1:** `apps/web` 에서 `npx -y pnpm@11.20.0 exec vitest run src/screens/pop-field-return src/screens/pop-material-return src/screens/pop-stock-inquiry src/patterns/return-label-print.test.ts` → 모두 PASS
- [ ] **Step 2:** 루트 `npx -y pnpm@11.20.0 run typecheck` → PASS, `npx -y pnpm@11.20.0 --filter web run lint`(있으면) → PASS
- [ ] **Step 3:** PR 본문에 테스트 서버 현장 확인 순서(생산 POP 반납 → 라벨 → 창고 스캔 → 수량 채움 → 입고 → 재고 조회) 를 적는다. 머지는 사용자 확인 뒤.
