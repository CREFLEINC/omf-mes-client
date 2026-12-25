import type { ko } from '../ko';
import type { Translated } from './translated';

export const inboundReceipt: Translated<typeof ko.inboundReceipt> = {
  title: 'Nhập hàng',
  scan: {
    label: 'Nhãn LOT vật tư',
    prompt: 'Hãy quét nhãn LOT vật tư',
    results: 'Kết quả quét',
    dismiss: 'Xóa thông báo',
  },
  last: {
    ok: 'Đã đăng ký',
    undo: 'Hủy quét',
    dismiss: 'Đóng',
    undoLabel: (lotNo: string) => `Hủy quét ${lotNo}`,
    loading: 'Đang tải mặt hàng',
    autoClosed: 'Lô nhập của ngày trước đã tự động chốt',
    over: (qty: string) => `Vượt P/O ${qty}`,
    rejected: 'Không đăng ký',
    duplicate: 'Nhãn này đã quét rồi',
    offline: 'Chờ gửi',
    offlineBody: 'Sẽ tự động đăng ký khi có kết nối',
    closed: 'Không đăng ký',
    closedBody: 'Lô nhập này đã chốt',
  },
  reject: {
    refused: 'Không thể đăng ký nhãn này',
    voided: 'Nhãn đã hủy',
    alreadyReceived: 'Nhãn đã được nhập hàng',
    alreadyReceivedIn: (receiving: boolean) =>
      receiving ? 'Đang được nhập trên thiết bị khác' : 'Nhãn đã nhập hàng xong',
    notMaterialLot: 'Không phải nhãn LOT vật tư',
    poFullyReceived: 'P/O của nhãn này đã nhập đủ',
    poFullyReceivedIn: (purchaseOrderNo: string) => `${purchaseOrderNo} đã nhập đủ`,
    alreadyQueued: 'Đã có trong hàng chờ gửi',
    failed: 'Không đăng ký được. Hãy quét lại sau ít phút.',
  },
  offline: {
    title: (count: number) => `Chờ gửi ${count}`,
    flushed: (count: number, registered: number, rejected: number) =>
      rejected === 0
        ? `Đã đăng ký ${count} mục chờ gửi`
        : `${count} mục chờ gửi: đăng ký ${registered} · không đăng ký ${rejected}`,
    queueFailed: 'Không đưa được vào hàng chờ gửi. Hãy quét lại.',
  },
  tally: {
    here: 'Thiết bị này',
    elsewhere: 'Thiết bị khác',
    total: (count: number) => `Scan ${count} nhãn`,
    empty: 'Chưa đăng ký LOT quản lý vật tư nào',
    label: 'Danh sách nhập hàng',
    done: 'Đã chốt nhập',
    emptyOpen: 'Không có mặt hàng nào đang nhập',
    columns: {
      no: 'No',
      scannedAt: 'Giờ quét',
      closedAt: 'Giờ chốt',
      item: 'Mặt hàng',
      count: 'SL',
      qty: 'Số lượng',
    },
    closed: 'Đã chốt',
    over: (qty: string) => `Vượt ${qty}`,
    open: (itemCode: string, itemName: string) => `Xem LOT ${itemCode} ${itemName}`,
    loadFailed: 'Không tải được danh sách nhập hàng',
    retry: 'Tải lại',
  },
  expected: {
    title: 'Kế hoạch nhập hàng',
    today: 'Nhập hàng hôm nay',
    overdue: 'Quá hạn giao',
    mixedUom: 'Nhiều ĐVT',
    noneToday: 'Không có P/O nào dự kiến nhập hôm nay',
    loading: 'Đang tải P/O dự kiến nhập',
    loadFailed: 'Không tải được P/O dự kiến nhập',
    more: (loaded: number, total: number) => `Xem thêm (${String(loaded)} / ${String(total)})`,
    open: (supplierName: string, purchaseOrderNo: string) =>
      `Xem mặt hàng ${supplierName} ${purchaseOrderNo}`,
    columns: {
      no: 'No',
      purchaseOrderNo: 'Số P/O',
      due: 'Hạn giao',
      itemCount: 'Số mã',
      item: 'Mặt hàng',
      remaining: 'Còn lại',
    },
    head: {
      purchaseOrderNo: 'Số P/O',
      supplier: 'Nhà cung cấp',
      due: 'Hạn giao',
      warehouse: 'Kho',
    },
    items: 'Mặt hàng cần nhập',
    itemsLoading: 'Đang tải mặt hàng của P/O',
    itemsLoadFailed: 'Không tải được mặt hàng của P/O',
    noneLeft: 'P/O này đã nhập đủ',
  },
  lots: {
    label: 'Danh sách LOT quản lý vật tư',
    loading: 'Đang tải mặt hàng nhập',
    title: 'Vật tư nhập',
    fields: {
      itemCode: 'Mã vật tư',
      itemName: 'Tên vật tư',
      supplier: 'Nhà cung cấp',
      received: 'Số lượng',
    },
    summary: (count: number, total: string) => `${count} cái ${total}`,
    columns: { no: 'No', lotNo: 'Số', qty: 'Số lượng', supplierLot: 'LOT NCC' },
    package: (uomCode: string, count: number) => ` · ${uomCode} ${String(count)}`,
    noSupplierLot: 'Không có',
    editSupplierLot: (lotNo: string) => `Sửa số LOT nhà cung cấp của ${lotNo}`,
    unregister: 'Gỡ',
  },
  close: {
    allShort: 'Chốt tất cả',
    all: (items: number, lots: number) => `Chốt nhập tất cả (${items} mặt hàng ${lots} cái)`,
    one: (lots: number) => `Chỉ chốt mặt hàng này (${lots} cái)`,
    blockedOffline: 'Có thể chốt khi có kết nối',
    blockedPending: (count: number) => `Có thể chốt sau khi gửi ${count} mục chờ`,
  },
  reopen: {
    column: 'Hủy chốt',
    button: 'Hủy',
    label: (itemCode: string, itemName: string) => `Hủy chốt ${itemCode} ${itemName}`,
    blockedOffline: 'Có thể hủy chốt khi có kết nối',
  },
  unregistered: {
    done: (itemCode: string, itemName: string) => `Đã hủy đăng ký ${itemCode} ${itemName}`,
  },
  closeDialog: {
    summaryAll: (items: number, lots: number) => `Chốt nhập ${items} mặt hàng ${lots} cái.`,
    titleOne: (itemName: string) => `Chốt nhập ${itemName}?`,
    summaryOne: (count: number, total: string) => `${count} cái ${total}`,
    others: (items: number) => `Không gồm ${items} mặt hàng nhập trên thiết bị khác.`,
    openPo: (qty: string) => `P/O còn lại ${qty}`,
    over: (qty: string) => `Vượt ${qty}`,
    overNote: 'Phần vượt sẽ ở trạng thái không có P/O.',
    overAll: (items: number) =>
      `${items} mặt hàng nhiều hơn P/O, phần vượt sẽ ở trạng thái không có P/O.`,
    cancel: 'Hủy',
    confirm: 'Chốt',
    toastOne: (itemCode: string, itemName: string, inspectionRequired: boolean) =>
      inspectionRequired
        ? `Đã chốt ${itemCode} ${itemName}. Có kết quả kiểm tra nhập thì có thể cất hàng`
        : `Đã chốt ${itemCode} ${itemName}. Có thể cất hàng ngay`,
    toastAll: (items: number) =>
      `Đã chốt ${items} mặt hàng. Mặt hàng cần kiểm tra thì cất hàng sau khi có kết quả kiểm tra nhập`,
  },
  failures: {
    conflict: 'Thiết bị khác đã thay đổi trước. Đã tải lại danh sách.',
    stateLocked: 'Trạng thái nhập hàng đã thay đổi. Đã tải lại danh sách.',
    failed: 'Không lưu được. Hãy kiểm tra kết nối rồi thử lại.',
  },
  noPlant:
    'Không biết nhà máy của thiết bị này nên không tải được hàng nhập trên thiết bị khác. Hãy kiểm tra đăng ký thiết bị.',
  unregisterDialog: {
    title: 'Gỡ đăng ký LOT quản lý vật tư?',
    body: (qty: string) => `Số lượng nhập hàng giảm ${qty}.`,
    last: 'Đây là LOT quản lý vật tư cuối cùng. Nếu gỡ sẽ hủy nhập hàng.',
    cancel: 'Hủy',
    proceed: 'Gỡ',
  },
  reopenDialog: {
    title: 'Hủy chốt?',
    effect: {
      NO_IQC_RESULT: (iqcNo: string) =>
        `Yêu cầu IQC (${iqcNo}) bị hủy và LOT nhập hàng quay về «Đang nhập hàng». LOT quản lý vật tư vẫn giữ trạng thái chờ kiểm tra hoặc tạm giữ.`,
      INSPECTION_NOT_REQUIRED: () =>
        'Bản ghi IQC «Bỏ qua kiểm tra» bị hủy và LOT nhập hàng quay về «Đang nhập hàng». LOT quản lý vật tư vẫn Bình thường (mặt hàng không cần kiểm tra).',
    },
    cancel: 'Đóng',
    proceed: 'Hủy chốt',
    done: (itemCode: string, itemName: string) => `Đã hủy chốt ${itemCode} ${itemName}`,
  },
  blockedDialog: {
    title: 'Không thể hủy chốt',
    openReceipt: 'Cùng mặt hàng đang nhập hàng nên không thể hủy chốt.',
    openReceiving: 'Mở mục đang nhập hàng',
    codes: {
      IQC_RECORDED: 'Trong lúc đó đã có kết quả IQC.',
      GOODS_RECEIVED: 'Trong lúc đó LOT quản lý vật tư đã nhập kho.',
      INBOUND_LOT_FINALIZED: 'Quản trị viên đã Chốt cuối cùng.',
      LEGACY_INBOUND_LOT: 'Đây là dữ liệu nhập hàng cũ nên không hủy chốt được.',
    } as Record<string, string | undefined>,
    other: 'Hiện không hủy chốt được. Đã tải lại danh sách.',
    close: 'Đóng',
  },
  sheet: {
    title: 'Số LOT nhà cung cấp',
    label: 'Số LOT nhà cung cấp (tùy chọn)',
    applyRest: (count: number) =>
      `Áp dụng cùng số cho ${count} LOT quản lý vật tư còn lại của mặt hàng này`,
    applyRestNote: (count: number) => `${count} LOT đang có số khác cũng sẽ bị đổi`,
    cancel: 'Hủy',
    save: 'Lưu',
    tooLong: 'Số LOT nhà cung cấp tối đa 100 ký tự',
    saved: (no: string, count: number) => `Đã lưu LOT nhà cung cấp ${no} (${count})`,
    cleared: (count: number) => `Đã xóa số LOT nhà cung cấp (${count})`,
    failed: 'Không lưu được. Hãy thử lại.',
  },
  itemPicker: {
    title: 'Chọn mặt hàng',
    searchLabel: 'Tìm mặt hàng',
    searchPlaceholder: 'Nhập mã hoặc tên mặt hàng',
    more: (rest: string) => `Xem thêm (+${rest})`,
    loading: 'Đang tìm mặt hàng',
    empty: 'Không tìm thấy mặt hàng',
    failed: 'Không tìm được mặt hàng. Hãy kiểm tra kết nối.',
    cancel: 'Quay lại mà không chọn',
    toTop: 'Lên đầu trang',
  },
};
