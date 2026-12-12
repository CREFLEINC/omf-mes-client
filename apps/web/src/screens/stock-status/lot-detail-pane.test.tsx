import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { balance, expiredLotDetail, heldLotDetail, plainLotDetail } from './fixtures';
import { LotDetailPane, type LotDetailPaneProps } from './lot-detail-pane';
import type { ReferenceSource } from './lookups';

const t = messages.stockStatus;

const TODAY = new Date(2026, 7, 8);

const source = (values: [number, string][], overrides: Partial<ReferenceSource> = {}) =>
  ({
    entries: values.map(([id, label]) => ({ value: String(id), label, isActive: true })),
    isError: false,
    isLoading: false,
    ...overrides,
  }) satisfies ReferenceSource;

const UOMS = source([[9501, 'SAMPLE-EA']]);
const PARTNERS = source([[9601, 'SAMPLE-PTR-01 · 합성 거래처 가']]);

const ROW = balance({ groupBy: 'LOT', lotId: 9401 });

const renderPane = (overrides: Partial<LotDetailPaneProps> = {}) => {
  const onRetryReferences = vi.fn<() => void>();

  render(
    <LotDetailPane
      row={ROW}
      detail={heldLotDetail(TODAY)}
      today={TODAY}
      uomLookup={UOMS}
      partnerLookup={PARTNERS}
      onRetryReferences={onRetryReferences}
      {...overrides}
    />,
  );

  return { onRetryReferences, user: userEvent.setup() };
};

const valueOf = (label: string): string => {
  const header = screen.getAllByRole('rowheader').find((node) => node.textContent === label);
  const cell = header?.nextElementSibling;

  if (cell === undefined || cell === null) {
    throw new Error(`「${label}」의 값 칸을 찾지 못했습니다.`);
  }

  return cell.textContent ?? '';
};

describe('LotDetailPane — 수량 다섯', () => {
  it('보유·예약·피킹·보류·가용 다섯이 보인다', () => {
    renderPane();

    expect(valueOf(t.detail.onHandQty)).toContain('120');
    expect(valueOf(t.detail.reservedQty)).toContain('20');
    expect(valueOf(t.detail.pickedQty)).toContain('5');
    expect(valueOf(t.detail.blockedQty)).toContain('10');
    expect(valueOf(t.detail.availableQty)).toContain('77');
  });

  it('가용을 화면이 다시 계산하지 않는다', () => {
    renderPane();

    expect(valueOf(t.detail.availableQty)).toContain('77');
    expect(valueOf(t.detail.availableQty)).not.toContain('85');
  });

  it('수량의 단위를 이름으로 낸다', () => {
    renderPane();

    expect(screen.getAllByText('SAMPLE-EA').length).toBeGreaterThan(0);
  });
});

describe('LotDetailPane — 유효기한 표식', () => {
  it('임박한 LOT에 임박 표식이 붙고 경과 표식은 붙지 않는다', () => {
    renderPane({ detail: heldLotDetail(TODAY) });

    expect(screen.getByText(t.detail.expirySoon)).toBeInTheDocument();
    expect(screen.queryByText(t.detail.expiryPassed)).not.toBeInTheDocument();
  });

  it('기한이 지난 LOT에 경과 표식이 붙고 임박 표식은 붙지 않는다', () => {
    renderPane({ detail: expiredLotDetail(TODAY) });

    expect(screen.getByText(t.detail.expiryPassed)).toBeInTheDocument();
    expect(screen.queryByText(t.detail.expirySoon)).not.toBeInTheDocument();
  });

  it('유효기한이 없으면 표식이 없다', () => {
    renderPane({ detail: plainLotDetail() });

    expect(screen.queryByText(t.detail.expirySoon)).not.toBeInTheDocument();
    expect(screen.queryByText(t.detail.expiryPassed)).not.toBeInTheDocument();
    expect(valueOf(t.detail.expiryDate)).toBe(t.values.empty);
  });
});

describe('LotDetailPane — LOT 속성', () => {
  it('LOT 번호·유형·상태·제조 시각·초기 수량·비고를 낸다', () => {
    renderPane();

    expect(screen.getByText('SAMPLE-LOT-0001')).toBeInTheDocument();
    expect(screen.getByText('SAMPLE_LOT_T_A')).toBeInTheDocument();
    expect(screen.getByText('SAMPLE_LOT_S_A')).toBeInTheDocument();
    expect(valueOf(t.detail.manufacturedAt)).not.toBe(t.values.empty);
    expect(valueOf(t.detail.initialQty)).toContain('150');
    expect(valueOf(t.detail.remarks)).toBe('합성 비고입니다');
  });

  it('비고가 없으면 빈칸이 아니라 대시다', () => {
    renderPane({ detail: plainLotDetail() });

    expect(valueOf(t.detail.remarks)).toBe(t.values.empty);
  });
});

