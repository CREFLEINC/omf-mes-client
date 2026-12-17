import type { ko } from '../ko';
import type { Translated } from './translated';

export const partsIqcInspection: Translated<typeof ko.partsIqcInspection> = {
  title: 'IQC (kiểm tra đầu vào) tra cứu · đánh giá',
  breadcrumbRoot: 'Chất lượng',
  plant: 'Nhà máy',

  tabs: { input: 'Tiến hành kiểm tra', history: 'Lịch sử kiểm tra' },
  history: {
    loading: 'Đang tải lịch sử kiểm tra.',
    failed: 'Không tải được lịch sử kiểm tra.',
    empty: 'Chưa có lịch sử kiểm tra.',
    emptyHint: 'Kết quả kiểm tra sẽ được ghi ở đây sau khi lưu.',
    round: 'Lần',
    roundNo: (n: number) => `Lần ${String(n)}`,
    inspectedAt: 'Thời gian kiểm tra',
    inspector: 'Người kiểm tra',
    inspectedQty: 'SL kiểm tra',
    rejectedQty: 'SL không đạt',
    judgment: 'Đánh giá',
    status: 'Trạng thái',
    statusOf: { DRAFT: 'Đang nhập', CONFIRMED: 'Đã xác nhận' } as Record<string, string>,
    noMeasurements: 'Không có lịch sử kiểm tra.',
    defects: 'Loại lỗi',
  },
  today: 'Nhập hôm nay',

  plan: {
    open: 'Xem tiêu chuẩn',
    title: 'Chi tiết tiêu chuẩn kiểm tra',
    edit: 'Sửa',
    version: 'Phiên bản',
    versionNo: (no: number) => `Bản ${String(no)}`,
    seq: 'Lần kiểm tra',
    seqNo: (no: number) => `Lần ${String(no)}`,
    facts: {
      planCode: 'Mã tiêu chuẩn',
      effectiveFrom: 'Ngày áp dụng',
    },
    dataTypeOf: { NUMERIC: 'Số', BOOLEAN: 'Lựa chọn', TEXT: 'Văn bản' } as Record<string, string>,
    sampling: 'Phương thức kiểm tra',
    full: 'Kiểm tra toàn bộ',
    ratio: (r: number) => `Mẫu ${String(r)}% của LOT`,
    qty: (n: number) => `Mẫu ${String(n)} cái`,
    no: 'No.',
    method: 'Loại',
    count: 'Số lần',
    acceptance: 'Số lỗi cho phép',
    okNg: 'OK / NG',
    items: 'Hạng mục kiểm tra',
    itemCount: (n: number) => `(${String(n)})`,
    itemsNone: 'Chưa đăng ký hạng mục kiểm tra',
  },

  dialog: {
    legacyUnsupported:
      'Yêu cầu kiểm tra này được tạo theo cách cũ nên không thể xử lý trên màn hình này.',
    reinspectNote: 'Khi gửi, một lượt kiểm tra mới sẽ được thêm và kết quả cũ được giữ nguyên.',
    title: 'Kiểm tra đầu vào IQC',
    widthGrip: 'Kéo để chỉnh độ rộng cửa sổ',
    loading: 'Đang tải thông tin kiểm tra.',
    loadFailed: 'Không tải được thông tin kiểm tra.',
    noPlan:
      'Không có tiêu chuẩn kiểm tra được áp dụng. Chỉ nhập đánh giá tổng hợp và đính kèm tài liệu căn cứ đánh giá.',
    planVersionNote:
      'Tiêu chuẩn kiểm tra đã thay đổi được áp dụng từ các phiếu kiểm tra IQC phát hành mới. Các phiếu đã phát hành áp dụng tiêu chuẩn tại thời điểm phát hành.',
    setPlan: 'Thiết lập tiêu chuẩn kiểm tra',
    confirmed: (judgment: string) => `Kiểm tra đã được xác nhận — Đánh giá: ${judgment}`,
    workerMissing:
      'Tài khoản này chưa liên kết với công nhân nên không xác định được người kiểm tra. Hãy yêu cầu quản trị viên liên kết.',
  },

  target: {
    heading: 'Đối tượng kiểm tra',
    itemCode: 'Mã vật tư',
    itemName: 'Tên vật tư',
    plan: 'Tiêu chuẩn kiểm tra',
    planName: 'Model',
    condition: 'Điều kiện kiểm tra',
    conditionAql: (aql: number) =>
      `AQL ${Number.isInteger(aql) ? aql.toFixed(1) : String(aql)} · kiểm tra bằng mắt`,
    conditionNone: 'Chưa chỉ định',
    conditionAqlPlan: (aql: number, level: string, n: number, ac: number, re: number) =>
      `AQL ${String(aql)} · ${level} → mẫu ${String(n)}, lỗi ≤ ${String(ac)} đạt · ≥ ${String(re)} không đạt`,
    sample: 'Số mẫu',
    sampleDimension: 'Số mẫu kích thước',
    sampleValue: (n: number, c: number) => `Mẫu n=${String(n)}, C=${String(c)}`,
    dimensionCount: 'Hạng mục kích thước',
    inspector: 'Người kiểm tra',
  },

  lot: {
    heading: 'Thông tin LOT',
    supplier: 'Nhà cung cấp',
    lotNo: 'Số LOT',
    qty: 'Số lượng LOT',
    receivedAt: 'Thời gian nhập kho',
    inspectedQty: 'Số mẫu',
    invalidInspectedQty: 'Nhập số nguyên từ 1 trở lên.',
    inspectedAt: 'Thời gian kiểm tra',
    inspectedTime: 'Giờ kiểm tra',
    inspectedHour: 'Giờ kiểm tra (giờ)',
    inspectedMinute: 'Giờ kiểm tra (phút)',
    hourHead: 'Giờ',
    minuteHead: 'Phút',
    timePlaceholder: 'Chọn giờ',
    panelTimePlaceholder: 'Chọn giờ',
  },

  dimension: {
    heading: 'Hạng mục kiểm tra',
    progress: (done: number, total: number) => `${String(done)}/${String(total)} hạng mục`,
    item: 'No.',
    content: 'Nội dung kiểm tra',
    spec: 'Quy cách',
    range: 'Phạm vi',
    sample: (n: number) => `n${String(n)}`,
    judgment: 'Đánh giá',
    cell: (seq: number, n: number) => `Giá trị đo hạng mục ${String(seq)} n${String(n)}`,
    state: { err: 'Ngoài quy cách', empty: 'Chưa nhập', wait: 'Nhập chưa đủ', done: 'Hoàn thành' },
    none: 'Không có hạng mục kiểm tra',
  },
  xrf: {
    heading: 'Kiểm tra XRF',
    confirmMissing: 'Cần nhập đủ giá trị nguyên tố XRF mới xác nhận được.',
    onWeb: (count: number) => `${String(count)} hạng mục XRF được nhập trên web quản lý.`,
    progress: (done: number, total: number, exceeded: number) =>
      `${String(done)}/${String(total)} vị trí · vượt ${String(exceeded)}`, // ui-check-ignore: C-13 시안 확인 표기
    note: 'Đơn vị hàm lượng là ppm. ND là dưới giới hạn phát hiện và được đánh giá đạt.',
    material: (name: string) => `Vật liệu ${name}`,
    sampleName: 'Tên mẫu',
    testedAt: 'Thời gian thử',
    element: 'Nguyên tố',
    content: 'Hàm lượng (ppm)',
    limit: 'Giới hạn',
    judgment: 'Đánh giá',
    limitValue: (ppm: number) => `≤ ${String(ppm)}`,
    nd: 'ND',
    ndLabel: (part: string, element: string) => `${part} ${element} ND`,
    cell: (part: string, element: string) => `Hàm lượng ${element} ${part}`,
    invalid: 'Hãy nhập số từ 0 trở lên.',
    summary: (exceeded: number, missing: number) =>
      `Kiểm tra XRF: vượt ${String(exceeded)} · chưa nhập ${String(missing)}`, // ui-check-ignore: C-13 시안 확인 표기
  },

  drawing: {
    heading: 'Bản vẽ tiêu chuẩn',
    alt: (n: number) => `Bản vẽ tiêu chuẩn kiểm tra ${String(n)}`,
    none: 'Chưa có bản vẽ',
    prev: 'Bản vẽ trước',
    next: 'Bản vẽ sau',
  },

  visual: {
    unit: 'cái',
    checks: 'Hạng mục kiểm tra khác',
    checkNo: 'No.',
    checkItem: 'Hạng mục kiểm tra',
    checkValue: 'Kết quả đo',
    checkValueLabel: (name: string) => `Kết quả đo ${name}`,
    defects: 'Số lỗi',
    defectsLabel: (name: string) => `Số lỗi ${name}`,
    defectsRequired: 'Hãy nhập số lỗi tìm thấy (1 ~ số mẫu) cho hạng mục đã chọn NG.',
    remarks: 'Ghi chú',
    remarksPlaceholder: 'Nhập ghi chú',
  },

  verdict: {
    heading: 'Đánh giá',
    suggested: 'Kết quả đánh giá tự động',
    pending: 'Nhập các hạng mục kiểm tra rồi xem kết quả đánh giá.',
    noPlan: 'Chưa có tiêu chuẩn kiểm tra nên không đánh giá tự động.',
    waiting: 'Chờ đánh giá',
    overall: 'Đánh giá tổng',
    defectItems: (count: number) => `(Hạng mục lỗi ${String(count)})`,
    reason: 'Lý do thay đổi đánh giá',
    reasonHint: 'Nhập lý do nếu xác nhận khác với đánh giá tự động.',
  },

  judgment: { ACCEPTED: 'Đạt', REJECTED: 'Không đạt', HELD: 'Giữ lại' },
  skipped: {
    band: 'Bỏ qua kiểm tra',
    notice: 'Bỏ qua theo thiết lập mặc định',
    requestNo: 'Số yêu cầu',
    detailTab: 'Chi tiết kiểm tra',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
  },

  requestStatus: {
    REQUESTED: 'Chờ',
    IN_PROGRESS: 'Đang làm',
    SKIPPED: 'Bỏ qua kiểm tra',
  },
  ok: 'OK',
  ng: 'NG',

  footer: {
    undo: 'Hoàn tác',
    redo: 'Làm lại',
    clear: 'Xóa trắng',
    submit: 'Gửi',
    submitting: 'Đang gửi…',
    submitted: 'Đã xác nhận kết quả kiểm tra.',
  },
  confirm: {
    title: (judgment: string): string => `Xác nhận là ${judgment}?`,
    note: 'Sau khi xác nhận, không thể thay đổi kết quả.',
    target: 'Đối tượng kiểm tra',
    lot: 'LOT',
    supplier: 'Nhà cung cấp',
    dimension: 'Kiểm tra kích thước',
    dimensionValue: (out: number, missing: number) =>
      `Ngoài quy cách ${String(out)} · Chưa nhập ${String(missing)}`,
    checksValue: (ng: number, missing: number) =>
      `NG ${String(ng)} · Chưa đánh giá ${String(missing)}`,
    ok: 'Không có vấn đề',
    check: 'Cần kiểm tra',
    back: 'Quay lại',
    action: (judgment: string) => `Xác nhận ${judgment}`,
  },
};
