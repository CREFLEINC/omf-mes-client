import { AlertBanner, Button, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { countOutsideBomLines } from './bom-origin';
import { LineTable, type LineTableProps } from './line-table';
import type { LookupSource } from '../../patterns/lookup-display';
import type { ItemLookupResult, LookupResult } from './lookups';
import type { MaterialIssueLineDraft, SelectOption } from './types';

const t = messages.materialIssueRequest;

export interface LinePaneProps {
  rows: MaterialIssueLineDraft[];
  errors: Record<string, string>;
  itemLookup: ItemLookupResult;
  /** BOM 유래 줄의 품목 이름 — `LineTable` 이 쓴다 */
  itemNameSources: ReadonlyMap<string, LookupSource>;
  uomLookup: LookupResult;
  uomOptions: SelectOption[];
  isLocked: boolean;
  /** 소요 조회가 도는 중인가 */
  isLoadingShortage: boolean;
  /** 소요 조회 실패 배너. 실패해도 **이미 채워진 줄을 지우지 않는다** */
  shortageErrorBanner: ReactNode;
  /**
   * 서버가 요청 품목 전체를 거부했을 때의 문구(계약 `lines`).
   *
   * ⭐ **이 자리가 없으면 그 거부가 통째로 사라진다** — 공용 쓰기 훅이 화면이 아는 이름을 배너에서
   * 빼내 인라인으로 넘기기 때문이다(`HEADER_FORM_FIELDS` 주석). 수량 하한·BOM 정합·중복 줄처럼
   * **서버만 아는 판정**이 이 이름으로 온다.
   */
  linesError?: string;
  onLoadShortage: () => void;
  onAddLine: () => void;
  onPatchLine: (key: string, patch: Partial<Omit<MaterialIssueLineDraft, 'key'>>) => void;
  onRemoveLine: (key: string) => void;
  /** 생산 창고 공장이면 줄마다 출발 생산 창고 · 남은 수량(`LineTable`). */
  sourceOf?: LineTableProps['sourceOf'];
  /** 「BOM 소요량 불러오기」가 0줄을 냈다(`LineTable`). */
  isBomEmpty?: boolean;
  /** 제목 옆에 붙는 것 — 고른 W/O 의 지시수량 · 유형. */
  aside?: ReactNode;
}

/**
 * 구획 ② — 요청 품목.
 *
 * ⛔ **자재 명세(BOM)를 직접 조회하지 않는다.** 「BOM 소요량 불러오기」 한 번이 소요·기출고·부족
 * 세 열을 채운다(요구서 §3-9 명시).
 *
 * **BOM 밖 품목은 경고만 하고 막지 않는다**(스펙 §5-3) — 투입 단계의 오투입 검증이 판정할
 * 일이지 이 화면이 판정할 일이 아니다.
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const LinePane = ({
  rows,
  errors,
  itemLookup,
  itemNameSources,
  uomLookup,
  uomOptions,
  isLocked,
  isLoadingShortage,
  shortageErrorBanner,
  linesError,
  onLoadShortage,
  onAddLine,
  onPatchLine,
  onRemoveLine,
  sourceOf,
  isBomEmpty = false,
  aside,
}: LinePaneProps) => {
  const outsideBomCount = countOutsideBomLines(rows);
  const linesErrorId = useId();

  return (
    /*
     * 배치 규범 3·4 — 줄 **모음 전체**를 두고 하는 말이라 걸 컨트롤이 없다. 접근 이름을 가진
     * 구획에 잇는다 — 보조기술은 이 구획에 **들어올 때** 그 말을 읽는다. 표 안에서 칸을 옮길
     * 때마다 되풀이되지는 않는다.
     */
    <section
      className="pane material-issue-request-pane"
      aria-label={t.panes.lines}
      aria-describedby={linesError === undefined ? undefined : linesErrorId}
    >
      {/* 머리 한 줄 — 제목 · 고른 W/O 의 지시수량(`aside`) · 오른쪽 끝에 [BOM 소요량 불러오기] [+ 품목 추가](사용자 지시 2026-12-04 「compact 하게」). */}
      <div className="material-issue-request-pane-heading">
        <h2 className="pane-title">{t.panes.lines}</h2>
        {aside}
        <span className="material-issue-request-pane-actions">
          <Button
            variant="outlined"
            size="sm"
            disabled={isLocked || isLoadingShortage}
            onClick={onLoadShortage}
          >
            {t.actions.loadShortage}
          </Button>
          <Button variant="outlined" size="sm" disabled={isLocked} onClick={onAddLine}>
            {t.actions.addLine}
          </Button>
        </span>
      </div>

      {shortageErrorBanner}

      {linesError !== undefined && (
        <span id={linesErrorId} className="field-error">
          {linesError}
        </span>
      )}

      {isLoadingShortage ? (
        <div role="status" aria-label={t.loading.shortage}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <LineTable
          rows={rows}
          errors={errors}
          itemLookup={itemLookup}
          itemNameSources={itemNameSources}
          uomLookup={uomLookup}
          uomOptions={uomOptions}
          isLocked={isLocked}
          onPatch={onPatchLine}
          onRemove={onRemoveLine}
          isBomEmpty={isBomEmpty}
          {...(sourceOf === undefined ? {} : { sourceOf })}
        />
      )}

      {outsideBomCount > 0 && (
        <div className="banner-slot">
          <AlertBanner variant="warning" title={t.warnings.outsideBomTitle}>
            {t.warnings.outsideBomCount(outsideBomCount)}
          </AlertBanner>
        </div>
      )}
    </section>
  );
};