describe('LotDetailPane — 외부 식별자', () => {
  it('식별자와 유형을 낸다', () => {
    renderPane();

    expect(screen.getByText('SAMPLE-EXT-0001')).toBeInTheDocument();
    expect(screen.getByText('SAMPLE-EXT-0002')).toBeInTheDocument();
    expect(screen.getByText('SAMPLE_EXT_T_A')).toBeInTheDocument();
  });

  it('발급처가 없으면 「(자체 부여)」로 적는다', () => {
    renderPane();

    expect(screen.getByText(t.detail.issuedBySelf)).toBeInTheDocument();
    expect(screen.getByText('SAMPLE-PTR-01 · 합성 거래처 가')).toBeInTheDocument();
  });

  it('SUPPLIER_LOT 은 「공급사 LOT」으로, 모르는 코드는 코드 그대로 낸다', () => {
    const detail = heldLotDetail(TODAY);
    const [first, ...rest] = detail.externalIdentifiers;
    renderPane({
      detail: {
        ...detail,
        externalIdentifiers: [{ ...first!, identifierTypeCode: 'SUPPLIER_LOT' }, ...rest],
      },
    });

    expect(screen.getByText(t.detail.identifierTypeNames.SUPPLIER_LOT!)).toBeInTheDocument();
    expect(screen.queryByText('SUPPLIER_LOT')).not.toBeInTheDocument();
    expect(screen.getByText('SAMPLE_EXT_T_B')).toBeInTheDocument();
  });

  it('외부 식별자가 없으면 그 사실을 낸다', () => {
    renderPane({ detail: plainLotDetail() });

    expect(screen.getByText(t.detail.noExternalIdentifiers)).toBeInTheDocument();
  });
});

describe('LotDetailPane — 보류', () => {
  it('해제되지 않은 보류를 함께 낸다', () => {
    renderPane();

    expect(screen.getByText(t.detail.holds.wholeLot)).toBeInTheDocument();
    expect(screen.getByText('SAMPLE_HOLD_R_A')).toBeInTheDocument();
  });

  it('화면 코드나 이슈 번호가 보이지 않는다', () => {
    renderPane();

    expect(document.body.textContent ?? '').not.toMatch(/[MW]-0\d-\d\d|#\d{3}/);
  });
});

describe('LotDetailPane — 조회 전용', () => {
  it('참조가 성하면 버튼도 링크도 없다', () => {
    renderPane();

    expect(screen.getByText('SAMPLE-LOT-0001')).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('기한이 지난 LOT에도 보류 수단이 없다', () => {
    renderPane({ detail: expiredLotDetail(TODAY) });

    expect(screen.getByText(t.detail.expiryPassed)).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('내부 번호가 구획에 보이지 않는다', () => {
    const { container } = render(
      <LotDetailPane
        row={ROW}
        detail={heldLotDetail(TODAY)}
        today={TODAY}
        uomLookup={UOMS}
        partnerLookup={PARTNERS}
        onRetryReferences={vi.fn()}
      />,
    );

    expect(screen.getByText('SAMPLE-LOT-0001')).toBeInTheDocument();

    for (const id of ['9401', '9301', '9501', '9601', '9701', '9801']) {
      expect(container).not.toHaveTextContent(id);
    }
  });
});

describe('LotDetailPane — 참조 실패', () => {
  it('실패하면 사유와 다시 시도가 이 구획에 나온다', async () => {
    const { onRetryReferences, user } = renderPane({
      uomLookup: source([], { isError: true }),
    });

    expect(screen.getByText(t.detail.referencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });

  it('발급처만 실패해도 같은 자리가 밝힌다', () => {
    renderPane({ partnerLookup: source([], { isError: true }) });

    expect(screen.getByText(t.detail.referencesFailed)).toBeInTheDocument();
  });

  it('참조가 성하면 실패 안내가 없다', () => {
    renderPane();

    expect(screen.queryByText(t.detail.referencesFailed)).not.toBeInTheDocument();
  });

  it('참조가 아직 오지 않았으면 로딩 표기다', () => {
    renderPane({ uomLookup: source([], { isLoading: true }) });

    expect(screen.getAllByText(t.values.referenceLoading).length).toBeGreaterThan(0);
    expect(screen.queryByText(t.values.unknown)).not.toBeInTheDocument();
  });
});
