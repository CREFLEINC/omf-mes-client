import type { ko } from '../ko';
import type { Translated } from './translated';

export const approvalRoute: Translated<typeof ko.approvalRoute> = {
  panes: {
    basicInfo: 'Thông tin cơ bản luồng phê duyệt',
    list: 'Danh sách luồng phê duyệt',
    detail: 'Luồng đã chọn',
    create: 'Đăng ký luồng phê duyệt',
    addTarget: 'Luồng phê duyệt',
    steps: 'Bước phê duyệt',
  },
  fields: {
    approvalTypeCode: 'Loại phê duyệt',
    businessUnit: 'Đơn vị kinh doanh',
    minValue: 'Cận dưới khoảng giá trị',
    maxValue: 'Cận trên khoảng giá trị',
    minValuePlaceholder: 'Nhập giá trị cận dưới',
    maxValuePlaceholder: 'Nhập giá trị cận trên',
    status: 'Dùng',
    stepCount: 'Bước',
    inProgressCount: 'Đang xử lý',
    stepNo: 'Thứ tự',
    approver: 'Người phê duyệt',
    approverStatus: 'Trạng thái',
    stepRowActions: 'Quản lý',
    approverSelect: 'Người phê duyệt',
    approverPlaceholder: 'Hãy chọn người phê duyệt',
    approvalTypePlaceholder: 'Hãy chọn loại phê duyệt',
    valueRange: 'Khoảng số lượng',
    q: 'Tìm loại phê duyệt',
  },
  actions: {
    goFirstPage: 'Về trang đầu',
    create: 'Luồng phê duyệt mới',
    addTarget: 'Luồng phê duyệt',
    submitCreate: 'Đăng ký',
    discardChanges: 'Hủy',
    activate: 'Dùng lại',
    openExisting: 'Xem luồng phê duyệt đã có',
    keepEditing: 'Tiếp tục chỉnh sửa',
    discardDraft: 'Rời đi không lưu',
    selectRow: (approvalTypeCode: string, businessUnitLabel: string): string =>
      `Chọn ${approvalTypeCode} · ${businessUnitLabel}`,
    addStep: 'Thêm bước',
    confirmAddStep: 'Thêm',
    removeStep: (stepNo: number): string => `Xóa bước thứ ${String(stepNo)}`,
    moveUp: 'Di chuyển lên',
    moveDown: 'Di chuyển xuống',
    saveRoute: 'Lưu thông tin cơ bản',
    saveSteps: 'Lưu bước phê duyệt',
  },
  loading: {
    list: 'Đang tải danh sách luồng phê duyệt',
    detail: 'Đang tải chi tiết luồng phê duyệt',
    steps: 'Đang tải bước phê duyệt',
  },
  filters: {
    all: 'Tất cả',
    approvalTypeSelect: 'Chọn loại phê duyệt',
    businessUnitSelect: 'Chọn đơn vị kinh doanh',
    qPlaceholder: 'Nhập loại phê duyệt',
    lookupTruncated:
      'Lựa chọn chỉ hiện một phần ở đầu. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
    lookupFailed: 'Không tải được lựa chọn.',
  },
  pageNav: {
    label: 'Chuyển trang',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / tổng ${String(total)} mục`,
    totalOnly: (total: number): string => `Tổng ${String(total)} mục`,
  },
  empty: {
    noResultTitle: 'Không có luồng phê duyệt khớp điều kiện',
    noResultDescription: 'Hãy bớt điều kiện hoặc chọn «Tất cả» ở hàng trên rồi tra cứu lại.',
    beyondLastTitle: 'Trang này không có kết quả',
    beyondLastDescription: 'Hãy về trang đầu.',
    noSelectionTitle: 'Hãy chọn luồng phê duyệt.',
    noSelectionDescription: 'Nội dung và các bước phê duyệt của luồng đã chọn sẽ hiển thị.',
    notFoundTitle: 'Không tìm thấy luồng phê duyệt đã chọn',
    notFoundDescription: 'Đã bị xóa hoặc số trên địa chỉ sai. Hãy chọn lại từ danh sách bên trái.',
    noStepsTitle: 'Luồng phê duyệt này không có bước phê duyệt nào',
    noStepsDescription:
      'Không có bước thì yêu cầu trình của loại này sẽ bị từ chối. Thêm ít nhất một bước là mở lại.',
  },

  values: {
    unknown: 'Không rõ',
    referenceLoading: 'Đang tải tên',
    referenceFailed: 'Không tải được tên',
    inactiveSuffix: ' (ngừng dùng)',
    allBusinessUnits: 'Chung mọi đơn vị kinh doanh',
    allBusinessUnitsOption: 'Tất cả đơn vị kinh doanh',
    active: 'Đang dùng',
    inactive: 'Không dùng',
    stepCountOf: (count: number): string => `Tổng ${String(count)} bước`,
    noSteps: 'Không có bước',
    approverUnknown: 'Không xác nhận được thông tin người phê duyệt',
  },
  notes: {
    valueRangeUnused: 'Không dùng khoảng giá trị này để chọn luồng phê duyệt.',
    inProgressSome: (count: number): string =>
      `${String(count)} yêu cầu đang xử lý sẽ tiếp tục theo luồng phê duyệt hiện tại. Để áp dụng luồng phê duyệt đã thay đổi, hãy từ chối yêu cầu đó rồi trình lại.`,
    inProgressNone: 'Không có yêu cầu nào đang xử lý.',
    stepAdded: 'Đã thêm.',
    approverInactiveWarning: 'Người phê duyệt này đang ngừng sử dụng — phê duyệt sẽ dừng lại.',
    approverDuplicateWarning: 'Cùng người phê duyệt này còn ở bước khác nữa. Vẫn lưu như vậy được.',
    approverListTruncated:
      'Lựa chọn người phê duyệt chỉ hiện một phần ở đầu. Không thấy người cần tìm thì hãy báo người phụ trách.',
    approverListFailed: 'Không tải được lựa chọn người phê duyệt.',
    approvalTypeFixed: 'Để dùng loại phê duyệt khác, hãy đăng ký luồng phê duyệt mới.',
    valueRangeEmpty: 'Để trống cả cận dưới và cận trên thì áp dụng cho toàn bộ khoảng.',
    duplicateUnknown:
      'Chưa xác nhận được có luồng phê duyệt nào đang dùng cùng loại phê duyệt · đơn vị kinh doanh hay không. Vẫn lưu được và máy chủ sẽ kiểm tra lại.',
    duplicateUnknownCreate: 'Sẽ kiểm tra trùng lặp lại khi đăng ký.',
    networkUnconfirmed:
      'Không xác nhận được yêu cầu đã tới nơi hay chưa. Trước khi lưu lại hãy bấm «Tìm» để xem kết quả.',
  },
  validation: {
    approvalTypeRequired: 'Hãy chọn loại phê duyệt.',
    valueNotNumber: 'Chỉ nhập được số.',
    maxLessThanMin: 'Cận trên phải lớn hơn hoặc bằng cận dưới.',
  },
  actionReasons: {
    createPendingCode:
      'Đăng ký: Không tải được danh sách loại phê duyệt nên không tạo được luồng mới. Luồng đã có thì vẫn sửa, tắt và bật lại được.',
    createNoType: 'Đăng ký: Chọn loại phê duyệt thì đăng ký được.',
    saveNoChanges: 'Lưu: Không có nội dung nào đã sửa. Đổi giá trị thì lưu được.',
    duplicateActive:
      'Đã có luồng phê duyệt đang dùng với cùng loại phê duyệt · đơn vị kinh doanh. Hãy sửa luồng đã có.',
    activateNoSteps:
      'Dùng lại: Không có bước phê duyệt nào. Hãy thêm ít nhất một bước rồi dùng lại.',
    activateDuplicate:
      'Dùng lại: Đã có luồng phê duyệt đang dùng với cùng loại phê duyệt · đơn vị kinh doanh. Hãy ngừng luồng đó trước.',
    stepSaveFormDirty:
      'Lưu bước phê duyệt: Luồng phê duyệt còn thay đổi chưa lưu. Hãy lưu hoặc hủy trước.',
    stepSaveNoSteps: 'Lưu bước phê duyệt: Không có bước nào. Thêm ít nhất một bước thì lưu được.',
    stepSaveApproverMissing:
      'Lưu bước phê duyệt: Có bước không xác nhận được người phê duyệt. Hãy xóa bước đó rồi thêm lại.',
    stepSaveNoChanges: 'Lưu bước phê duyệt: Không có nội dung nào đã sửa.',
    stepAddNoApprover: 'Thêm bước: Hãy chọn người phê duyệt.',
    stepRemoveLast:
      'Xóa: Không xóa được bước cuối cùng. Không có bước thì yêu cầu trình của loại này sẽ bị từ chối.',
  },
  dialog: {
    deactivateTitle: 'Ngừng sử dụng luồng phê duyệt',
    deactivateCaption: 'Đối tượng ngừng sử dụng',
    deactivateQuestion: 'Ngừng sử dụng luồng phê duyệt này chứ?',
    targetMeta: (count: number): string => `Bước phê duyệt: ${String(count)}`,
    deactivateBlocks: (approvalTypeCode: string): string =>
      `Ngừng thì yêu cầu trình của loại «${approvalTypeCode}» sẽ bị từ chối.`,
    deactivateInProgress: (count: number): string =>
      `${String(count)} yêu cầu đang xử lý vẫn chạy tiếp như cũ.`,
    deactivateInProgressNone: 'Hiện không có yêu cầu nào đang xử lý.',
    deactivateReversible: 'Sau này có thể hoàn lại bằng «Dùng lại».',
    activateTitle: 'Dùng lại luồng phê duyệt',
    activateCaption: 'Đối tượng dùng lại',
    activateQuestion: 'Dùng lại luồng phê duyệt này chứ?',
    activateOpens: (approvalTypeCode: string): string =>
      `Yêu cầu trình của loại «${approvalTypeCode}» sẽ mở lại.`,
    activateStepCount: (count: number): string => `Có ${String(count)} bước phê duyệt.`,
    discardTitle: 'Thay đổi chưa lưu',
    discardBody: 'Nếu rời đi mà không lưu, các thay đổi sẽ bị mất.',
  },
};
