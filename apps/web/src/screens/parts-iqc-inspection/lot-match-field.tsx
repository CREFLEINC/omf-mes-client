import { Button, Checkbox, Table, type Column } from '@crefle/web-ui';
import type { InspectionLotForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { ReactNode } from 'react';

import { formatPackage, formatQty } from '../../patterns/package-qty';

const t = messages.iqcInboundLot.drawer;
const tc = messages.iqcInboundLot.detail.columns;

/** 매칭 칸의 문구 — 기본은 IQC(「자재 관리 LOT 매칭」). 출하 OQC 는 「피킹 LOT 매칭」을 넘긴다(피처 010). */
export interface LotMatchText {
  matchHeading: string;
  selectAll: string;
  selectNone: string;
}

export interface LotMatchFieldProps {
  /** 이 입하 LOT 의 자재 관리 LOT 만(US3-7). */
  lots: readonly InspectionLotForward[];
  uomCode: string;
  value: readonly number[];
  disabled?: boolean;
  /** 머리 글 — 기본 「자재 관리 LOT 매칭」. 파일 첨부 창은 「연결할 자재 관리 LOT」(omf-all-around#296). */
  heading?: string;
  /** 필수 표시(빨간 *) — 파일 첨부 창은 LOT 고르기가 선택이라 끈다(omf-all-around#296). 기본 켬. */
  required?: boolean;
  /** 「자재 관리 LOT를 1개 이상 고르세요」 — [저장]을 눌렀는데 비었을 때. */
  error?: string | null;
  onChange: (next: number[]) => void;
  /** 문구 — 기본은 IQC. `heading` 을 주면 머리 글은 그것이 이긴다. */
  text?: LotMatchText;
  /** 줄 끝에 더 붙일 것 — 출하 OQC 는 그 LOT 의 지금 판정 배지(피처 010). */
  renderExtra?: (lot: InspectionLotForward) => ReactNode;
  /**
   * `table` — 머리 칸 체크로 전부 선택 · 해제하는 표(IQC 결과 입력 창 · 사용자 지시 2026-12-07). 기본 `list` 는 종전 체크 목록 +
   * [전부 선택] · [전부 해제] 단추.
   */
  layout?: 'list' | 'table';
}

/** LOT 번호의 끝 마디를 굵게 — 같은 입하 LOT 의 LOT 은 끝 마디만 다르다. */
export const LotNo = ({ lotNo }: { lotNo: string }) => {
  const cut = lotNo.lastIndexOf('|') + 1;

  return cut > 0 && cut < lotNo.length ? (
    <span className="iqc-inbound-lot-no" title={lotNo}>
      {lotNo.slice(0, cut)}
      <strong>{lotNo.slice(cut)}</strong>
    </span>
  ) : (
    <span className="iqc-inbound-lot-no">{lotNo}</span>
  );
};

/**
 * 결과 입력 창의 「자재 관리 LOT 매칭」(screens/W-01-01.md) — 1개 이상 필수(FR-021 · 2026-11-12), 여러 결과에 같은 LOT 을 매칭해도
 * 된다(US3-3). [전부 선택]은 LOT 마다 매칭으로 저장한다(「전체」라는 따로 된 표시는 없다).
 * 「n회차에도 매칭됨」 줄은 뺐다(사용자 지시 2026-11-30) — 어느 회차가 적용됐는지는 상세의 자재 관리 LOT 표가 보인다.
 */
export const LotMatchField = (props: LotMatchFieldProps) =>
  props.layout === 'table' ? <LotMatchTable {...props} /> : <LotMatchList {...props} />;

/** 한 LOT 을 켜고 끈다 — 켤 때는 목록 순서를 지킨다. */
const toggled = (
  lots: readonly InspectionLotForward[],
  value: readonly number[],
  lotId: number,
): number[] =>
  value.includes(lotId)
    ? value.filter((id) => id !== lotId)
    : lots.map((each) => each.lotId).filter((id) => id === lotId || value.includes(id));

const MatchHeading = ({ heading, required }: { heading: string; required: boolean }) => (
  <h3 id="iqc-inbound-match-head" className="parts-iqc-sub-title">
    {heading}
    {required ? (
      <>
        {' '}
        <span className="required-mark" aria-hidden="true">
          *
        </span>
      </>
    ) : null}
  </h3>
);

/**
 * 표 모양 매칭(사용자 지시 2026-12-07 「목록으로 보여주고 전체 선택 · 해제는 표의 머리 칸에서」) — 첫 열 체크, 머리 칸 체크가
 * 전부 선택 · 해제(일부만 골랐으면 반쯤 찬 표시). 규칙은 목록 모양과 같다.
 */
const LotMatchTable = ({
  lots,
  uomCode,
  value,
  text = t,
  heading = text.matchHeading,
  required = true,
  disabled = false,
  error = null,
  onChange,
  renderExtra,
}: LotMatchFieldProps) => {
  const all = lots.length > 0 && value.length === lots.length;
  const columns: Column<InspectionLotForward>[] = [
    {
      key: 'pick',
      align: 'center',
      width: '44px',
      header: (
        <Checkbox
          checked={all}
          indeterminate={value.length > 0 && !all}
          disabled={disabled || lots.length === 0}
          aria-label={all ? text.selectNone : text.selectAll}
          onChange={() => onChange(all ? [] : lots.map((lot) => lot.lotId))}
        />
      ),
      render: (lot) => (
        <Checkbox
          checked={value.includes(lot.lotId)}
          disabled={disabled}
          aria-label={lot.lotNo}
          onChange={() => onChange(toggled(lots, value, lot.lotId))}
        />
      ),
    },
    { key: 'lotNo', header: tc.lotNo, render: (lot) => <LotNo lotNo={lot.lotNo} /> },
    {
      key: 'qty',
      header: tc.qty,
      align: 'end',
      width: '220px',
      render: (lot) => (
        <>
          {`${formatQty(lot.lotQty)} ${uomCode}`}
          {lot.package === null ? null : (
            <span className="parts-iqc-muted">{` / ${formatPackage(lot.package)}`}</span>
          )}
        </>
      ),
    },
    ...(renderExtra === undefined
      ? []
      : [{ key: 'extra', header: '', width: '120px', render: renderExtra }]),
  ];
  return (
    <section
      className="parts-iqc-card iqc-inbound-match is-table"
      aria-labelledby="iqc-inbound-match-head"
    >
      <MatchHeading heading={heading} required={required} />
      <div className="inspection-queue-table iqc-inbound-match-table">
        <Table
          density="compact"
          zebra={false}
          columns={columns}
          rows={[...lots]}
          getRowId={(lot) => String(lot.lotId)}
        />
      </div>
      {error === null ? null : (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
};

const LotMatchList = ({
  lots,
  uomCode,
  value,
  text = t,
  heading = text.matchHeading,
  required = true,
  disabled = false,
  error = null,
  onChange,
  renderExtra,
}: LotMatchFieldProps) => (
  <section className="parts-iqc-card iqc-inbound-match" aria-labelledby="iqc-inbound-match-head">
    <div className="parts-iqc-block-head">
      <MatchHeading heading={heading} required={required} />
      <span className="parts-iqc-footer-gap" />
      <Button
        variant="outlined"
        size="sm"
        disabled={disabled || lots.length === 0 || value.length === lots.length}
        onClick={() => onChange(lots.map((lot) => lot.lotId))}
      >
        {text.selectAll}
      </Button>
      <Button
        variant="outlined"
        size="sm"
        disabled={disabled || value.length === 0}
        onClick={() => onChange([])}
      >
        {text.selectNone}
      </Button>
    </div>
    <ul className="iqc-inbound-match-list">
      {lots.map((lot) => {
        const checked = value.includes(lot.lotId);

        return (
          <li key={lot.lotId}>
            <Checkbox
              checked={checked}
              disabled={disabled}
              aria-label={lot.lotNo}
              onChange={() => onChange(toggled(lots, value, lot.lotId))}
            />
            <LotNo lotNo={lot.lotNo} />
            <span>{`${formatQty(lot.lotQty)} ${uomCode}`}</span>
            {lot.package === null ? null : (
              <span className="parts-iqc-muted">{formatPackage(lot.package)}</span>
            )}
            {renderExtra?.(lot)}
          </li>
        );
      })}
    </ul>
    {error === null ? null : (
      <p className="field-error" role="alert">
        {error}
      </p>
    )}
  </section>
);
