import type { ko } from '../ko';
import type { Translated } from './translated';

export const supplierReturn: Translated<typeof ko.supplierReturn> = {
  title: 'Trả hàng nhà cung cấp',
  breadcrumbRoot: 'Mua / vật tư',
  panes: {
    filter: 'Điều kiện tra cứu',
    list: 'Danh sách phiếu nhập kho',
    lines: 'Các dòng của phiếu nhập kho đã chọn',
    form: 'Thông tin trả hàng',
    result: 'Kết quả xử lý trả hàng',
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
    submit: 'Xử lý trả hàng',
    discardDrafts: 'Xóa nội dung đã nhập',
    keepEditing: 'Hủy',
    confirmSubmit: 'Xử lý trả hàng',
    confirmDiscard: 'Thực hiện xóa nội dung đã nhập',
  },
  actionReasons: {
    codeListPending:
      'Chưa có giá trị mã đã đăng ký nên chưa xử lý trả hàng được. Hãy hỏi người phụ trách.',
    needsSupplier: 'Hãy chọn nhà cung cấp cần trả hàng về.',
    needsCodes: 'Hãy chọn đủ các mã trong thông tin trả hàng.',
    needsIssuedDate: 'Hãy chọn ngày xuất kho.',
    needsIssuedTime: 'Hãy ghi giờ xuất kho.',
    nothingToDiscard: 'Không có nội dung nhập nào để xóa.',
  },
  returnSource: {
    loading: 'Đang kiểm tra xử lý trả nhà cung cấp.',
    mixed: 'LOT có xử lý trả nhà cung cấp chỉ trả cùng với LOT của cùng một xử lý.',
    settled: 'Số lượng của xử lý trả nhà cung cấp này đã xuất hết.',
    overRemaining: (remainingQty: number): string =>
      `Không thể trả nhiều hơn số còn lại ${String(remainingQty)} của xử lý trả nhà cung cấp.`,
    remaining: (remainingQty: number): string =>
      `Số còn lại của xử lý trả nhà cung cấp ${String(remainingQty)}`,
    plan: (planName: string): string => `Hình thức trả hàng đã quyết định: ${planName}`,
    interplant:
      'Vật tư này nhận từ nhà máy khác. Hãy trả lại nhà máy gửi ở màn hình hiện trạng tồn kho.',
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
      'Những dòng chưa xác nhận được số lượng hiện có thì màn hình không chặn bằng hạn mức. Sau khi gửi, máy chủ sẽ quyết định cuối cùng.',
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
    submitTitle: 'Xử lý trả hàng chứ?',
    targetHead: (count: number): string => `Đối tượng trả hàng ${String(count)} mục`,
    item: 'Mặt hàng',
    returnQty: 'Số lượng trả',
    erpPlanned: 'Sẽ gửi',
    erpOff: 'Không gửi',
    details: 'Chi tiết xử lý',
    businessDateDerived: (businessDate: string): string =>
      `${businessDate} (giá trị lấy từ ngày xuất kho)`,
    submitEffects: 'Phiếu trả hàng sẽ được đăng ký và tồn kho bị trừ ngay.',
    submitNoUndoHere: 'Sau khi xử lý, không thể hủy trên màn hình này.',
    submitLotHoldKept: 'Trạng thái tạm giữ của LOT vật tư vẫn được giữ nguyên.',
    submitOnHandUnknown:
      'Có dòng chưa xác nhận được số lượng hiện có. Nếu vượt tồn kho thì việc trả hàng sẽ bị từ chối.',
    discardTitle: 'Xóa nội dung đã nhập chứ?',
  },
  result: {
    label: 'Kết quả xử lý trả hàng',
    goodsIssueNo: 'Số phiếu trả hàng',
    status: 'Trạng thái',
    lines: 'Các dòng đã trả hàng',
    linePair: (item: string, lot: string, qty: string): string => `${item} · ${lot} · ${qty}`,
    created: 'Đã đăng ký phiếu trả hàng.',
    erpQueued: 'Đã thêm vào danh sách chờ gửi ERP.',
    erpNotQueued: 'Chưa thêm vào danh sách chờ gửi ERP.',
    erpUnknown: 'Không xác nhận được trạng thái chờ gửi ERP.',
    notConfirmed: 'Hãy kiểm tra kết quả trừ tồn kho trong Quản lý tồn kho vật tư.',
  },
  notes: {
    lotHold:
      'LOT vật tư có dấu «Tạm giữ» đang bị tạm giữ vì chất lượng. Màn hình này không gỡ được.',
    submitRecheck:
      'Không xác nhận được đã gửi đến máy chủ hay chưa. Hãy tra cứu lại danh sách để xem phiếu trả hàng đã được tạo chưa rồi mới thử lại.',
    businessDateDerived: 'Ngày làm việc được gửi kèm theo giá trị lấy từ ngày xuất kho.',
    replacementExpectedNote:
      'Khi chốt lần nhập hàng tiếp theo cùng nhà cung cấp và mặt hàng, hàng đó được liên kết làm hàng đổi của lần trả này.',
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
