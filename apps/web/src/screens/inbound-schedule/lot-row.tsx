import { Chip, Icon } from '@crefle/web-ui';
import type { MaterialPackage } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { CutHint } from '../../patterns/cut-hint';
import { locationOptionLabel } from '../../patterns/location-label';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { formatDate } from './period';
import { formatQty, OneLine } from './receipt-status';
import {
  hasLot,
  isMigratedInboundLot,
  lotRowQtyOf,
  stageGroupTone,
  stageTone,
  type InboundLotShare,
} from './stage';
import type { InboundLotProgress, InboundStageCode, InboundStageGroup } from './types';

const t = messages.inboundSchedule;

/**
 * 날짜 칸 — 서버의 일시에서 **공장 달력의 날짜**만 `YYYY.MM.DD` 로. 비면 「—」.
 * 앞 10자리를 자르면 UTC 날짜가 되어 공장 새벽(UTC 전날 밤)의 입하가 하루 앞당겨 보인다.
 */
const dateOf = (value: string | null | undefined): string =>
  value === null || value === undefined || value === ''
    ? t.values.empty
    : formatDate(toPlantDateTimeParts(value)?.date ?? value.slice(0, 10));

/** 모르는 코드는 번역하지 않고 그대로, 중립 색으로 낸다 — 뜻을 지어내지 않는다(C-17 · receipt-status.tsx 와 같은 길). */
const stageLabel = (code: string): string =>
  code in t.stage.code ? t.stage.code[code as InboundStageCode] : code;

/** LOT 줄의 단계 칩. */
export const StageChip = ({ code }: { code: string }) => (
  <Chip variant="status" status={stageTone(code)} size="sm">
    {stageLabel(code)}
  </Chip>
);

/** 묶음 칩 — 왼쪽 「진행」 칸과 발주 머리가 쓴다. 수가 있으면 「검사 대기 2」. */
export const StageGroupChip = ({ group, count }: { group: InboundStageGroup; count?: number }) => (
  <Chip variant="status" status={stageGroupTone(group)} size="sm">
    {count === undefined ? t.stage.group[group] : t.stage.groupCount(t.stage.group[group], count)}
  </Chip>
);

/**
 * 접기 손잡이 — 발주 라인 첫 칸. `aria-expanded` 가 상태를 말하고 접근 이름이 어느 줄인지 밝힌다.
 * 표 부품의 줄 클릭이 없어 단추가 직접 받는다.
 */
export const TreeToggle = ({
  isExpanded,
  label,
  onToggle,
}: {
  isExpanded: boolean;
  label: string;
  onToggle: () => void;
}) => (
  <button
    type="button"
    className="po-board-tree-toggle"
    aria-expanded={isExpanded}
    aria-label={label}
    onClick={onToggle}
  >
    <Icon name="expand_more" size={20} />
  </button>
);

/**
 * LOT 줄 첫 칸의 안내선 자리. 선 자체는 칸(td)이 그린다(app.css — 마지막 줄은 갈고리) — 그래서 줄 높이를 다 쓴다.
 * `data-lot-row` 가 그 줄을 LOT 줄로, `data-last` 가 마지막 줄로 알린다.
 */
export const TreeGuide = ({ isLast }: { isLast: boolean }) => (
  <span
    className="po-board-tree-guide"
    aria-hidden="true"
    data-lot-row="true"
    {...(isLast ? { 'data-last': 'true' } : {})}
  />
);

/**
 * LOT 줄의 입하일 「입하 2026.11.30」 — 공장 달력의 날짜다.
 *
 * LOT 줄에는 지금 할 일을 알려 주는 값만 남긴다(사용자 결정 2026-12-01 · 정리안 B). 검사 결과 글 · 검사 의뢰 번호 ·
 * 입고 전표 번호 · 적치일은 뺐다 — 단계 칩 · 「불량」 칩 · 위치 칸이 같은 것을 말하고, 번호는 검사 조회 · 물류 전표 조회에서 본다.
 */
export const lotReceivedOn = (lot: InboundLotProgress): string =>
  t.lot.receivedOn(dateOf(lot.receiptDatetime));

/**
 * 줄의 일부만 이 발주로 왔을 때(초과분 연결)의 줄 전체 수량 「전체 1,425 KG」. 아니면 `null`.
 * 새 흐름 줄은 수량 칸이 이미 LOT 수량이다 — 덧붙이지 않는다(G2 M2).
 */
