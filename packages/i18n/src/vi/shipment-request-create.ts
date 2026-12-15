import type { ko } from '../ko';
import type { Translated } from './translated';

export const shipmentRequestCreate: Translated<typeof ko.shipmentRequestCreate> = {
  title: 'Tạo lệnh xuất hàng',
  panes: {
    source: 'Danh sách ERP S/O',
    header: 'Thông tin lệnh xuất hàng',
    lines: 'Dòng của lệnh xuất hàng',
  },
  filters: {
    customer: 'Khách hàng',
    periodFrom: 'Từ ngày đặt hàng',
    periodTo: 'Đến ngày đặt hàng',
    unassignedOnly: 'Chỉ chưa lập lệnh',
    includeCancelled: 'Gồm đơn đã hủy',
    search: 'Tra cứu',
    reset: 'Đặt lại',
    all: 'Tất cả',
    lookupFailed: 'Không tải được các lựa chọn.',
    lookupTruncated:
      'Chỉ hiện một phần đầu của các lựa chọn. Nếu không có giá trị cần tìm, hãy báo người phụ trách.',
    chipCustomer: (value: string): string => `Khách hàng: ${value}`,
    chipPeriod: (from: string, to: string): string => `Ngày đặt hàng: ${from} ~ ${to}`,
    chipUnassignedOnly: 'Chỉ chưa lập lệnh',
    chipRemoveCustomer: 'Bỏ điều kiện khách hàng',
    chipRemovePeriod: 'Bỏ điều kiện ngày đặt hàng',
    chipRemoveUnassignedOnly: 'Bỏ điều kiện chỉ chưa lập lệnh',
  },
  table: {
    salesOrderNo: 'ERP S/O',
    customer: 'Khách hàng',
    orderDate: 'Ngày đặt hàng',
    status: 'Trạng thái',
    selectRow: (label: string): string => `Chọn ${label}`,
  },
  shipStatus: {
    NOT_STARTED: 'Chưa xuất',
    PARTIAL: 'Xuất một phần',
    COMPLETED: 'Đã xuất xong',
    CANCELLED: 'Đã hủy',
  },
  detailHead: {
    label: 'Thông tin lập lệnh theo ERP S/O',
    salesOrderNo: 'Số S/O',
    shipStatus: 'Tiến độ xuất hàng',
    orderDate: 'Ngày đặt hàng',
    erpOrderType: 'Loại đơn ERP',
  },
  pageNav: {
    label: 'Chuyển trang',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / Tổng ${String(total)} mục`,
    totalOnly: (total: number): string => `Tổng ${String(total)} mục`,
  },
  actions: {
    prevPage: 'Trước',
    nextPage: 'Sau',
    goFirstPage: 'Về trang đầu',
    startStandalone: 'Tạo không cần ERP S/O',
    addLine: 'Thêm dòng',
    splitLine: 'Tách',
    splitLineLabel: (rowIndex: number): string => `Tách dòng ${String(rowIndex)}`,
    removeSplitLine: (rowIndex: number): string => `Xóa dòng đã tách ${String(rowIndex)}`,
    submit: 'Lập lệnh xuất hàng',
    cancel: 'Hủy',
  },
  dialog: {
    standaloneTitle: 'Tạo trực tiếp lệnh xuất hàng',
    submit: 'Tạo lệnh xuất hàng',
    requestedShipDate: 'Ngày yêu cầu xuất hàng',
    lines: 'Mặt hàng xuất',
    addLine: 'Thêm mặt hàng',
    inspection: 'Yêu cầu kiểm tra',
    rowActions: 'Quản lý',
    removeLine: 'Xóa dòng mặt hàng',
    resultTitle: 'Đã tạo lệnh xuất hàng',
  },
  fields: {
    businessUnit: 'Đơn vị kinh doanh',
    customer: 'Khách hàng',
    shipToPartner: 'Nơi giao hàng',
    requestedShipDate: 'Ngày yêu cầu xuất hàng',
    businessUnitPlaceholder: 'Chọn đơn vị kinh doanh',
    customerPlaceholder: 'Chọn khách hàng',
    shipToPartnerPlaceholder: 'Chọn nơi giao hàng',
  },
  lineTable: {
    title: 'Mặt hàng xuất',
    lineCount: (count: number): string => `${String(count)} dòng`,
    lineNo: 'STT',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    warehouseAll: 'Kho xuất cho tất cả',
    warehouseAllPlaceholder: 'Chọn để đổi tất cả',
    inspectionAll: 'Kiểm tra xuất hàng cho tất cả các dòng',
    requestedQtyShort: 'Yêu cầu',
    allocatedQtyShort: 'Phân bổ',
    availableQtyShort: 'Khả dụng',
    item: 'Mặt hàng',
    itemLabel: (rowIndex: number): string => `Mặt hàng dòng ${String(rowIndex)}`,
    itemUnpicked: 'Chọn mặt hàng',
    uom: 'Đơn vị',
    uomLabel: (rowIndex: number): string => `Đơn vị dòng ${String(rowIndex)}`,
    uomPlaceholder: 'Chọn',
    requestedQty: 'Số lượng yêu cầu',
    requestedQtyLabel: (rowIndex: number): string => `Số lượng yêu cầu dòng ${String(rowIndex)}`,
    availableQty: 'Số lượng khả dụng',
    allocatedQty: 'Số lượng phân bổ',
    allocatedQtyLabel: (rowIndex: number): string => `Số lượng phân bổ dòng ${String(rowIndex)}`,
    inspection: 'Kiểm tra',
    inspectionLabel: (rowIndex: number): string =>
      `Thuộc diện kiểm tra xuất hàng dòng ${String(rowIndex)}`,
    inspectionPlanMissing: 'Chưa có tiêu chuẩn',
    rowActions: 'Thao tác dòng',
    warehouse: 'Kho xuất',
    warehouseLabel: (rowIndex: number): string => `Kho xuất dòng ${String(rowIndex)}`,
    warehouseNeedsBusinessUnit: 'Hãy chọn đơn vị kinh doanh trước',
    warehousePlaceholder: 'Chọn kho xuất',
    warehouseReselect: 'Hãy chọn lại',
    warehouseOption: (warehouseCode: string, warehouseName: string): string =>
      `${warehouseCode} · ${warehouseName}`,
    warehouseGroup: (businessUnitName: string): string =>
      `${businessUnitName}: kho đang dùng (trừ kho hàng lỗi)`,
    splitRowLabel: (source: string): string => `Dòng đã tách (${source})`,
    salesOrderLineRef: (salesOrderNo: string, lineNo: number): string =>
      `${salesOrderNo} dòng ${String(lineNo)}`,
    splitTotal: (source: string, remaining: number, total: number, parts: string): string =>
      `${source} còn lại ${String(remaining)}, tổng các dòng đã tách ${String(total)} (${parts})`,
    splitPart: (warehouseName: string, qty: number): string => `${warehouseName} ${String(qty)}`,
  },
  values: {
    empty: '—',
    unknown: 'Không xác định',
    referenceLoading: 'Đang tải tên',
    referenceFailed: 'Không tải được tên',
    availableQtyLoading: 'Đang tra cứu',
    availableQtyFailed: 'Tra cứu thất bại',
    erpNotMatched: '—',
  },
  errors: {
    businessUnitRequired: 'Hãy chọn đơn vị kinh doanh.',
    warehouseRequired: 'Hãy chọn kho xuất.',
    splitOverRemaining: (total: number, remaining: number, parts: string): string =>
      `Tổng số lượng của các dòng đã tách (${String(total)}) vượt quá số lượng còn lại của dòng S/O (${String(remaining)}) — ${parts}. Hãy giảm số lượng ở một trong các dòng.`,
    customerRequired: 'Hãy chọn khách hàng.',
    shipToPartnerRequired: 'Hãy chọn nơi giao hàng.',
    requestedShipDateRequired: 'Hãy nhập ngày yêu cầu xuất hàng.',
    requestedQtyNotPositive: 'Số lượng yêu cầu phải lớn hơn 0.',
    qtyNotNumber: 'Hãy nhập bằng số.',
    allocatedQtyNegative: 'Số lượng phân bổ phải từ 0 trở lên.',
    allocatedQtyOverRequested: (requestedQty: number): string =>
      `Số lượng phân bổ không được vượt quá số lượng yêu cầu (${String(requestedQty)}).`,
  },
  actionReasons: {
    saving: 'Đang gửi.',
    alreadySubmitted: 'Đã lập lệnh rồi.',
    noTarget: 'Hãy chọn ERP S/O trước hoặc bấm [Tạo không cần ERP S/O].',
    noAllocatedLine: 'Không có dòng nào có số lượng phân bổ từ 1 trở lên.',
    lineInvalid: 'Hãy kiểm tra phần nhập của các dòng.',
    lineIncomplete: 'Hãy điền mặt hàng, đơn vị và số lượng yêu cầu của dòng.',
    headerIncomplete: 'Hãy nhập các mục bắt buộc.',
    requestedShipDateMissing: 'Hãy chọn ngày yêu cầu xuất hàng',
    businessUnitMissing: 'Hãy chọn đơn vị kinh doanh',
    splitOverRemaining: (refs: string): string =>
      `Có dòng vượt quá số lượng còn lại của S/O: ${refs}`,
    warehouseMissing: (count: number): string => `Hãy chọn kho xuất: ${String(count)} dòng`,
  },
  notes: {
    requestedQtyFixed:
      'Số lượng yêu cầu được tự động điền bằng số lượng còn lại của ERP S/O và không sửa được.',
    warehouseRule: 'Chỉ chọn được kho đang dùng của đơn vị kinh doanh đã chọn (trừ kho hàng lỗi).',
    addLineWarehouse:
      'Kho xuất của dòng mới được điền theo kho của dòng đầu. Muốn xuất cùng một mặt hàng từ hai kho thì thêm dòng riêng.',
    erpUnmatched: 'Lệnh tạo không cần ERP S/O thì không có số ERP S/O.',
    networkUnconfirmed:
      'Chưa nhận được phản hồi. Hãy kiểm tra lại xem máy chủ đã ghi nhận thật chưa rồi thử lại.',
  },
  warehouseCleared: {
    title: (count: number): string =>
      `Đã đổi đơn vị kinh doanh nên đã xóa kho xuất của ${String(count)} dòng`,
    description: (businessUnitName: string): string =>
      `Hãy chọn lại kho xuất của các dòng màu vàng bằng kho của ${businessUnitName}.`,
  },
  actionBar: {
    summary: (count: number, qty: string): string =>
      qty === '' ? `${String(count)} dòng` : `${String(count)} dòng · tổng phân bổ ${qty}`,
    shortage: (count: number): string => `Thiếu tồn khả dụng ${String(count)} dòng`,
    inspectionSkipped: (count: number): string => `Bỏ qua kiểm tra ${String(count)} dòng`,
  },
  inspectionOff: {
    title: 'Bỏ qua kiểm tra xuất hàng',
    description: [
      'Mặt hàng này thuộc đối tượng kiểm tra xuất hàng (OQC).',
      'Nếu bỏ qua kiểm tra, hàng sẽ được xuất mà không có yêu cầu kiểm tra. Bạn có muốn tiếp tục không?',
    ],
    cancel: 'Hủy',
    confirm: 'Tắt kiểm tra',
  },
  inspectionSkip: {
    title: 'Bỏ qua kiểm tra xuất hàng',
    description:
      'Các mặt hàng dưới đây chưa có tiêu chuẩn kiểm tra OQC nên sẽ bỏ qua kiểm tra xuất hàng.',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    allocatedQty: 'Phân bổ',
    note: 'Dù đăng ký tiêu chuẩn kiểm tra sau này, lệnh xuất hàng này cũng không được áp dụng.',
    cancel: 'Hủy',
    confirm: 'Bỏ qua và lập lệnh',
    confirmStandalone: 'Bỏ qua và tạo lệnh',
  },
  blocked: {
    cancelled: 'S/O đã bị hủy trên ERP nên không lập lệnh được.',
    noRemaining: 'Không còn số lượng nên không có dòng để lập lệnh.',
  },
  shortage: {
    title: (count: number): string => `Thiếu tồn kho khả dụng · ${String(count)} mặt hàng`,
    description: 'Có thể điều chỉnh số lượng phân bổ hoặc tiếp tục với số lượng hiện tại.',
    rowNote: (qty: number, uom: string): string =>
      `Thiếu ${String(qty)}${uom === '' ? '' : ` ${uom}`}`,
  },
  result: {
    title: 'Đã lập lệnh xuất hàng',
    shipmentRequestNo: (no: string): string => `Số lệnh xuất hàng: ${no}`,
    lineCount: (count: number): string => `${String(count)} dòng`,
  },
  loading: {
    sourceList: 'Đang tải danh sách ERP S/O',
    sourceDetail: 'Đang tải chi tiết ERP S/O',
  },
  empty: {
    noResultTitle: 'Không có ERP S/O nào khớp điều kiện',
    noResultDescription: 'Hãy đổi điều kiện hoặc đặt lại rồi tra cứu lại.',
    beyondLastTitle: 'Trang này không có kết quả',
    beyondLastDescription: 'Hãy về trang đầu.',
    noTargetTitle: 'Hãy chọn ERP S/O hoặc bấm [Tạo không cần ERP S/O]',
    noTargetDescription:
      'Chọn ERP S/O ở danh sách bên trái thì sẽ lập lệnh theo S/O đó; muốn tạo mà không có ERP S/O thì hãy bấm [Tạo không cần ERP S/O] ở trên.',
  },
};
