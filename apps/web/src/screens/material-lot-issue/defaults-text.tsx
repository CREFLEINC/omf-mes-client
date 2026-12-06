import { messages } from '@omf-mes/i18n';

import type { UomOption } from '../../patterns/material-lot-batch';
import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import type { Pair } from './types';

const tp = messages.materialLotIssue.precreate;

/** 품목 기본 보관 단위 글 — 「봉지 100 EA」(환산이 없으면 단위만). 없으면 null. 단위는 이름, 이름이 비면 코드(G2 L17). */
export const storageText = (
  storage: { uomId: number; qtyPerPackage: number | null } | null | undefined,
  uoms: readonly UomOption[] | undefined,
  baseUomCode: string,
): string | null => {
  if (storage === null || storage === undefined) return null;
  const found = uoms?.find((row) => row.uomId === storage.uomId);
  const unit =
    found === undefined ? '' : found.uomName.trim() === '' ? found.uomCode : found.uomName;
  return storage.qtyPerPackage === null
    ? unit
    : `${unit} ${formatBaseQty(storage.qtyPerPackage, baseUomCode)}`;
};

/**
 * 기본 정보 한 줄 — 품목 기본값(피처 014 · W-06-05 자재 LOT 기본크기 · 패키징). 「1,000 EA · BAG 10」 /
 * 「500 EA · 패키징 없음」, 기본값이 없으면 「기본 단위 설정 없음」, 환산이 없으면 「품목 단위 환산 없음」(빨강).
 * `withPackageQty` 면 상세 머리 「소포장 단위」 칸 — 「1,000 KG = BAG 40 × 25 KG」(LOT 수량 = 패키징 수 × 패키징당 수량,
 * 사용자 지시 2026-12-06: 가운뎃점 대신 「=」, 패키징당 수량에 단위, 「(품목·BOM 정보)」 꼬리 제거).
 */
export const pairDefaultLine = (
  pair: Pick<Pair, 'defaultsStatus' | 'lotDefaults' | 'item'>,
  withPackageQty = false,
): { text: string; isMissing: boolean } => {
  if (pair.defaultsStatus === 'NO_CONVERSION') return { text: tp.noConversion, isMissing: true };
  const defaults = pair.lotDefaults;
  if (pair.defaultsStatus === 'NO_DEFAULT' || defaults === null) {
    return { text: tp.noDefault, isMissing: true };
  }
  const qty = formatBaseQty(defaults.lotQty, pair.item.baseUomCode);
  if (defaults.packageCount === null || defaults.packageUomCode === null) {
    return { text: tp.defaultUnpackaged(qty), isMissing: false };
  }
  const per = Math.round((defaults.lotQty / defaults.packageCount) * 1e6) / 1e6;
  if (withPackageQty) {
    const pkg = `${defaults.packageUomCode} ${formatQty(defaults.packageCount)} × ${formatBaseQty(per, pair.item.baseUomCode)}`;
    return { text: tp.headPackaged(qty, pkg), isMissing: false };
  }
  const pkg = `${defaults.packageUomCode} ${formatQty(defaults.packageCount)}`;
  return { text: tp.defaultPackaged(qty, pkg), isMissing: false };
};

/** 목록의 두 칸 — LOT 수량(「1,000」 — 단위는 단위 칸)과 LOT당 소포장(「10 BAG」 · 「패키징 없음」). 기본값이 없으면 앞 칸에 사유(빨강). */
export const pairDefaultCells = (
  pair: Pick<Pair, 'defaultsStatus' | 'lotDefaults' | 'item'>,
): { lotSize: string; packageQty: string; isMissing: boolean } => {
  const defaults = pair.lotDefaults;
  if (pair.defaultsStatus === 'NO_CONVERSION') {
    return { lotSize: tp.noConversion, packageQty: '—', isMissing: true };
  }
  if (pair.defaultsStatus === 'NO_DEFAULT' || defaults === null) {
    return { lotSize: tp.noDefault, packageQty: '—', isMissing: true };
  }
  const lotSize = formatQty(defaults.lotQty);
  const packageQty =
    defaults.packageCount === null || defaults.packageUomCode === null
      ? tp.noPackage
      : `${formatQty(defaults.packageCount)} ${defaults.packageUomCode}`;
  return { lotSize, packageQty, isMissing: false };
};

export const PairDefaultsText = ({
  pair,
  withPackageQty = false,
}: {
  pair: Pick<Pair, 'defaultsStatus' | 'lotDefaults' | 'item'>;
  withPackageQty?: boolean;
}) => {
  const line = pairDefaultLine(pair, withPackageQty);
  return <span className={line.isMissing ? 'mlot-issue-bad' : undefined}>{line.text}</span>;
};