export const lotWholeQty = (lot: InboundLotProgress): string | null =>
  lotRowQtyOf(lot) === lot.allocatedQty && lot.allocatedQty !== lot.receivedQty
    ? t.lot.evidence.wholeQty(formatQty(lot.receivedQty), lot.uomCode)
    : null;

/** W-01-16 입하/입고 작업 기록 — 새 흐름 입하 LOT 의 P/O 매칭을 조정하는 곳(005 FR-035). */
export const WORK_RECORD_PATH = '/logistics/inbound-work-record';

/** 그 입하 LOT 을 연 채로 W-01-16 을 연다 — W-01-16 이 상세를 여는 질의 키 `open`(입하 LOT id). */
export const workRecordHref = (inboundLotId: number): string =>
  `${WORK_RECORD_PATH}?${new URLSearchParams({ open: String(inboundLotId) }).toString()}`;

/** 패키징 「봉지 10 × 100」 — 단위 이름, 없으면 코드. */
export const packageText = (pkg: MaterialPackage): string =>
  t.lot.package(pkg.uomName ?? pkg.uomCode, formatQty(pkg.count), formatQty(pkg.qtyPerPackage));

/**
 * 라인의 입하 LOT 몫 한 조각 — 「{IL} · 매칭 {수량} {단위}」 / 「{IL} · 입하 중」. 일부만 적치(입고)됐으면 「· 일부 입고 n/m」
 * 을 붙인다(피처 009 · US1-5) — 다 됐거나 하나도 안 됐으면 붙이지 않는다(단계 칩이 말한다).
 */
export const inboundLotShareText = (share: InboundLotShare): string => {
  if (share.kind !== 'allocated') return t.lot.shareReceiving(share.inboundLotNo);

  const text = t.lot.shareAllocated(
    share.inboundLotNo,
    formatQty(share.allocatedQty),
    share.uomCode,
  );

  return share.receivedLotCount > 0 && share.receivedLotCount < share.lotCount
    ? t.lot.sharePartial(text, share.receivedLotCount, share.lotCount)
    : text;
};

/**
 * 품목코드 칸의 LOT 줄 — LOT 번호. 끝 번호로 줄일 수 있으면(`shortNo` · `lot-short-no.ts`) 「…0001」로 적고, 칸에 커서를 두면
 * 번호 전체가 뜬다. 줄일 수 없는 번호는 전체를 적고 넘치면 말줄임한다(그때도 커서를 두면 전체).
 * 라벨 미부착 줄은 번호 자리에 「라벨 미부착」을 보조색으로 적는다 — 번호를 지어내지 않는다.
 */
export const LotNoCell = ({ lot, shortNo }: { lot: InboundLotProgress; shortNo?: string }) => {
  if (lot.lotNo === null) {
    return <span className="po-board-lot-meta">{t.lot.labelMissing}</span>;
  }

  return (
    /* 커서를 올리면 바로 뜬다(사용자 지시 2026-12-06) — 줄인 번호라 전체를 보려고 올리는 자리다. */
    <CutHint className="po-board-lot-no" text={lot.lotNo} always={shortNo !== undefined} delay={0}>
      {/* 화면 낭독기 · 찾기는 번호 전체를 읽는다 — 줄인 표시는 눈으로 보는 사람의 것이다. */}
      <span
        data-cut-text
        className="cut-hint-text"
        {...(shortNo === undefined ? {} : { 'aria-label': lot.lotNo })}
      >
        {shortNo === undefined ? lot.lotNo : t.lot.shortNo(shortNo)}
      </span>
    </CutHint>
  );
};

/**
 * 품목명 칸의 LOT 줄(발주 수량 칸까지 합친 칸) — 패키징 · 입하일 · 매칭 조정이 **줄마다 같은 자리**에 선다
 * (사용자 결정 2026-12-01 · 정리안 B). 입하 LOT 번호는 라인 줄의 몫 글에 이미 있어 줄마다 되풀이하지 않는다.
 * 라벨 미부착 줄은 패키징 자리에 입하번호(POP 의 입하 라인 목록에서 찾는 번호)를 적는다.
 * 매칭 조정 링크는 새 흐름 입하 LOT 에만 선다 — W-01-16 권한이 없으면(`canOpenWorkRecord` 거짓) 세우지 않는다(갈 수 없는
 * 곳을 글로 알리는 안내는 두지 않는다 · 사용자 지시 2026-11-18).
 */
