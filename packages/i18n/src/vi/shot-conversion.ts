import type { ko } from '../ko';
import type { Translated } from './translated';

export const shotConversion: Translated<typeof ko.shotConversion> = {
  optionsTruncated:
    'Danh sách lựa chọn chỉ hiển thị một phần. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách lựa chọn. Chỉ hiển thị giá trị đang lưu.',
  enabled: {
    paneTitle: 'Sử dụng quy đổi',
    switchLabel: 'Quy đổi số nhát dập từ số lượng sản xuất',
    loading: 'Đang tải thiết lập sử dụng quy đổi',
    offNote: 'Tắt thì chỉ nhập số nhát dập bằng tay.',
    /** ⭐ 켤 때 반드시 함께 읽혀야 하는 문장이다 — 없으면 손 입력이 막힌 줄 안다. */
    stillManual:
      'Bật vẫn nhập tay được như cũ. Quy đổi là đường phụ; bật thì phần nhập kết quả công việc có thêm lựa chọn «Quy đổi từ số lượng sản xuất».',
    noRatioWarning:
      'Không có chính sách tỷ lệ nào nên quy đổi không chạy. Hãy thêm chính sách ở bên dưới.',
    noRatioTitle: 'Đã bật quy đổi nhưng không có tỷ lệ để dùng',
    notSetTitle: 'Chưa quyết định',
    notSet:
      'Chưa quyết định có dùng quy đổi hay không. Trước khi quyết định thì chỉ nhập số nhát dập bằng tay.',
    loadFailed: 'Không tải được thiết lập sử dụng quy đổi.',
  },
  board: {
    filterLabel: 'Điều kiện tra cứu',
    scopeLabel: 'Phạm vi',
    scopeAny: 'Tất cả',
    scopeAll: 'Toàn bộ phạm vi',
    listLabel: 'Chính sách tỷ lệ',
    columns: {
      status: 'Trạng thái',
      scope: 'Phạm vi',
      target: 'Đối tượng',
      ratio: 'Tỷ lệ',
      effectiveFrom: 'Bắt đầu hiệu lực',
      effectiveTo: 'Kết thúc hiệu lực',
    },
    status: {
      active: 'Đang áp dụng',
      planned: 'Dự kiến',
      ended: 'Đã kết thúc',
    },
    pick: (scope: string): string => `Chọn chính sách ${scope}`,
    enabledLabel: 'Sử dụng quy đổi',
    enabledUnset: 'Chưa quyết định',
    enabledNoRatio: 'Chưa có chính sách tỷ lệ',
    enabledLoadFailed: 'Không tải được',
    detailLabel: 'Chi tiết chính sách',
    detailEmptyTitle: 'Hãy chọn chính sách',
    detailEmptyDescription: 'Nhấn vào chính sách trong danh sách để xem chi tiết.',
    edit: 'Sửa',
    noEnd: 'Không có',
    calcTitle: 'Tính thử với tỷ lệ này',
    calcQuantity: 'Số lượng sản xuất',
    calcResult: (quantity: number, ratio: number, shots: number): string =>
      `${String(quantity)} × ${String(ratio)} = ${String(shots)} lần`,
    previewAction: 'Kiểm tra áp dụng',
    previewNeedsInput: 'Chọn công cụ, mặt hàng hoặc công đoạn để xem chính sách được áp dụng.',
  },
  ratioList: {
    paneTitle: 'Chính sách tỷ lệ',
    loading: 'Đang tải chính sách tỷ lệ',
    emptyTitle: 'Chưa có chính sách tỷ lệ nào được đăng ký',
    emptyDescription:
      'Thêm chính sách thì sẽ hiện ở đây. Không có chính sách thì quy đổi không chạy.',
    noMatchTitle: 'Không có chính sách nào hiệu lực vào ngày đó',
    noMatchDescription: 'Để trống ngày cơ sở thì xem được cả những chính sách đã kết thúc.',
    overlapNote:
      'Phạm vi chồng nhau thì cái hẹp hơn thắng — theo thứ tự mặt hàng · công đoạn · nhà máy · đơn vị kinh doanh.',
    listTruncated: (shown: number, total: number): string =>
      `Hiển thị ${String(shown)} trong tổng ${String(total)} mục. Hãy thu hẹp bằng ngày cơ sở.`,
    effectiveOnLabel: 'Ngày cơ sở',
    effectiveOnNote: 'Để trống thì xem cả chính sách đã kết thúc.',
    ended: 'Đã kết thúc',
  },
  scope: {
    all: 'Tất cả',
    itemId: 'Mặt hàng',
    processId: 'Công đoạn',
    plantId: 'Nhà máy',
    businessUnitId: 'Đơn vị kinh doanh',
    join: ' / ',
    entry: (axisLabel: string, valueLabel: string): string => `${axisLabel} ${valueLabel}`,
  },
  actions: {
    addPolicy: 'Thêm chính sách',
    addTarget: 'Chính sách',
  },
  form: {
    createTitle: 'Đăng ký chính sách tỷ lệ',
    editTitle: 'Sửa chính sách tỷ lệ',
    scopeLegend: 'Phạm vi áp dụng',
    scopeNote:
      'Trục không chọn nghĩa là tất cả. Chỉ định càng hẹp thì khi chồng nhau càng được áp dụng trước — theo thứ tự mặt hàng · công đoạn · nhà máy · đơn vị kinh doanh.',
    scopeAll: 'Tất cả',
    ratioPlaceholder: 'Ví dụ: 0.25',
    ratioNote:
      'Nhân số lượng sản xuất với số này để ra số nhát dập. Khuôn có 4 khoang thì là 0.25.',
    effectiveFrom: 'Ngày bắt đầu hiệu lực',
    effectiveTo: 'Ngày kết thúc hiệu lực',
    effectiveToNote: 'Để trống thì không có ngày kết thúc.',
    scopeFixed:
      'Phạm vi áp dụng được định khi đăng ký và không đổi được ở cửa sổ này. Muốn đổi phạm vi thì hãy kết thúc chính sách này rồi đăng ký mới.',
  },
  end: {
    action: 'Kết thúc chính sách',
    label: (scope: string): string => `Kết thúc chính sách ${scope}`,
    title: 'Kết thúc chính sách này?',
    target: (scope: string): string => `Kết thúc chính sách phạm vi ${scope}.`,
    dateLabel: 'Ngày kết thúc hiệu lực',
    notDeleted:
      'Đây không phải xóa mà là đặt ngày kết thúc hiệu lực. Chính sách và giá trị của nó vẫn còn, kết quả tính đến ngày kết thúc vẫn giữ nguyên như đã tính bằng tỷ lệ này.',
    afterNote:
      'Sau khi kết thúc thì chính sách phạm vi rộng hơn sẽ được áp dụng thay. Không còn chính sách nào thì quy đổi không chạy.',
    dateRequired: 'Hãy đặt ngày kết thúc hiệu lực.',
    dateBeforeStart: (from: string): string =>
      `Ngày kết thúc hiệu lực phải bằng hoặc sau ngày bắt đầu (${from}).`,
    alreadyEnded:
      'Chính sách này đã kết thúc. Muốn đổi kỳ hạn thì hãy sửa ngày kết thúc ở phần sửa.',
  },
  validation: {
    required: 'Mục bắt buộc.',
    ratioPositive:
      'Tỷ lệ phải lớn hơn 0. Bằng 0 thì số nhát dập luôn là 0 và bảo trì phòng ngừa sẽ không đến.',
    ratioNumber: 'Hãy nhập tỷ lệ bằng số.',
    ratioOverOne:
      'Tỷ lệ lớn hơn 1. Số nhát dập sẽ nhiều hơn số lượng, hãy xác nhận có đúng không. Vẫn lưu được như vậy.',
    periodOrder: 'Ngày kết thúc hiệu lực phải bằng hoặc sau ngày bắt đầu.',
  },
  preview: {
    paneTitle: 'Xem trước',
    toolLabel: 'Công cụ',
    itemLabel: 'Mặt hàng',
    processLabel: 'Công đoạn',
    quantityLabel: 'Số lượng sản xuất',
    quantityPlaceholder: 'Ví dụ: 500',
    toolPlaceholder: 'Hãy chọn công cụ',
    anyScope: 'Không chỉ định',
    loading: 'Đang xác nhận chính sách áp dụng',
    loadFailed: 'Không xác nhận được chính sách áp dụng.',
    appliedTitle: 'Chính sách áp dụng',
    matchedBy: (scopeLabel: string): string => `Khớp theo phạm vi ${scopeLabel}.`,
    matchedScope: {
      ITEM: 'Mặt hàng',
      PROCESS: 'Công đoạn',
      PLANT: 'Nhà máy',
      BUSINESS_UNIT: 'Đơn vị kinh doanh',
      ALL: 'Tất cả',
    },
    unresolvedTitle: 'Không có chính sách áp dụng — không quy đổi được',
    unresolved:
      'Không có chính sách tỷ lệ nào khớp tổ hợp này. Hãy thêm chính sách phạm vi rộng hơn, hoặc đăng ký chính sách khớp tổ hợp này.',
    ratioLabel: 'Tỷ lệ áp dụng',
    cavityLabel: 'Số khoang khuôn',
    cavitySource: 'Được định ở dữ liệu gốc công cụ.',
    cavityNeedsTool: 'Chọn công cụ thì sẽ hiện kèm số khoang khuôn.',
    shotLabel: 'Số nhát dập',
    shotCount: (shots: number): string => `${String(shots)} lần`,
    formula: (quantity: number, ratio: number, shots: number): string =>
      `${String(quantity)} × ${String(ratio)} = ${String(shots)}`,
    cavityNote: (cavityCount: number): string =>
      `Công cụ này mỗi lần ra ${String(cavityCount)} cái.`,
    cavityMismatch: (cavityCount: number, expected: string): string =>
      `Có ${String(cavityCount)} khoang khuôn thì tỷ lệ phải là ${expected}. Khác với tỷ lệ đang áp dụng.`,
    needsQuantity: 'Nhập số lượng sản xuất thì sẽ tính và hiện số nhát dập.',
    quantityNumber: 'Hãy nhập số lượng sản xuất là số lớn hơn 0.',
  },
  fields: {
    scope: 'Phạm vi',
    ratio: 'Tỷ lệ',
    period: 'Kỳ hiệu lực',
    formula: 'Công thức',
    notRecorded: 'Không có ghi nhận',
  },
  formula: (ratio: number): string => `Số lượng × ${String(ratio)}`,
  period: {
    open: (from: string): string => `${from} ~`,
    closed: (from: string, to: string): string => `${from} ~ ${to}`,
  },
};
