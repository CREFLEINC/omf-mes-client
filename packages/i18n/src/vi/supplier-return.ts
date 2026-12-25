import type { ko } from '../ko';
import type { Translated } from './translated';

export const supplierReturn: Translated<typeof ko.supplierReturn> = {
  title: 'Trả hàng nhà cung cấp',
  breadcrumbRoot: 'Mua / vật tư',
  tabs: {
    viewLabel: 'Xem',
    label: 'Xem phiếu nhập kho hoặc lịch sử trả hàng',
    register: 'Phiếu nhập kho',
    history: 'Lịch sử trả hàng',
  },
  panes: {
    filter: 'Điều kiện tra cứu',
    list: 'Danh sách phiếu nhập kho',
    lines: 'Các dòng của phiếu nhập kho đã chọn',
    form: 'Thông tin trả hàng',
    result: 'Kết quả đăng ký trả hàng',
  },
  fields: {
    warehouse: 'Kho',
    periodFrom: 'Từ ngày nhập kho',
    periodTo: 'Đến ngày nhập kho',
    receiptType: 'Loại nhập kho',
    status: 'Trạng thái',
    q: 'Tìm số nhập kho',
    supplier: 'Nhà cung cấp',
    issueType: 'Loại xuất kho',
    sourceDocumentType: 'Loại chứng từ gốc',
    destinationType: 'Loại nơi đến',
    reason: 'Lý do trả hàng',
    issuedDate: 'Ngày xuất kho',
    issuedTime: 'Giờ xuất kho',
    issuedAt: 'Thời điểm xuất kho',
    businessDate: 'Ngày làm việc',
    replacementExpected: 'Dự kiến nhập bù',
    sendToErp: 'Gửi ERP',
    remarks: 'Ghi chú',
  },
  actions: {
    prevPage: 'Trước',
    nextPage: 'Sau',
    goFirstPage: 'Về trang đầu',
    refresh: 'Làm mới',
    select: 'Chọn',
    selectRow: (goodsReceiptNo: string): string => `Chọn ${goodsReceiptNo}`,
    deselectRow: (goodsReceiptNo: string): string => `Bỏ chọn ${goodsReceiptNo}`,
    submit: 'Đăng ký trả hàng',
    discardDrafts: 'Xóa nội dung đã nhập',
    keepEditing: 'Hủy',
    confirmSubmit: 'Đăng ký trả hàng',
    confirmDiscard: 'Thực hiện xóa nội dung đã nhập',
  },
  actionReasons: {
    codeListPending: 'Chưa có giá trị mã nên chưa đăng ký trả hàng được. Hãy hỏi người phụ trách.',
    needsSupplier: 'Hãy chọn nhà cung cấp cần trả hàng về.',
    needsCodes: 'Hãy chọn đủ các mã trong thông tin trả hàng.',
    needsIssuedDate: 'Hãy chọn ngày xuất kho.',
    needsIssuedTime: 'Hãy ghi giờ xuất kho.',
    nothingToDiscard: 'Không có nội dung nhập nào để xóa.',
  },
  returnSource: {
    loading: 'Đang kiểm tra xử lý trả nhà cung cấp.',
    mixed: 'LOT có xử lý trả nhà cung cấp chỉ trả cùng với LOT của cùng một xử lý.',
    settled: 'Số lượng của xử lý trả nhà cung cấp này đã đăng ký trả hết.',
    overRemaining: (remainingQty: number): string =>
      `Không thể trả nhiều hơn số còn lại ${String(remainingQty)} của xử lý trả nhà cung cấp.`,
    remaining: (remainingQty: number): string =>
      `Số còn lại của xử lý trả nhà cung cấp ${String(remainingQty)}`,
    plan: (planName: string): string => `Hình thức trả hàng đã quyết định: ${planName}`,
    interplant:
      'Vật tư này nhận từ nhà máy khác. Hãy trả lại nhà máy gửi ở màn hình hiện trạng tồn kho.',
  },
  pending: {
    loading: 'Đang kiểm tra phiếu trả hàng chưa xác nhận.',
    failed: 'Không kiểm tra được phiếu trả hàng chưa xác nhận. Hãy kiểm tra lại rồi mới đăng ký.',
    qty: (qty: number, uom: string): string => `Trả hàng chưa xác nhận ${String(qty)} ${uom}`,
    lineFull: (goodsIssueNos: string): string => `Đã đăng ký trả hết (${goodsIssueNos})`,
    overAvailable: (availableQty: number, onHandQty: number, pendingQty: number): string =>
      `Số lượng có thể trả là ${String(availableQty)}. (Hiện có ${String(onHandQty)}, trả hàng chưa xác nhận ${String(pendingQty)})`,
  },
  errors: {
    qtyNotNumber: 'Hãy ghi số lượng trả hàng bằng chữ số.',
    qtyNotPositive: 'Số lượng trả hàng phải lớn hơn 0.',
    qtyOverOnHand: (onHandQty: number): string =>
      `Không trả về được nhiều hơn số lượng hiện có ${String(onHandQty)}.`,
    codeTooLong: (max: number): string => `Không được vượt quá ${String(max)} ký tự.`,
  },
  filters: {
    all: 'Tất cả',
    periodNote:
      'Không đặt khoảng thời gian thì hiện phạm vi mặc định do máy chủ quy định. Muốn thu hẹp thì hãy chọn ngày nhập kho.',
    lookupFailed: 'Không tải được danh sách tên. Hãy thử lại.',
    lookupTruncated:
      'Danh sách tên chỉ về một phần. Giá trị cần tìm có thể không có trong danh sách — không phải là đã mất.',
    chipWarehouse: (name: string): string => `Kho: ${name}`,
    chipPeriodBoth: (from: string, to: string): string => `Ngày nhập kho: ${from} ~ ${to}`,
    chipPeriodFrom: (from: string): string => `Ngày nhập kho: từ ${from}`,
    chipPeriodTo: (to: string): string => `Ngày nhập kho: đến ${to}`,
    chipReceiptType: (code: string): string => `Loại nhập kho: ${code}`,
    chipStatus: (code: string): string => `Trạng thái: ${code}`,
    chipQ: (q: string): string => `Từ khóa: ${q}`,
    chipRemoveWarehouse: 'Gỡ điều kiện kho',
    chipRemoveReceiptType: 'Gỡ điều kiện loại nhập kho',
    chipRemoveStatus: 'Gỡ điều kiện trạng thái',
    chipRemoveQ: 'Gỡ điều kiện từ khóa',
  },
  loading: {
    goodsReceipts: 'Đang tải danh sách phiếu nhập kho',
    detail: 'Đang tải phiếu nhập kho đã chọn',
  },
  empty: {
    noResultTitle: 'Không có phiếu nhập kho nào khớp điều kiện',
    noResultDescription: 'Hãy nới rộng khoảng thời gian hoặc gỡ bớt điều kiện rồi tra cứu lại.',
    beyondLastTitle: 'Trang này không có kết quả',
    beyondLastDescription: 'Quay về trang trước thì xem được kết quả.',
    noSelectionTitle: 'Chưa chọn phiếu nhập kho nào',
    noSelectionDescription: 'Hãy chọn ở danh sách trên phiếu nhập kho có chứa vật tư cần trả về.',
    noLinesTitle: 'Phiếu nhập kho này không có dòng nào',
    noLinesDescription: 'Hãy chọn phiếu nhập kho khác hoặc hỏi người phụ trách.',
    notFoundTitle: 'Không tìm thấy phiếu nhập kho đã chọn',
    notFoundDescription: 'Phiếu đã bị xóa hoặc số trên địa chỉ bị sai. Hãy chọn lại từ danh sách.',
  },
  reasons: {
    referencesFailed: 'Không tải được tên kho. Lý do sẽ hiện ở chỗ của tên.',
    lineReferencesFailed:
      'Không tải được tên mặt hàng, đơn vị, LOT vật tư và vị trí. Lý do sẽ hiện ở chỗ của tên.',
    lineReferencesTruncated:
      'Chỉ tải được một phần tên mặt hàng, đơn vị, LOT vật tư và vị trí, nên có thể có giá trị hiển thị là Không xác định.',
    lineMissingValues:
      'Dòng này thiếu các giá trị cần cho việc trả hàng (mặt hàng, LOT vật tư, đơn vị, vị trí).',
    lineQtyNotPositive: 'Số lượng nhập kho từ 0 trở xuống nên không có gì để trả về.',
    selectNone: 'Hãy chọn ít nhất một dòng để trả hàng.',
    selectQtyMissing: 'Hãy điền số lượng trả hàng cho các dòng đã chọn.',
    selectQtyInvalid: 'Có dòng bị lỗi ở số lượng trả hàng. Hãy sửa dòng đó trước.',
    balancesFailed:
      'Không tải được số lượng hiện có. Lý do sẽ hiện ở chỗ số lượng hiện có của dòng đó.',
    balancesTruncated:
      'Chỉ tải được một phần số lượng hiện có. Số lượng có thể ít hơn thực tế nên không dùng làm giới hạn số lượng trả.',
    onHandUnknownNote:
      'Có dòng chưa xác nhận được số lượng tồn kho. Nếu vượt tồn kho thì không xác nhận xuất kho được.',
    partnersFailed: 'Không tải được danh sách nhà cung cấp. Hãy thử lại.',
    partnersTruncated:
      'Danh sách nhà cung cấp chỉ về một phần. Nếu không thấy nhà cung cấp cần tìm, hãy báo người phụ trách — không phải là đã mất.',
  },
  table: {
    goodsReceiptNo: 'Số nhập kho',
    warehouse: 'Kho',
    receiptType: 'Loại nhập kho',
    receiptDatetime: 'Thời điểm nhập kho',
    status: 'Trạng thái',
    select: 'Chọn',
  },
  lineTable: {
    select: 'Chọn',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    lot: 'LOT vật tư',
    location: 'Vị trí',
    receiptQty: 'Số lượng nhập kho',
    onHandQty: 'Số lượng hiện có',
    returnQty: 'Số lượng trả hàng',
    receiptQtyPair: (receiptQty: number, uom: string): string => `${String(receiptQty)} ${uom}`,
    onHandQtyPair: (onHandQty: number, uom: string): string => `${String(onHandQty)} ${uom}`,
    returnQtyPair: (issueQty: number, uom: string): string => `${String(issueQty)} ${uom}`,
    selectLabel: (ordinal: number): string => `Chọn dòng thứ ${String(ordinal)}`,
    returnQtyLabel: (ordinal: number): string =>
      `Số lượng trả hàng của dòng thứ ${String(ordinal)}`,
  },
  selection: {
    none: 'Chưa chọn dòng nào.',
    summary: (count: number, totalQty: number, uom: string): string =>
      `Đã chọn ${String(count)} dòng · tổng số lượng trả hàng ${String(totalQty)} ${uom}`,
    summaryMixedUom: (count: number): string =>
      `Đã chọn ${String(count)} dòng · đơn vị lẫn lộn nên không tính tổng`,
  },
  summary: {
    label: 'Phiếu nhập kho đã chọn',
    goodsReceiptNo: 'Số nhập kho',
    warehouse: 'Kho',
    receiptDatetime: 'Thời điểm nhập kho',
    receiptType: 'Loại nhập kho',
    status: 'Trạng thái',
  },
  dialog: {
    submitTitle: 'Đăng ký trả hàng chứ?',
    targetHead: (count: number): string => `Đối tượng trả hàng ${String(count)} mục`,
    item: 'Mặt hàng',
    returnQty: 'Số lượng trả',
    erpPlanned: 'Sẽ gửi',
    erpOff: 'Không gửi',
    details: 'Chi tiết đăng ký',
    businessDateDerived: (businessDate: string): string =>
      `${businessDate} (giá trị lấy từ ngày xuất kho)`,
    submitEffects: 'Chỉ đăng ký thì tồn kho chưa bị trừ. Tồn kho bị trừ khi kho xác nhận xuất kho.',
    submitCancelable: 'Trước khi xác nhận xuất kho, có thể hủy trong lịch sử trả hàng.',
    submitLotHoldKept: 'Trạng thái tạm giữ của LOT vật tư vẫn được giữ nguyên.',
    submitOnHandUnknown:
      'Có dòng chưa xác nhận được số lượng hiện có. Nếu vượt tồn kho thì không xác nhận xuất kho được.',
    discardTitle: 'Xóa nội dung đã nhập chứ?',
  },
  result: {
    label: 'Kết quả đăng ký trả hàng',
    goodsIssueNo: 'Số phiếu trả hàng',
    status: 'Trạng thái',
    lines: 'Các dòng đã trả hàng',
    linePair: (item: string, lot: string, qty: string): string => `${item} · ${lot} · ${qty}`,
    created: 'Đã đăng ký phiếu trả hàng.',
    done: (goodsIssueNo: string): string => `Đã đăng ký phiếu trả hàng ${goodsIssueNo}.`,
    nextStep:
      'Tồn kho vẫn giữ nguyên. Khi quét LOT và xác nhận ở mục Xuất trả hàng, xuất hủy trên PDA kho thì tồn kho mới bị trừ.',
    openHistory: 'Xem trong lịch sử trả hàng',
  },
  notes: {
    lotHold:
      'LOT vật tư có dấu «Tạm giữ» đang bị tạm giữ vì chất lượng. Màn hình này không gỡ được.',
    submitRecheck:
      'Không xác nhận được đã đăng ký hay chưa. Hãy giữ nguyên nội dung và bấm lại, hoặc kiểm tra trong lịch sử trả hàng.',
    businessDateDerived: 'Ngày làm việc được gửi kèm theo giá trị lấy từ ngày xuất kho.',
    replacementExpectedNote:
      'Khi chốt lần nhập hàng tiếp theo cùng nhà cung cấp và mặt hàng, hàng đó được liên kết làm hàng đổi của lần trả này.',
  },
  history: {
    panes: { list: 'Danh sách trả hàng', detail: 'Phiếu trả hàng đã chọn' },
    fields: {
      supplier: 'Nhà cung cấp',
      periodFrom: 'Từ ngày xuất kho',
      periodTo: 'Đến ngày xuất kho',
      status: 'Trạng thái',
      warehouse: 'Kho',
      q: 'Tìm số phiếu trả hàng',
    },
    filters: {
      periodNote: 'Để trống ngày xuất kho thì xem toàn bộ, không thu hẹp khoảng thời gian.',
      chipSupplier: (name: string): string => `Nhà cung cấp: ${name}`,
      chipRemoveSupplier: 'Gỡ điều kiện nhà cung cấp',
      chipWarehouse: (name: string): string => `Kho: ${name}`,
      chipRemoveWarehouse: 'Gỡ điều kiện kho',
    },
    table: {
      goodsIssueNo: 'Số phiếu trả hàng',
      status: 'Trạng thái',
      supplier: 'Nhà cung cấp',
      itemCode: 'Mã mặt hàng',
      issuedAt: 'Thời điểm xuất kho',
      moreItems: (itemCode: string, rest: number): string =>
        `${itemCode} và ${String(rest)} mặt hàng khác`,
    },
    facts: {
      label: 'Thông tin trả hàng',
      goodsIssueNo: 'Số phiếu',
      status: 'Trạng thái',
      supplier: 'Nhà cung cấp',
      warehouse: 'Kho',
      reason: 'Lý do trả',
      issuedAt: 'Giờ xuất kho',
      postedAt: 'Giờ xác nhận',
      postedBy: 'Người xác nhận',
      remarks: 'Ghi chú',
    },
    lines: { qty: 'Số lượng trả', label: 'Mặt hàng trả' },
    actions: {
      selectRow: (goodsIssueNo: string): string => `Chọn ${goodsIssueNo}`,
      deselectRow: (goodsIssueNo: string): string => `Bỏ chọn ${goodsIssueNo}`,
      cancel: 'Hủy trả hàng',
      confirm: 'Xác nhận xuất kho',
      close: 'Đóng',
    },
    loading: {
      list: 'Đang tải danh sách trả hàng',
      detail: 'Đang tải phiếu trả hàng đã chọn',
    },
    empty: {
      noResultTitle: 'Không có phiếu trả hàng nào khớp điều kiện',
      noResultDescription: 'Hãy nới rộng khoảng thời gian hoặc đổi điều kiện rồi tra cứu lại.',
      noSelectionTitle: 'Hãy chọn phiếu trả hàng',
      noSelectionDescription:
        'Chọn phiếu trả hàng đã đăng ký trong danh sách để xem nội dung và trạng thái xác nhận.',
      noLinesTitle: 'Phiếu trả hàng này không có mặt hàng nào',
      notFoundTitle: 'Không tìm thấy phiếu trả hàng đã chọn',
      notFoundDescription: 'Số phiếu không đúng. Hãy chọn lại từ danh sách.',
    },
    notes: {
      registered:
        'Quét LOT trên PDA kho thì xuất kho được xác nhận. Chỉ xác nhận trên màn hình này khi không dùng được PDA.',
      posted: (screenName: string): string =>
        `Phiếu trả hàng đã xác nhận thì yêu cầu hủy ở màn hình ${screenName}.`,
    },
    confirmDialog: {
      title: 'Xác nhận xuất kho phiếu trả hàng này chứ?',
      totalLots: 'LOT xuất kho',
      lotCount: (count: number): string => `${String(count)} LOT`,
      effects:
        'Khi xác nhận, tồn kho sẽ bị trừ. Hãy kiểm tra hàng thực tế đã ra khỏi kho chưa trước.',
      noUndo: 'Sau khi xác nhận, phải được phê duyệt mới hủy được.',
      unknown: 'Không biết đã xác nhận hay chưa. Hãy kiểm tra kết nối rồi bấm lại.',
      done: (goodsIssueNo: string): string => `Đã xác nhận xuất kho ${goodsIssueNo}.`,
    },
    cancelDialog: {
      title: 'Hủy phiếu trả hàng này chứ?',
      effects: 'Tồn kho giữ nguyên. Sau khi hủy, có thể đăng ký lại cùng LOT.',
      reason: 'Lý do hủy',
      reasonPlaceholder: 'Hãy nhập lý do hủy',
      reasonRequired: 'Hãy nhập lý do hủy.',
      unknown: 'Không biết đã hủy hay chưa. Hãy kiểm tra kết nối rồi bấm lại.',
      done: (goodsIssueNo: string): string => `Đã hủy phiếu trả hàng ${goodsIssueNo}.`,
    },
    alreadyHandled:
      'Phiếu trả hàng này đã được xác nhận hoặc đã hủy. Hãy đóng cửa sổ và kiểm tra trạng thái.',
  },
  codeNames: {
    sourceDocumentType: {
      GOODS_RECEIPT: 'Phiếu nhập kho',
      DISPOSITION_DECISION: 'Xử lý trả nhà cung cấp',
    },
    destinationType: { PARTNER: 'Đối tác' },
  },
  values: {
    unknown: 'Không xác định',
    referenceLoading: 'Đang tải tên',
    referenceFailed: 'Tải tên thất bại',
    onHandLoading: 'Đang tải',
    onHandUnknown: 'Chưa xác nhận được',
    inactiveSuffix: ' (không dùng)',
    lotHeld: 'Tạm giữ',
    yes: 'Có',
    no: 'Không',
    empty: 'Không có',
  },
  pageNav: {
    label: 'Chuyển trang',
    range: (from: number, to: number, total: number): string =>
      `${String(from)}–${String(to)} / Tổng ${String(total)} phiếu`,
    totalOnly: (total: number): string => `Tổng ${String(total)} phiếu`,
  },
};
