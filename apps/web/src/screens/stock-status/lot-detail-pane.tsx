import { Button, Chip, type ChipStatus, type Column, EmptyState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { formatTransactionAt } from './as-of';
import { DetailBlock, InfoTable, type InfoItem } from './detail-block';
import type { StockCodeNames } from './code-names';
import { qualityTone } from './code-tone';
import { classifyExpiry } from './expiry';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { LotHoldTable } from './lot-hold-table';
import type { BalanceView, LotDetailView, LotExternalIdentifierView } from './types';

const t = messages.stockStatus;

/**
 * 외부 식별자 표의 열 폭. 잔액 표와 같은 규칙이다 — **모든 열이 폭을 지정하고** 합을
 * `.wide-table` 하한(928px) 아래로 누르지 않는다(미지정 열은 고정 배치에서 잔여분을 받아
 * 선언과 실렌더가 어긋난다 — 브라우저 확인 F-B2).
 */
const IDENTIFIER_WIDTH = {
  type: '200px',
  identifier: '240px',
  issuedBy: '240px',
  system: '248px',
} as const;

/** 값이 없는 칸은 비워 두지 않는다 — 자료가 없는 것인지 화면이 빠뜨린 것인지 구분되지 않는다. */
const orEmptyMark = (value: string | null): ReactNode => value ?? t.values.empty;

/**
 * 값 목록이 확정되지 않은 코드의 배지. **중립 변형 하나로만 쓴다**(계획 결정 12) —
 * 값 집합을 모르는 채 색을 가르면 뜻을 지어내는 것이다.
 */
const codeChip = (code: string, status?: ChipStatus): ReactNode => (
  <Chip variant="status" size="sm" status={status}>
    {code}
  </Chip>
);

const buildIdentifierColumns = (
  partnerLookup: ReferenceSource,
): Column<LotExternalIdentifierView>[] => [
  {
    key: 'identifierTypeCode',
    align: 'center',
    header: t.detail.identifierType,
    width: IDENTIFIER_WIDTH.type,
    /* 아는 코드는 이름으로(「공급사 LOT」), 모르는 코드는 지어내지 않고 코드 그대로(omf-all-around#405). */
    render: (identifier) =>
      codeChip(
        t.detail.identifierTypeNames[identifier.identifierTypeCode] ??
          identifier.identifierTypeCode,
      ),
  },
  {
    key: 'externalIdentifier',
    header: t.detail.externalIdentifier,
    width: IDENTIFIER_WIDTH.identifier,
    render: (identifier) => identifier.externalIdentifier,
  },
  {
    key: 'partner',
    header: t.detail.issuedBy,
    width: IDENTIFIER_WIDTH.issuedBy,
    /*
     * **`null`이 확정된 뜻을 갖는 자리다** — 발급처가 비어 있으면 우리 쪽에서 붙인 번호다.
     * `toReference`에 그냥 넘기면 「알 수 없음」이 되어 *값이 잘못됐다*는 뜻으로 뒤집힌다.
     */
    render: (identifier) =>
      identifier.partnerId === null
        ? t.detail.issuedBySelf
        : describeReference(toReference(partnerLookup, identifier.partnerId)),
  },
  {
    key: 'externalSystemCode',
    header: t.detail.externalSystem,
    width: IDENTIFIER_WIDTH.system,
    render: (identifier) =>
      identifier.externalSystemCode === null
        ? t.values.empty
        : codeChip(identifier.externalSystemCode),
  },
];

export interface LotDetailPaneProps {
  /**
   * 고른 **잔액 줄**. 수량 다섯이 여기서 온다 — 계약의 `Lot`은 만들어질 때의 초기 수량만 갖고
   * 지금 남은 양은 잔액 응답이 나른다.
   */
  row: BalanceView;
  detail: LotDetailView;
  /**
   * 유효기한 판정의 「오늘」. **밖에서 준다** — 판정을 순수하게 두어야 테스트가 실행 환경의
   * 시각을 검사하지 않는다.
   */
  today: Date;
  uomLookup: ReferenceSource;
  partnerLookup: ReferenceSource;
  /** 이 구획이 이름을 내는 참조(단위·발급처)의 복구. 조건 줄·목록의 참조는 그쪽이 소유한다. */
  onRetryReferences: () => void;
  /** LOT 상태 이름(서버 코드 목록 LOT_STATUS · omf-all-around#360). 없으면 코드를 그대로 보인다. */
  codeNames?: StockCodeNames;
  /** 목록 · 상세가 위아래로 놓였다 — 수량을 한 줄로 편다. */
  isStacked?: boolean;
  /** 구획 맨 위 오른쪽의 일 단추 — [실사 입력] · [재고 조정] · [재등록] · [폐기 요청](omf-all-around#375 · 사용자 지시 2026-12-03). */
  actions?: ReactNode;
  /** 블라인드 실사를 고른 동안 수량을 가린다(omf-all-around#393 · 명세 2장). */
  hideQuantities?: boolean;
  /** LOT 정보 표 바로 아래 「실사 입력」 구획(열었을 때만 · 사용자 지시 2026-12-03). */
  countInput?: ReactNode;
}

/**
 * 고른 LOT의 상세 — **아래 구획**이다(계획 결정 2).
 *
 * 드로어도 창도 아니다. 디자인 시스템에 드로어가 없고(설치본 실측), 창으로 대체하면
 * 목록이 가려져 「고르고 다시 목록으로 돌아가는」 이 화면의 반복 조회가 매번 열고 닫는 일이
 * 된다. 창이 없으니 **#45(창 안 선택칸이 잘린다)가 걸릴 자리가 원천적으로 없다.**
 *
 * **조회만 한다.** 등록·수정·보류 해제 수단이 하나도 없다 — 계약에 `PUT /trace/lots/{lotId}`가
 * 있으나 이 화면은 재고 현황 조회다. 유효기한이 지나도 **표식만** 내고 보류를 걸지 않는다
 * (이슈 §4 미결 5 — 정책 미정).
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const LotDetailPane = ({
  row,
  detail,
  today,
  uomLookup,
  partnerLookup,
  onRetryReferences,
  codeNames,
  isStacked = false,
  actions,
  hideQuantities = false,
  countInput,
}: LotDetailPaneProps) => {
  const { lot } = detail;
  const expiry = classifyExpiry(lot.expiryDate, today);

  /** 잔액 줄의 단위. 다섯 수량이 모두 이 단위로 세어진다. */
  const rowUom = describeReference(toReference(uomLookup, row.uomId));

  const quantities: InfoItem[] = [
    { key: 'onHandQty', label: t.detail.onHandQty, value: row.onHandQty },
    { key: 'reservedQty', label: t.detail.reservedQty, value: row.reservedQty },
    { key: 'pickedQty', label: t.detail.pickedQty, value: row.pickedQty },
    { key: 'blockedQty', label: t.detail.blockedQty, value: row.blockedQty },
    {
      key: 'availableQty',
      label: t.detail.availableQty,
      /*
       * **서버가 계산해 내려준 값을 그대로 그린다**(계약에서 `readonly`).
       * 보유−예약−피킹−보류를 화면이 다시 빼면 서버와 다른 답을 낼 수 있다(이슈 §6).
       */
      value: row.availableQty,
    },
    { key: 'uom', label: t.detail.uom, value: rowUom },
  ];

  const attributes: InfoItem[] = [
    /* LOT 번호는 길어 한 줄을 다 쓴다 — 두 줄로 꺾이지 않게(사용자 지시). */
    { key: 'lotNo', label: t.fields.lot, value: lot.lotNo, wide: true },
    {
      key: 'lotTypeCode',
      label: t.detail.lotType,
      value: codeChip(codeNames?.lotType(lot.lotTypeCode) ?? lot.lotTypeCode),
    },
    {
      key: 'statusCode',
      label: t.detail.status,
      value: codeChip(
        codeNames?.quality(lot.statusCode) ?? lot.statusCode,
        qualityTone(lot.statusCode),
      ),
    },
    {
      key: 'manufacturedAt',
      label: t.detail.manufacturedAt,
      value: orEmptyMark(formatTransactionAt(lot.manufacturedAt)),
    },
    {
      key: 'expiryDate',
      label: t.detail.expiryDate,
      value: (
        /* 날짜와 표식을 한 줄에 — 세로로 쌓이면 이 줄만 높아진다(사용자 지시 2026-12-02). */
        <span className="stock-status-info-inline">
          <span>{orEmptyMark(lot.expiryDate)}</span>
          {/*
           * **코드값이 아니라 날짜로 판정되는 사실**이라 경고 변형을 쓴다(계획 결정 12의 예외).
           * 셋 중 하나만 나오고, 표식이 없는 것이 기본이다.
           */}
          {expiry !== 'none' && (
            <Chip variant="status" status="warning" size="sm">
              {expiry === 'passed' ? t.detail.expiryPassed : t.detail.expirySoon}
            </Chip>
          )}
        </span>
      ),
    },
    {
      key: 'initialQty',
      label: t.detail.initialQty,
      /* 초기 수량은 LOT의 단위로 센다 — 잔액 줄의 단위와 같다는 보장이 계약에 없다. */
      /* 블라인드 실사 중에는 수량 대신 「블라인드」 표식(실사 목록 · 실사 정보와 같은 표식 · 사용자 지시 2026-12-03). */
      value: hideQuantities ? (
        <Chip variant="status" size="sm" status="idle">
          {messages.stocktaking.inStatus.blindBadge}
        </Chip>
      ) : (
        `${String(lot.initialQty)} ${describeReference(toReference(uomLookup, lot.uomId))}`
      ),
    },
    { key: 'remarks', label: t.detail.remarks, value: orEmptyMark(lot.remarks), wide: true },
  ];

  /* 이 구획이 이름을 내는 참조 둘 중 **하나라도** 실패하면 안내와 복구 수단을 낸다. */
  const hasReferenceError = uomLookup.isError || partnerLookup.isError;

  return (
    <>
      <DetailBlock title={t.detail.info} actions={actions}>
        <InfoTable label={t.detail.attributes(lot.lotNo)} items={attributes} />
      </DetailBlock>

      {countInput}

      {/* 유효기한 기준·수량 출처 안내문은 걷었다(사용자 지시 2026-11-18). */}
      <DetailBlock
        title={t.detail.quantities}
        /* 블라인드 실사 중 안내는 제목 옆 ⓘ 말풍선으로(사용자 지시 2026-12-03). */
        titleInfo={hideQuantities ? messages.stocktaking.inStatus.blindHidden : undefined}
        divided
      >
        {/* 상하 배치면 칸이 넓어 수량 여섯을 한 줄에 둔다(사용자 지시 2026-12-02). 좌우 배치는 두 짝씩. */}
        {!hideQuantities && (
          <InfoTable label={t.detail.quantities} items={quantities} inline={isStacked} />
        )}
      </DetailBlock>

      {/*
       * **빈 상태를 만드는 자리는 하나다** — 표를 늘 그리고 `empty` 슬롯이 0건을 맡는다.
       * 바로 아래 보류 표와 같은 형태로 맞춘다.
       */}
      <div className="stock-status-detail-block is-divided">
        <div className="wide-table">
          <Table
            density="compact"
            caption={t.detail.externalIdentifiers}
            columns={buildIdentifierColumns(partnerLookup)}
            rows={detail.externalIdentifiers}
            /* **이 문자열은 화면에 나오지 않는다** — React key로만 쓰인다(#44). */
            getRowId={(identifier) => String(identifier.lotExternalIdentifierId)}
            empty={<EmptyState size="sm" title={t.detail.noExternalIdentifiers} />}
          />
        </div>
      </div>

      {!hideQuantities && (
        <div className="stock-status-detail-block is-divided">
          <LotHoldTable holds={detail.holds} uomLookup={uomLookup} />
        </div>
      )}

      {hasReferenceError && (
        <div className="field-cell">
          <span className="field-note">{t.detail.referencesFailed}</span>
          <Button variant="outlined" size="sm" onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
