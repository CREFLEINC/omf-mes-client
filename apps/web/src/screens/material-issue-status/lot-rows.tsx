import { AlertBanner, Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type {
  MaterialIssueCompletion,
  MaterialIssueRequestLineView,
  MaterialIssueRequestView,
} from './api-types';
import { formatQty, plantMinute } from './status';

const t = messages.materialIssueStatus.detail.wholeLot;

/**
 * W-02-11 상세의 LOT 통째 요청 표시(피처 021 · 시안 ④ · 화면 설계 W-02-11). 지금 규칙 요청은 이 부품을 쓰지 않는다.
 */

/** 출고를 마친 요청인가 — 열 제목 「출고 예정」/「출고」와 초과 안내의 때를 가른다. */
export const isIssued = (request: MaterialIssueRequestView): boolean =>
  request.completion !== undefined && request.completion !== null
    ? true
    : request.displayStatus === 'DONE';

/** 품목 줄의 출고 예정(출고 전) 또는 출고(뒤). */
export const issueQtyOf = (line: MaterialIssueRequestLineView, issued: boolean): number =>
  issued ? line.issuedQty : (line.plannedIssueQty ?? 0);

/**
 * 품목 줄 아래 LOT 행 — LOT · 위치 · 수량(출고 예정/출고 열) · 「추천 LOT 외」 · 「추천」/「출고됨」. 앞 칸은 품목코드 ·
 * 품목명 두 칸을 잇는다.
 */
export const LotRows = ({
  line,
  picking,
  qtyColumn,
  columns,
  locationText,
}: {
  line: MaterialIssueRequestLineView;
  /** 요청의 피킹이 시작됐다 — 그때 서버는 나가지 않은 LOT 으로 집은 LOT 만 싣는다(집음). */
  picking: boolean;
  /** 수량을 세울 열 번호(0부터) — 출고 예정/출고 열. */
  qtyColumn: number;
  columns: number;
  /** 위치 칸 글 — 별칭이 있으면 별칭, 없으면 코드(`useLocationAliases`). */
  locationText: (code: string) => string;
}) => (
  <>
    {(line.lots ?? []).map((lot) => (
      <tr
        key={`${lot.lotNo}-${lot.locationCode ?? ''}`}
        className="material-issue-status-lot"
        aria-label={t.lotRowLabel(lot.lotNo)}
      >
        <td colSpan={2}>
          <span className="material-issue-status-lot-name">
            <span className="material-issue-status-code">{lot.lotNo}</span>
            {lot.recommended ? null : (
              <Chip size="sm" status="warning">
                {t.outside}
              </Chip>
            )}
          </span>
        </td>
        {/* 위치는 LOT 번호 뒤에 붙이지 않고 「위치」 칸에(사용자 지시 2026-12-10). */}
        <td>
          {lot.locationCode === undefined || lot.locationCode === null
            ? ''
            : locationText(lot.locationCode)}
        </td>
        {Array.from({ length: columns - 3 }, (_, index) => {
          const column = index + 3;
          if (column === qtyColumn)
            return (
              <td key={column} data-align="end">
                {formatQty(lot.qty)}
              </td>
            );
          if (column === columns - 1) {
            return (
              <td key={column} data-align="center">
                {lot.issued ? (
                  <Chip size="sm" status="success">
                    {t.issuedChip}
                  </Chip>
                ) : picking ? (
                  <Chip size="sm" status="info">
                    {t.pickedChip}
                  </Chip>
                ) : lot.recommended ? (
                  <Chip size="sm">{t.recommended}</Chip>
                ) : null}
              </td>
            );
          }
          return <td key={column} />;
        })}
      </tr>
    ))}
  </>
);

/** 완료 기록 띠 — 방식 · 「완료」/「확인 완료」 · 작업자(기기) · 시각 · 출고 번호. */
export const CompletionBand = ({ completion }: { completion: MaterialIssueCompletion }) => {
  const worker = completion.workerName ?? completion.completedByName ?? '';
  const parts = [
    t.completionAction[completion.modeCode],
    t.completionWorker(worker, completion.terminalCode ?? ''),
    plantMinute(completion.completedAt),
    ...(completion.goodsIssueNo === undefined || completion.goodsIssueNo === null
      ? []
      : [completion.goodsIssueNo]),
  ];

  return (
    <AlertBanner
      variant={completion.modeCode === 'UNPICKED' ? 'warning' : 'success'}
      title={t.completionTitle[completion.modeCode]}
    >
      {parts.join(', ')}
    </AlertBanner>
  );
};

/** 초과 안내 — 초과 합이 있을 때만. 단위가 모두 같을 때만 단위를 붙인다. */
export const ExcessNotice = ({
  lines,
  issued,
}: {
  lines: MaterialIssueRequestLineView[];
  issued: boolean;
}) => {
  const total = lines.reduce((sum, line) => sum + (line.excessQty ?? 0), 0);
  if (total <= 0) return null;
  const units = new Set(lines.map((line) => line.uomCode));
  const qty =
    units.size === 1 ? `${formatQty(total)} ${[...units][0] ?? ''}`.trim() : formatQty(total);

  return (
    <AlertBanner variant="info">{issued ? t.excessIssued(qty) : t.excessPlanned(qty)}</AlertBanner>
  );
};