export const LotDetailCell = ({
  lot,
  canOpenWorkRecord = false,
}: {
  lot: InboundLotProgress;
  canOpenWorkRecord?: boolean;
}) => {
  const wholeQty = lotWholeQty(lot);
  const isNewFlow =
    lot.inboundLotId !== null &&
    lot.inboundLotNo !== null &&
    !isMigratedInboundLot(lot.inboundLotNo);

  return (
    <span className="po-board-lot-detail">
      <span className="po-board-lot-meta po-board-lot-pack">
        {hasLot(lot)
          ? lot.package !== null && packageText(lot.package)
          : t.lot.evidence.receiptNo(lot.inboundReceiptNo)}
      </span>
      <span className="po-board-lot-meta po-board-lot-date">{lotReceivedOn(lot)}</span>
      {wholeQty !== null && <span className="po-board-lot-meta">{wholeQty}</span>}
      {isNewFlow && lot.inboundLotId !== null && canOpenWorkRecord && (
        <Link className="po-board-lot-link" to={workRecordHref(lot.inboundLotId)}>
          {t.lot.workRecordLink}
        </Link>
      )}
    </span>
  );
};

/**
 * 창고 칸의 LOT 줄 — 적치된(또는 임시 적치된) 위치. 다른 화면과 같은 「코드 · 별칭」 표기(omf-all-around#268 ·
 * `locationOptionLabel`). 아직 자리가 없으면 빈 칸.
 *
 * 피처 009 — 서버의 `putawayLocation` 을 쓴다. 지시 없이 적치했으면 입고 라인의 도착 위치(임시 적치면 그 창고 「창고 전체」),
 * 지시로 적치했으면 그 지시의 실제 위치다(시안 결정 — 지금은 지시에서만 읽었다).
 */
export const lotLocation = (lot: InboundLotProgress): string => {
  const place = lot.putawayLocation ?? lot.putaway;

  if (place === null || place.locationCode === null) return '';

  return locationOptionLabel({
    locationCode: place.locationCode,
    locationName: place.locationName,
    aliasName: place.locationAliasName,
  });
};

/** 다음 할 일의 글 — POP · PDA 의 일만 글자로 낸다. 옛 서버의 `POST_RECEIPT` 와 모르는 값은 비운다(C-17). */
const nextActionText = (lot: InboundLotProgress): string => {
  if (lot.nextActionCode === 'ISSUE_LABEL') return t.lot.issueLabelOnPop;
  if (lot.nextActionCode === 'PUTAWAY') return t.lot.putawayOnPda;

  return '';
};

/**
 * 창고 칸의 LOT 줄 — **지금 어디에 있고 무엇을 기다리는가**를 한 자리에서 말한다(사용자 결정 2026-12-01 · 정리안 B).
 *
 * - 자리가 있으면(적치 · 임시 적치) 그 위치와 적치 방식 칩(지정 위치 · 미지정 위치 · 임시 적치, 피처 009). 지시로 적치한 LOT 은 칩이 없다.
 * - 아직 없으면 다음 할 일 — **서버가 정한 것만**(C-17). 이 화면이 하던 「입고 처리」는 없어졌다(피처 009 · FR-003).
 *   검사는 품질팀의 일이라 검사 단계 줄에는 할 일이 없다(사용자 결정 2026-10-29 · #909).
 * - 보류 줄은 보류 사유 이름.
 * - 불합격 LOT 은 「불량」 칩 — 불량창고로만 적치한다(피처 009 · 시안 결정).
 */
export const LotPlaceCell = ({ lot }: { lot: InboundLotProgress }) => {
  const place = lotLocation(lot);
  const mode = lot.putawayModeCode;
  const action = nextActionText(lot);
  const defective = lot.lotStatusCode === 'DEFECTIVE' && (
    <Chip variant="status" status="error" size="sm">
      {t.lot.defective}
    </Chip>
  );

  if (place !== '') {
    return (
      <span className="po-board-lot-location">
        <OneLine text={place} />
        {mode != null && (
          <Chip variant="status" status="idle" size="sm">
            {t.lot.mode[mode]}
          </Chip>
        )}
        {defective}
      </span>
    );
  }

  if (action === '' && lot.blockedReasons.length === 0 && defective === false) return null;

  return (
    <span className="po-board-lot-location">
      {action !== '' && <span className="po-board-lot-note">{action}</span>}
      {lot.blockedReasons.map((reason) => (
        <OneLine key={reason.code} text={reason.name} />
      ))}
      {defective}
    </span>
  );
};
