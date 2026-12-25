import type { ko } from '../ko';
import type { Translated } from './translated';

export const erpOutbound: Translated<typeof ko.erpOutbound> = {
  itemNames: {
    PRODUCTION_RESULT: 'Kết quả sản xuất',
    GOODS_RECEIPT: 'Nhập kho (G/R)',
    SHIPMENT_PGI: 'Xuất hàng (PGI)',
    RETURN: 'Trả hàng',
    OTHER_ISSUE: 'Tiêu hao vật tư · xuất kho khác',
    STOCK_TRANSFER: 'Chuyển kho',
  },
  itemNotes: {
    GOODS_RECEIPT: 'Gửi một lần khi chốt cuối LOT nhận hàng.',
    OTHER_ISSUE:
      'Tiêu hao vật tư W/O gửi một lần khi chốt cuối W/O; bù khi chốt, hủy bỏ và giảm điều chỉnh tồn kho gửi theo từng giao dịch khi ghi sổ.',
    STOCK_TRANSFER:
      'Gửi theo từng giao dịch khi chuyển sang kho khác; lượng vật tư W/O trả về kho khác với kho đã xuất gửi khi chốt cuối W/O. Không gửi kho bán thành phẩm.',
  },
  title: 'Gửi ERP',
  unsent: {
    title: 'Trả hàng chưa gửi ERP',
    timing: 'Không gửi sang ERP',
    send: 'Chưa gửi',
    kind: 'Loại',
    all: 'Tất cả',
    kinds: {
      INTERPLANT_RETURN: 'Trả về nhà máy gửi',
      RETURNED_SCRAP: 'Hủy hàng lỗi trả về',
      RETURNED_REINSTATE: 'Hàng lỗi trả về chuyển bình thường',
      SUPPLIER_RETURN: 'Trả nhà cung cấp',
    },
    columns: {
      occurredAt: 'Thời điểm phát sinh',
      documentNo: 'Số chứng từ',
      plant: 'Nhà máy gửi',
      toPlant: 'Nhà máy nhận',
      itemCode: 'Mã hàng',
      qty: 'Số lượng',
      nonconformanceNo: 'Số không phù hợp',
    },
    loading: 'Đang tải danh sách trả hàng chưa gửi ERP',
    empty: 'Không có phiếu trả hàng nào',
    beyondLast: 'Trang này không có dữ liệu',
  },
  panes: {
    items: 'Hạng mục gửi',
    list: 'Danh sách gửi ERP',
    pending: 'Chờ gửi',
    failed: 'Gửi lỗi',
    listStatus: 'Loại danh sách gửi',
    detail: 'Chi tiết hạng mục gửi',
  },
  filters: {
    label: 'Điều kiện tra cứu',
    search: 'Tìm hạng mục gửi',
    searchPlaceholder: 'Nhập tên hạng mục gửi',
    state: 'Chọn trạng thái gửi',
    all: 'Tất cả',
    sendOff: 'Tắt gửi',
  },
  splitter: 'Kéo để điều chỉnh độ rộng hạng mục gửi·chờ gửi',
  listCollapse: 'Thu gọn hạng mục gửi',
  listExpand: 'Mở hạng mục gửi',
  table: {
    item: 'Hạng mục gửi',
    send: 'Bật gửi',
    pending: 'Chờ gửi',
    failed: 'Gửi lỗi',
    messageKey: 'Số chứng từ',
    createdAt: 'Thời điểm tạo',
    availableAt: 'Thời điểm gửi dự kiến',
    dayBundleWaiting: 'Chờ gộp theo ngày',
    retryCount: 'Số lần thử lại',
    lastErrorMessage: 'Nội dung lỗi',
    sendTiming: 'Thời điểm gửi',
    lockReason: 'Giới hạn dừng gửi',
  },
  counts: (count: number): string => `${count.toLocaleString('ko-KR')} mục`,
  times: (count: number): string => `${String(count)} lần`,
  send: {
    on: 'ON',
    off: 'OFF',
    required: 'Bắt buộc',
  },
  pickRow: (name: string): string => `Chọn ${name}`,
  lockedNote: 'Đây là mục gửi bắt buộc nên không thể dừng.',
  empty: {
    pickItem: 'Hãy chọn hạng mục gửi.',
    pickItemDescription: 'Có thể xem các bản tin chờ gửi của hạng mục đã chọn.',
    noMatch: 'Không có hạng mục gửi phù hợp điều kiện',
    noInterface: 'Hạng mục này chưa gửi sang ERP',
    noPending: 'Không có bản tin chờ gửi',
    noFailed: 'Không có bản tin gửi lỗi',
    beyondLast: 'Trang này không có bản tin chờ gửi',
    beyondLastFailed: 'Trang này không có bản tin gửi lỗi',
  },
  created: {
    label: 'Ngày đăng ký',
    week: '1 tuần gần nhất',
    month: '1 tháng gần nhất',
    from: 'Từ ngày',
    to: 'Đến ngày',
    reasons: {
      searchNeedsPeriod:
        'Tra cứu chỉ dùng được sau khi điền đủ kỳ. Hãy chọn ngày bắt đầu và ngày kết thúc.',
      periodReversed: 'Kết thúc kỳ không được sớm hơn bắt đầu kỳ.',
    },
  },
  chips: {
    sendOn: 'Gửi: bật',
    sendOff: 'Gửi: tắt',
    label: 'Tình trạng gửi ERP',
    pending: (count: number): string => `Chờ gửi ${String(count)}`,
    failed: (count: number): string => `Gửi lỗi ${String(count)}`,
  },
  plants: {
    label: 'Trạng thái gửi nhận ERP theo nhà máy',
    state: (plant: string, receive: boolean, send: boolean, held: number): string => {
      const off =
        !receive && !send ? 'Gửi nhận: tắt' : !receive ? 'Nhận: tắt' : !send ? 'Gửi: tắt' : '';
      if (off === '') return `${plant} Gửi nhận: bật`;
      return held > 0 ? `${plant} ${off} (chờ ${String(held)})` : `${plant} ${off}`;
    },
    open: 'Gửi nhận theo nhà máy',
    title: 'Gửi nhận ERP theo nhà máy',
    loading: 'Đang tải cài đặt theo nhà máy',
    table: {
      label: 'Cài đặt gửi nhận ERP theo nhà máy',
      plant: 'Nhà máy',
      receive: 'Nhận',
      send: 'Gửi',
      held: 'Chờ gửi',
    },
    held: (count: number): string => `${String(count)}`,
    switchLabel: (plant: string, direction: string): string => `${plant} ${direction}`,
    on: 'BẬT',
    off: 'TẮT',
    serverReceiveOff:
      'Máy chủ này đang tắt nhận ERP nên không nhận dữ liệu, bất kể cài đặt của nhà máy.',
    serverSendOff:
      'Máy chủ này đang tắt gửi ERP nên không gửi dữ liệu, bất kể cài đặt của nhà máy.',
    receiveNote:
      'Khi tắt nhận, mã hàng, BOM, đơn mua, đơn bán và ERP W/O của nhà máy đó sẽ không được nhận. Mã chung, đối tác và nhân viên vẫn được nhận.',
    sendNote:
      'Khi tắt gửi, mọi dữ liệu gửi của nhà máy đó, kể cả kết quả sản xuất, sẽ không gửi sang ERP mà ở trạng thái chờ.',
    confirm: {
      receiveOnTitle: (plant: string): string => `Bật nhận ${plant}`,
      receiveOffTitle: (plant: string): string => `Tắt nhận ${plant}`,
      sendOnTitle: (plant: string): string => `Bật gửi ${plant}`,
      sendOffTitle: (plant: string): string => `Tắt gửi ${plant}`,
      receiveOn: 'Khi bật, mã hàng, BOM, đơn mua, đơn bán và ERP W/O chưa nhận sẽ được nhận lại.',
      receiveOff:
        'Khi tắt, mã hàng, BOM, đơn mua, đơn bán và ERP W/O của nhà máy này sẽ không được nhận từ ERP. Mã chung, đối tác và nhân viên vẫn được nhận.',
      sendOnHeld: (count: number): string =>
        `Khi bật, ${String(count)} dữ liệu đang chờ sẽ được gửi sang ERP ngay. Không thể hoàn tác dữ liệu đã gửi.`,
      sendOn: 'Khi bật, dữ liệu của nhà máy này sẽ lại được gửi sang ERP.',
      sendOff:
        'Khi tắt, mọi dữ liệu gửi của nhà máy này, kể cả kết quả sản xuất, sẽ không gửi sang ERP mà ở trạng thái chờ. Dữ liệu đã gửi giữ nguyên.',
      cancel: 'Hủy',
      turnOn: 'Bật',
      turnOff: 'Tắt',
    },
    saved: (plant: string, direction: string, on: boolean): string =>
      `Đã ${on ? 'bật' : 'tắt'} ${direction.toLowerCase()} ${plant}`,
    heldRow: (plants: string): string => `${plants} Gửi: tắt`,
  },
  loading: {
    items: 'Đang tải hạng mục gửi',
    pending: 'Đang tải danh sách chờ gửi',
    failed: 'Đang tải danh sách gửi lỗi',
  },
  values: {
    empty: '—',
  },
};
