import type { ko } from '../ko';
import type { Translated } from './translated';

export const integrationSync: Translated<typeof ko.integrationSync> = {
  title: 'Tình hình đồng bộ liên kết',
  breadcrumbRoot: 'Hệ thống',
  menuPath: 'Hệ thống › Tình trạng · lịch sử liên kết ERP › Tình trạng · lịch sử liên kết',
  panes: {
    filter: 'Điều kiện tra cứu',
    list: 'Danh sách lịch sử liên kết',
    detail: 'Chi tiết lịch sử liên kết',
  },
  splitter: 'Kéo để điều chỉnh độ rộng danh sách·chi tiết',
  listCollapse: 'Thu gọn danh sách',
  listExpand: 'Mở danh sách',
  labels: {
    directions: {
      INBOUND: 'Nhận',
      OUTBOUND: 'Gửi',
    },
    statuses: {
      PENDING: 'Chờ',
      PROCESSING: 'Đang xử lý',
      DONE: 'Hoàn tất',
      FAILED: 'Thất bại',
    },
    interfaces: {
      'IF-ERP-CODE-RECV': 'Mã chung',
      'IF-ERP-EMP-RECV': 'Nhân viên',
      'IF-ERP-ITEM-RECV': 'Mặt hàng',
      'IF-ERP-BP-RECV': 'Đối tác',
      'IF-ERP-BOM-RECV': 'BOM',
      'IF-ERP-PO-RECV': 'Đơn mua hàng',
      'IF-ERP-SO-RECV': 'Đơn bán hàng',
      'IF-ERP-PRODORD-RECV': 'ERP W/O',
      'IF-WO-CLOSE-SEND': 'Kết quả sản xuất',
      'IF-GR-SEND': 'Nhập kho (G/R)',
      'IF-SHIPMENT-PGI-SEND': 'Xuất hàng (PGI)',
      'IF-OTHER-ISSUE-SEND': 'Tiêu hao vật tư · Xuất khác',
      'IF-MAT-MOVE-SEND': 'Chuyển kho',
    },
  },
  fields: {
    periodFrom: 'Ngày phát sinh từ',
    periodTo: 'Ngày phát sinh đến',
    status: 'Chọn trạng thái',
    interfaceCode: 'Chọn hạng mục liên kết',
    direction: 'Chọn gửi/nhận',
    retryMin: 'Số lần thử lại tối thiểu',
    retryMinPlaceholder: 'Nhập số',
  },
  actions: {
    prevPage: 'Trước',
    nextPage: 'Sau',
    goFirstPage: 'Về trang đầu',
    retry: 'Xử lý lại',
    retryRow: (title: string): string => `Xử lý lại ${title}`,
    reload: 'Tra cứu lại',
    batchRetry: 'Xử lý lại theo lô',
  },
  batch: {
    selectionCount: (count: number): string => `Đã chọn ${String(count)}`,
    confirmTitle: (count: number): string => `Xử lý lại ${String(count)} mục đã chọn?`,
    targetLabel: 'Đối tượng',
    confirmDescription: 'Xử lý lại các mục liên kết đã chọn. Không tạo mục liên kết mới.',
    resultTitle: 'Kết quả xử lý lại',
    failedListLabel: 'Mục không xử lý lại được',
    allSucceeded: (count: number): string => `Đã yêu cầu xử lý lại ${String(count)} mục.`,
    partial: (succeeded: number, failed: number): string =>
      `Đã yêu cầu xử lý lại ${String(succeeded)} mục. ${String(failed)} mục không yêu cầu được.`,
    unknownItem: 'Không rõ là mục nào.',
    noReason: 'Không nhận được lý do.',
  },
  retry: {
    confirmTitle: 'Xử lý lại mục liên kết này?',
    targetLabel: 'Số chứng từ',
    confirmDescription: 'Xử lý lại mục liên kết hiện có. Không tạo mục liên kết mới.',
    requested: 'Đã yêu cầu xử lý lại',
  },
  retryError: {
    title: 'Không gửi lại được',
    notRetryable:
      'Ở trạng thái hiện tại không gửi lại được. Hãy tra cứu lại danh sách để xem trạng thái.',
    workerLease: 'Tác vụ xử lý mục này đang chạy. Hãy thử lại sau giây lát.',
    workerLeaseAt: (time: string): string =>
      `Tác vụ xử lý mục này đang chạy từ ${time}. Hãy thử lại sau giây lát.`,
    user: 'Người dùng khác đã xử lý mục này trước. Hãy tra cứu lại danh sách để xem trạng thái.',
    erpSync:
      'Mục này đã được đồng bộ lại từ hệ thống ngoài. Hãy tra cứu lại danh sách để xem trạng thái.',
  },
  table: {
    direction: 'Gửi/nhận',
    interfaceCode: 'Hạng mục liên kết',
    messageKey: 'Số chứng từ',
    status: 'Trạng thái',
    retryCount: 'Số lần thử lại',
    createdAt: 'Thời điểm phát sinh',
    lastErrorMessage: 'Nội dung lỗi',
    retry: 'Xử lý lại',
    retryTimes: (count: number): string => `${String(count)} lần`,
  },
  reasons: {
    searchNeedsPeriod:
      'Tra cứu chỉ dùng được sau khi điền đủ ngày phát sinh. Hãy chọn ngày phát sinh từ và đến.',
    periodReversed: 'Ngày phát sinh đến không được sớm hơn ngày phát sinh từ.',
  },
  loading: {
    messages: 'Đang tải danh sách lịch sử liên kết',
    messageDetail: 'Đang tải thông tin lịch sử liên kết',
  },
  detail: {
    title: 'Chi tiết lịch sử liên kết',
    pick: 'Hãy chọn một lịch sử liên kết.',
    pickDescription: 'Có thể xem trạng thái xử lý và nội dung lỗi của lịch sử liên kết đã chọn.',
    openAction: (title: string): string => `Mở chi tiết ${title}`,
    retryCount: 'Số lần thử lại',
    availableAt: 'Thời điểm thử lại tiếp theo',
    sentAt: 'Thời điểm gửi',
    completedAt: 'Thời điểm hoàn tất',
    linkInfo: 'Thông tin liên kết',
    processTimes: 'Thời điểm xử lý',
  },
  status: {
    failed: 'Thất bại',
    processing: (time: string): string => `Đang xử lý từ ${time}`,
    processingNoTime: 'Đang xử lý',
    autoRetry: (time: string): string => `Tự động thử lại ${time}`,
  },
  filters: {
    all: 'Tất cả',
    chipStatus: (value: string): string => `Trạng thái: ${value}`,
    chipInterface: (value: string): string => `Hạng mục liên kết: ${value}`,
    chipDirection: (value: string): string => `Gửi/nhận: ${value}`,
    chipRetryMin: (value: string): string => `Thử lại từ ${value} lần`,
    chipRemoveStatus: 'Bỏ điều kiện trạng thái',
    chipRemoveInterface: 'Bỏ điều kiện hạng mục liên kết',
    chipRemoveDirection: 'Bỏ điều kiện gửi/nhận',
    chipRemoveRetryMin: 'Bỏ điều kiện số lần thử lại',
  },
  pageNav: {
    label: 'Chuyển trang',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / Tổng ${String(total)}`,
    totalOnly: (total: number): string => `Tổng ${String(total)}`,
  },
  empty: {
    noResultTitle: 'Không có lịch sử liên kết khớp điều kiện',
    noPeriodTitle: 'Hãy chọn ngày phát sinh rồi tra cứu',
    beyondLastTitle: 'Trang này không có kết quả',
  },
  values: {
    empty: '—',
  },
};
