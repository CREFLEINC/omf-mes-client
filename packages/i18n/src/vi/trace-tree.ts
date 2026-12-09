import type { ko } from '../ko';
import type { Translated } from './translated';

/** W-02-13 Truy vết sản xuất theo vật tư · W-02-14 Truy vết ngược theo sản phẩm (feature 015). */
const num = (value: number): string => value.toLocaleString('vi-VN');

export const traceTree: Translated<typeof ko.traceTree> = {
  material: {
    title: 'Truy vết sản xuất theo vật tư',
    scanLabel: 'Số LOT',
    scanPlaceholder: 'LOT vật tư, nhập hàng, NCC',
    partner: 'Nhà cung cấp',
    /** 상대 선택 칸의 흐린 문구 — 조회 줄 선택칸 폭(176px)에 잘리지 않는 길이. */
    partnerPlaceholder: 'Hãy chọn',
    partnerRequired: 'Hãy chọn nhà cung cấp',
    period: 'Ngày nhập hàng',
    recentDate: 'Đưa vào',
    noDate: 'Chưa đưa vào',
    conditionDate: 'Ngày nhập',
    conditionFoot:
      'Tải 100 LOT mỗi lần theo ngày nhập hàng mới nhất. Cả LOT chưa đưa vào sản xuất cũng hiện ra.',
    conditionEmptyHint: 'Hãy đổi nhà cung cấp hoặc ngày nhập hàng.',
    pickHint:
      'Hiển thị vật tư đã chọn trở thành sản phẩm gì và đã xuất cho khách hàng nào.',
    notFoundHint:
      'Hãy kiểm tra đó có phải số LOT quản lý vật tư, LOT nhập hàng, LOT nhà cung cấp của nhà máy này không.',
    otherTitle: 'Đây là số LOT sản phẩm',
    otherBody: 'Để tìm vật tư nguyên nhân từ sản phẩm, hãy mở ở Truy vết ngược theo sản phẩm.',
    otherOpen: 'Mở ở Truy vết ngược theo sản phẩm',
    endTitle: 'LOT sản phẩm bị ảnh hưởng',
    endEmpty: 'Chưa được đưa vào sản xuất',
    endNote:
      'Bán thành phẩm đã đưa hết vào W/O tiếp theo thì không hiện ở đây. LOT có từ hai lần xuất trở lên được rút gọn thành «và n lần khác»; tệp tải về ghi mỗi lần xuất một dòng.',
    forbidden: 'Hãy đề nghị quản trị viên cấp quyền «Truy vết sản xuất theo vật tư».',
  },
  product: {
    title: 'Truy vết ngược theo sản phẩm',
    scanLabel: 'Số',
    scanPlaceholder: 'LOT sản phẩm, số xuất hàng, serial',
    partner: 'Khách hàng',
    /** 상대 선택 칸의 흐린 문구 — 조회 줄 선택칸 폭(176px)에 잘리지 않는 길이. */
    partnerPlaceholder: 'Hãy chọn',
    partnerRequired: 'Hãy chọn khách hàng',
    period: 'Ngày xuất hàng',
    recentDate: 'Ngày chuẩn',
    noDate: 'Chưa xuất',
    conditionDate: 'Ngày xuất',
    conditionFoot:
      'Hiển thị 100 LOT sản phẩm đã phân bổ cho lần xuất đã hoàn tất, theo ngày xuất mới nhất.',
    conditionEmptyHint: 'Hãy đổi khách hàng hoặc ngày xuất hàng.',
    pickHint:
      'Hiển thị sản phẩm đã chọn được làm từ những vật tư nào.',
    notFoundHint:
      'Hãy kiểm tra đó có phải số xuất hàng đã hoàn tất, LOT sản phẩm, số serial của nhà máy này không.',
    otherTitle: 'Đây là số LOT vật tư',
    otherBody: 'Để xem vật tư đã đi đâu, hãy mở ở Truy vết sản xuất theo vật tư.',
    otherOpen: 'Mở ở Truy vết sản xuất theo vật tư',
    endTitle: 'LOT nguyên vật liệu đã đưa vào',
    endEmpty: 'Không có ghi nhận đưa vật tư vào',
    endNote:
      'Bán thành phẩm là công đoạn trung gian nên không hiện ở đây. LOT tách hiển thị nhà cung cấp và ngày nhập hàng của LOT gốc. LOT nguyên vật liệu đưa vào hai W/O thì mỗi W/O một dòng.',
    forbidden: 'Hãy đề nghị quản trị viên cấp quyền «Truy vết ngược theo sản phẩm».',
  },
  filterPane: 'Điều kiện tra cứu',
  export: 'Xuất Excel',
  periodPlaceholder: 'Ngày bắt đầu ~ ngày kết thúc',
  period: {
    required: 'Hãy chọn ngày bắt đầu',
    invalid: 'Hãy chọn kỳ theo dạng yyyy-MM-dd',
    reversed: 'Ngày kết thúc trước ngày bắt đầu',
    tooLong: 'Chỉ chọn được kỳ tối đa 366 ngày',
  },
  list: {
    pane: 'Danh sách LOT',
    recentTitle: 'LOT gần đây',
    scanTitle: 'LOT đã quét',
    conditionTitle: (partner: string, from: string, to: string): string =>
      `${partner} ${from} ~ ${to}`,
    caption: 'Danh sách LOT',
    count: (count: number): string => num(count),
    scanCount: (count: number, cap: number): string => `${num(count)} / ${num(cap)}`,
    ofTotal: (loaded: number, total: number): string => `${num(loaded)} / ${num(total)}`,
    more: (next: number, remaining: number): string =>
      next < remaining
        ? `Xem thêm ${num(next)} (còn ${num(remaining)})`
        : `Xem ${num(remaining)} còn lại`,
    columns: {
      lotNo: 'Số LOT',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      source: 'Số đã quét',
      status: 'Trạng thái',
    },
    sortKinds: {
      CONSUMED: 'Đưa vào',
      INBOUND: 'Nhập hàng',
      SHIPPED: 'Xuất',
      RECEIVED: 'Nhập',
    },
    openRow: (lotNo: string): string => `Mở phả hệ ${lotNo}`,
    loading: 'Đang tải danh sách LOT',
    emptyRecent: 'Không có LOT gần đây',
    emptyCondition: 'Không có LOT phù hợp điều kiện',
    loadFailed: 'Không tải được danh sách LOT',
    loadFailedDescription: 'Hãy thử lại sau ít phút.',
  },
  matchedBy: {
    MATERIAL_LOT_NO: 'LOT vật tư',
    INBOUND_LOT_NO: 'LOT nhập hàng',
    SUPPLIER_LOT_NO: 'LOT nhà cung cấp',
    PRODUCT_LOT_NO: 'LOT sản phẩm',
    SHIPMENT_NO: 'Xuất hàng',
    SERIAL_NO: 'Serial',
  },
  scan: {
    added: (kind: string, label: string, count: number, selected: boolean): string =>
      selected
        ? `Đã thêm ${num(count)} LOT của ${kind} ${label} vào danh sách và chọn`
        : `Đã thêm ${num(count)} LOT của ${kind} ${label} vào danh sách`,
    existing: (kind: string, label: string): string =>
      `LOT của ${kind} ${label} đã có trong danh sách nên đã chọn`,
    notFoundTitle: 'Không tìm thấy số này',
    fullTitle: (cap: number): string => `Danh sách đã đầy (${num(cap)})`,
    fullBody: (label: string, skipped: number): string =>
      `Hãy nhấn [Đặt lại] để xóa rồi quét lại. Chưa thêm được ${num(skipped)} LOT của ${label}.`,
    truncated: (label: string, count: number): string =>
      `${label} có nhiều LOT nên chỉ thêm ${num(count)} LOT đầu`,
    dismiss: 'Đóng thông báo',
  },
  detail: {
    pane: 'LOT đã chọn',
    pickTitle: 'Hãy chọn LOT ở danh sách bên trái',
    loading: 'Đang tải phả hệ',
    loadFailed: 'Không tải được kết quả truy vết',
    loadFailedDescription: 'Hãy thử lại sau ít phút.',
    retry: 'Thử lại',
    notFoundTitle: 'LOT không tồn tại',
    notFound: 'LOT đã bị xóa hoặc thuộc nhà máy khác. Hãy chọn LOT khác trong danh sách.',
    forbiddenTitle: 'Bạn không có quyền xem màn hình này',
    partialTitle: 'Nhiều LOT nên chỉ hiển thị một phần',
    partialBody: (lotCap: number): string =>
      `Số LOT nối tiếp từ LOT này vượt quá ${num(lotCap)} hoặc quá nhiều công đoạn nên đã dừng. Số lượng trong bảng chỉ đếm đến chỗ đã xem. Hãy nhấn số LOT bán thành phẩm ở giữa để xem lại từ LOT đó.`,
    partialChip: 'Một phần',
  },
  summary: {
    label: 'LOT tra cứu',
    lotNo: 'Số LOT',
    lotKind: 'Loại LOT',
    status: 'Trạng thái',
    serial: 'Số serial',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    qty: 'Số lượng',
    shipmentNo: 'Số xuất hàng',
    customer: 'Khách hàng',
    shippedAt: 'Ngày xuất',
    shipmentQty: 'Số lượng xuất',
    customers: 'Khách hàng đã xuất',
    customersValue: (count: number): string => num(count),
    inboundLot: 'LOT nhập hàng',
    supplier: 'Nhà cung cấp',
    supplierLot: 'LOT nhà cung cấp',
    iqc: 'IQC',
    workOrders: 'W/O',
    endLots: 'LOT sản phẩm bị ảnh hưởng',
    shipments: 'LOT đã xuất',
    stockLots: 'LOT còn tồn kho',
    rawLots: 'LOT nguyên vật liệu',
    suppliers: 'Nhà cung cấp',
    suppliersValue: (count: number): string => num(count),
    moreShipments: (count: number): string => `và ${num(count)} lần khác`,
    count: (count: number): string => num(count),
  },
  tree: {
    title: 'Phả hệ LOT',
    caption: 'Phả hệ LOT',
    expandAll: 'Mở rộng tất cả',
    collapseAll: 'Thu gọn tất cả',
    expandAllBlocked: 'Quá 200 mục nên không dùng được [Mở rộng tất cả].',
    bigNote:
      'Vì nhiều mục nên chỉ mở một số cấp. Cùng loại quá 20 mục thì gộp thành nhóm, mở ra mỗi lần 50 mục.',
    columns: {
      stage: 'Cấp',
      number: 'Số',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      partner: 'Đối tác',
      qty: 'Số lượng',
      warehouse: 'Kho',
      method: 'Cách ghép',
      at: 'Thời điểm',
      status: 'Trạng thái',
      finalize: 'Quyết toán vật tư',
    },
    stages: {
      MATERIAL_LOT: 'LOT vật tư',
      SPLIT_LOT: 'LOT tách',
      SEPARATED_LOT: 'LOT chia',
      SPLIT_ORIGIN: 'LOT gốc đã tách',
      SEPARATED_ORIGIN: 'LOT gốc đã chia',
      WORK_ORDER: 'W/O',
      PRODUCTION_LOT: 'LOT sản xuất',
      SEMI_LOT: 'LOT bán thành phẩm',
      SHIPMENT: 'Xuất hàng',
      STOCK: 'Tồn kho',
      SERIAL: 'Serial',
      COMPONENT_SERIAL: 'Serial linh kiện',
      INBOUND_LOT: 'LOT nhập hàng',
    },
    stageOperation: (stage: string, operationSeq: number): string =>
      `${stage} · CĐ ${String(operationSeq)}`, // ui-check-ignore: C-13 승인 시안 2판 표기(016 screens/W-02-13-W-02-14)
    workOrderOperation: (operationSeq: number): string => `· CĐ ${String(operationSeq)}`, // ui-check-ignore: C-13 승인 시안 2판 표기(016 screens/W-02-13-W-02-14)
    bundle: (kind: string, count: number): string => `${num(count)} ${kind}`,
    more: (next: number, remaining: number): string =>
      next < remaining
        ? `Xem thêm ${num(next)} (còn ${num(remaining)})`
        : `Xem ${num(remaining)} còn lại`,
    expand: (label: string): string => `Mở rộng ${label}`,
    collapse: (label: string): string => `Thu gọn ${label}`,
    duplicate: 'Giống phía trên',
    cycle: 'LOT lặp lại nên không mở rộng thêm',
    located: 'LOT cuối đã chọn',
    openLot: (lotNo: string): string => `Thêm ${lotNo} vào danh sách và mở`,
    openOther: (lotNo: string, where: string): string => `${lotNo}: ${where}`,
    consumed: (qty: string): string => `Đưa vào ${qty}`,
    produced: (qty: string): string => `Sản lượng ${qty}`,
    received: (date: string): string => `${date} nhập hàng`,
    depth: (depth: number): string => `Cấp ${depth}`,
    splitNote: (goodsIssueNo: string, lineNo: number | null): string =>
      lineNo === null
        ? `Tách khi xuất một phần ${goodsIssueNo}`
        : `Tách khi xuất một phần ${goodsIssueNo} dòng ${String(lineNo)}`,
    separatedNote: 'Chia LOT sản xuất',
    materialNote: (parts: string): string => parts,
    supplierLotNote: (no: string): string => `LOT nhà cung cấp ${no}`,
    iqc: (name: string): string => `IQC ${name}`,
    shipped: 'Đã xuất',
    finalizeChips: { notFinalized: 'Chưa quyết toán vật tư', finalized: 'Đã quyết toán vật tư' },
    /** Phả hệ dừng ở lệnh chưa chốt cuối — một cảnh báo phía trên phả hệ. */
    blockedTitle: 'Có lệnh sản xuất chưa quyết toán vật tư',
    blockedBody: (workOrders: string, forward: boolean): string =>
      forward
        ? `Sau khi quyết toán vật tư ${workOrders}, LOT đã sản xuất sẽ hiện ra.`
        : `Sau khi quyết toán vật tư ${workOrders}, LOT vật tư đã dùng sẽ hiện ra.`,
    workOrderList: (nos: readonly string[]): string =>
      nos.length <= 3
        ? nos.join(', ')
        : `${nos.slice(0, 3).join(', ')} và ${num(nos.length - 3)} lệnh khác`,
    matched: (qty: string): string => `Ghép ${qty}`,
    methods: {
      FINAL_CLOSE_INPUT_ORDER: 'Theo thứ tự quét nạp',
      FINAL_CLOSE_ISSUE_ORDER: 'Theo thứ tự xuất kho',
      FINAL_CLOSE_WIP_CHAIN: 'Bán thành phẩm công đoạn trước',
    },
    methodUnknown: 'Ghép khi quyết toán vật tư',
    estimated: (method: string): string => `${method} · ước tính`,
  },
  end: {
    caption: (title: string): string => title,
    locateHint: 'Chọn dòng để mở phả hệ đến LOT đó',
    openRow: (lotNo: string): string => `Tìm ${lotNo} trong phả hệ`,
    notFinalizedForward: 'Không gồm LOT sản xuất của lệnh chưa quyết toán vật tư.',
    notFinalizedBackward: 'Không gồm vật tư của lệnh chưa quyết toán vật tư.',
    notFinalizedInputs:
      'Lệnh sản xuất chưa quyết toán vật tư nên chưa xem được vật tư đã nạp. Sau khi quyết toán vật tư sẽ hiển thị theo phả hệ LOT.',
    notFinalizedSerials:
      'Số serial của lệnh chưa quyết toán vật tư sẽ hiển thị sau khi quyết toán vật tư.',
    forward: {
      lotNo: 'LOT sản phẩm',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      operation: 'CĐ',
      fate: 'Hiện trạng',
      customer: 'Khách hàng',
      shipmentNo: 'Số xuất hàng',
      place: 'Kho và vị trí',
      wipRemaining: 'Còn lại',
      shippedAt: 'Ngày xuất',
      qty: 'Số lượng',
      status: 'Trạng thái',
    },
    backward: {
      lotNo: 'LOT vật tư',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      supplier: 'Nhà cung cấp',
      supplierLot: 'LOT nhà cung cấp',
      inboundLot: 'LOT nhập hàng',
      receivedAt: 'Ngày nhập hàng',
      iqc: 'IQC',
      workOrder: 'W/O đưa vào',
      qty: 'Lượng đưa vào',
    },
    fates: {
      SHIPPED: 'Xuất hàng',
      IN_STOCK: 'Tồn kho',
      PARTIAL: 'Xuất hàng, tồn kho',
      CONSUMED_OUT: 'Đã dùng hết',
      VOIDED: 'Hủy bỏ',
      WIP_PENDING: 'Chờ CĐ sau',
      FINAL_CLOSE_ESTIMATE: 'Ước tính (quyết toán vật tư)',
    },
    count: (count: number): string => num(count),
  },
  exporting: {
    title: 'Xuất Excel',
    body: (count: number): string =>
      `Tạo một tệp từ kết quả truy vết của ${num(count)} LOT đang hiển thị trong danh sách.`,
    partial: (loaded: number, total: number): string =>
      `Chỉ gồm ${num(loaded)} LOT đã tải trong ${num(total)} kết quả theo điều kiện.`,
    confirm: 'Xuất',
    cancel: 'Hủy',
    busy: 'Đang tạo tệp',
    tooMany: (cap: number): string =>
      `Quá ${num(cap)} LOT nên không xuất được. Hãy thu hẹp điều kiện.`,
    tooLargeTitle: 'Quá nhiều LOT, hãy thu hẹp điều kiện',
    tooLarge: 'Phả hệ vượt quá 100.000 dòng nên không tạo tệp.',
    tooLargeScanTitle: 'Quá nhiều LOT, hãy giảm số LOT',
    failedTitle: 'Không tạo được tệp',
    empty: 'Không có LOT để xuất',
  },
};
