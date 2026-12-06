import { toPlantDateTimeParts } from '../../patterns/plant-time';
import type { PrintTarget } from './flow-print';
import { buildProductionLotLabel } from './label-tspl';

/**
 * 라벨에 실을 값. **LOT 번호는 `lot.lotNo` 에서만 온다** — 마감 스캔이 대조하는 값과 같은
 * 자리라야 찍은 QR 이 그 스캔을 통과한다(`judgeLotScan`).
 */
export interface LotLabelSource {
  lotNo: string;
  itemCode: string | undefined;
  /** 생산 일시(`lot.manufacturedAt`) — 라벨에는 공장 날짜만 찍는다. 모르면 날짜를 비운다. */
  producedAt: string | null | undefined;
  qty: number | null;
  uomCode: string | null;
  /** 공정 반제품 LOT 이면 생산 공정 순번(피처 016) — 아니면 `null`. */
  wip: { operationSeq: number | null } | null;
}

/**
 * 인쇄 대상에 **화면이 직접 짠 라벨 명령을 실어** 보낸다.
 *
 * ⭐ **서버 렌디션을 쓰지 않는다**(사용자 지시 2026-09-16 · `label-tspl` 머리말). 서버 판은
 *   100 × 60 mm 좌표라 현장 80 × 30 mm 라벨지에서 잘려 나왔다. 배치는 단말 진단 인쇄
 *   (`Ctrl+Alt+P`)·자재 LOT 라벨과 같은 자리를 쓴다.
 *
 * ⚠ **LOT 을 모르면 부르지 않는다** — 부르는 자리는 모두 그 LOT 의 발행 기록을 손에 쥐고 있다.
 *   그때만 라벨이 있을 수 있다.
 */
export const lotTargetsOf = (
  issues: readonly {
    documentIssueLogId: number;
    issueSeq: number;
    target: { displayName: string };
  }[],
  source: LotLabelSource,
): PrintTarget[] =>
  issues.map((issue) => ({
    documentIssueLogId: issue.documentIssueLogId,
    label: issue.target.displayName,
    command: buildProductionLotLabel({
      itemCode: source.itemCode ?? '-',
      lotNo: source.lotNo,
      qty: source.qty,
      uomCode: source.uomCode,
      issueSeq: issue.issueSeq,
      wip: source.wip,
      producedOn: toPlantDateTimeParts(source.producedAt)?.date ?? null,
    }),
  }));
