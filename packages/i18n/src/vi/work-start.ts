import type { ko } from '../ko';
import { named } from '../named';
import type { Translated } from './translated';

export const workStart: Translated<typeof ko.workStart> = {
  title: 'Danh sách lệnh sản xuất',

  worker: {
    title: 'Người làm',
    fieldLabel: 'Mã nhân viên',
    keypadLabel: 'Bàn phím số nhập mã nhân viên',
    backspace: 'Xóa một ký tự',
    clear: 'Xóa hết',
    confirm: 'Xác nhận',
    cancel: 'Hủy',
    checking: 'Đang kiểm tra',
    empty: 'Chưa nhập mã nhân viên.',
    emptyHint: 'Cần nhập mã nhân viên để chọn lệnh sản xuất.',
    open: 'Nhập mã nhân viên',
    dialogTitle: 'Nhập mã nhân viên',

    unknown: 'Mã nhân viên chưa được đăng ký ở nhà máy này. Vui lòng nhập lại mã nhân viên.',
    inactive: 'Mã nhân viên này không còn làm việc. Vui lòng nhập lại mã nhân viên.',
    lookupFailed: 'Không xác nhận được mã nhân viên. Vui lòng thử lại.',
    retry: 'Thử lại',
  },

  coWorkers: {
    title: 'Người làm',
    count: (count: number, max: number): string => `${String(count)}/${String(max)}`,
    main: 'Chính',
    sub: 'Phụ',
    name: (workerName: string, workerNo: string): string => named(workerName, workerNo),
    add: '+ Người phụ',
    remove: (name: string): string => `Bỏ ${name}`,
    dialogTitle: 'Thêm người phụ',
    cancel: 'Hủy',
    confirm: 'Thêm',
    duplicate: 'Người này đã có trong danh sách.',
    otherPlant: 'Không thể thêm người của nhà máy khác.',
    failed: 'Không thay đổi được người làm. Vui lòng thử lại.',
    loadFailed: 'Không tải được danh sách người làm. Vui lòng chọn lại lệnh sản xuất.',
    unknown: 'Chưa đăng ký tên',
    added: (workerNo: string): string => `Đã thêm người phụ ${workerNo}.`,
  },

  list: {
    title: 'Lệnh sản xuất',
    equipmentLabel: 'Thiết bị',
    defaultOption: (equipment: string): string => `Thiết bị mặc định: ${equipment}`,
    allOption: 'Tất cả thiết bị',
    resetToDefault: 'Về thiết bị mặc định',
    scopeEquipmentUnknown: 'Thiết bị của máy trạm',

    select: (workOrderNo: string): string => `Chọn ${workOrderNo}`,
    caption: 'Lệnh sản xuất có thể thực hiện',

    status: {
      released: 'Chờ',
      inProgress: 'Đang làm',
      suspended: 'Tạm dừng',
    },
    emergencyBadge: 'Khẩn',
    reworkBadge: 'Làm lại',
    unassignedEquipmentBadge: 'Chưa gán thiết bị',
    shiftMismatchBadge: 'Xem giờ',

    goodLabel: 'Thực tế',
    orderLabel: 'Lệnh',
    plannedStart: 'Bắt đầu KH',
    progress: (good: string, order: string, uom: string | null): string =>
      `${good} / ${order}${uom === null ? '' : ` ${uom}`}`,

    empty: (equipment: string): string => `Không có lệnh sản xuất nào phát hành cho ${equipment}.`,
    emptyHint: 'Chọn «Tất cả thiết bị» ở mục Thiết bị để xem lệnh của thiết bị khác.',
    emptyOther: (equipment: string): string =>
      `Không có lệnh sản xuất nào phát hành cho ${equipment}.`,
    emptyAll: 'Không có lệnh sản xuất nào có thể thực hiện.',
    loading: 'Đang tải lệnh sản xuất.',
    loadError: 'Không tải được lệnh sản xuất. Vui lòng thử lại.',
    retry: 'Thử lại',

    kindLabel: 'Xem lệnh sản xuất',
    kindAll: 'Tất cả',
    kindEmergency: 'Khẩn',
    emergencyScope: 'Lệnh khẩn của mọi thiết bị.',
    emergencyEmpty: 'Không có lệnh sản xuất khẩn.',
    emergencyEmptyHint:
      'Lệnh sản xuất khẩn được phát hành tại «Phát hành lệnh khẩn» trên Web quản trị.',

    equipmentUnknown:
      'Không xác nhận được thiết bị của máy trạm này. Chọn «Tất cả thiết bị» ở mục Thiết bị để tiếp tục.',
  },

  side: {
    title: 'Xác nhận công việc',
  },

  selection: {
    title: 'Lệnh sản xuất đã chọn',
    workOrder: 'Lệnh sản xuất',
    remaining: 'Còn lại',
    process: 'Công đoạn',
    plannedStart: 'Bắt đầu theo kế hoạch',
    equipment: 'Thiết bị',
    emptyTitle: 'Hãy chọn lệnh sản xuất',
    emptyHint: 'Chạm vào lệnh muốn bắt đầu ở danh sách bên trái.',
    terminalEquipment: 'Thiết bị máy trạm',
    assignedEquipment: 'Thiết bị theo lệnh',
    releasedAt: 'Phát hành',
    bypassTitle: 'Chưa phân bổ · Bỏ qua kiểm soát kiểm tra định kỳ',
    bypassTitleAssigned: 'Bỏ qua kiểm soát kiểm tra định kỳ',
    bypassBody: 'Lệnh sản xuất khẩn tiến hành không cần phân bổ và kiểm tra định kỳ trước khi làm.',

    otherEquipment: (equipment: string): string =>
      `Thiết bị theo kế hoạch của lệnh này là ${equipment}. Vẫn có thể bắt đầu trên thiết bị này.`,
    shiftMismatch: (shift: string, range: string): string =>
      `Giờ kế hoạch không khớp với giờ ca ${shift} (${range}). Hãy kiểm tra giờ làm việc.`,
  },

  actions: {
    start: 'Bắt đầu sản xuất',
    resume: 'Tiếp tục lại',
    restart: 'Bắt đầu lại công việc',
    checking: 'Đang kiểm tra',
    starting: 'Đang bắt đầu',
    continueToSession: 'Tiếp tục công việc',
    reworkResult: 'Đăng ký kết quả làm lại',
    cancelStart: 'Hủy bắt đầu',
    cancellingStart: 'Đang hủy',
  },

  previousWorkOrder: {
    title: (workOrderNo: string): string => `Đóng lệnh trước ${workOrderNo}`,
    lead: 'Hãy đóng lệnh sản xuất trước. Đóng xong, công việc đã chọn sẽ bắt đầu.',
    confirm: 'Đóng và bắt đầu',
    startAnyway: 'Bắt đầu mà không đóng',
    closed: (workOrderNo: string): string => `Đã đóng lệnh sản xuất ${workOrderNo}.`,
    openTitle: 'Kiểm tra lệnh trước',
    notAllowed: (workOrderNo: string): string =>
      `Lệnh trước ${workOrderNo} của cùng thiết bị chưa được đóng. Máy này không đóng được, hãy báo cho quản lý.`,
    pendingResults: (workOrderNo: string): string =>
      `Lệnh trước ${workOrderNo} còn kết quả chưa gửi nên chưa đóng được. Hãy mở lệnh đó, gửi kết quả rồi đóng.`,
  },

  shiftWarning: {
    title: 'Kiểm tra giờ kế hoạch',
    question: 'Vẫn bắt đầu công việc?',
    confirm: 'Bắt đầu sản xuất',
  },

  scopeWarning: {
    titleEquipment: 'Kiểm tra thiết bị kế hoạch',
    titleLine: 'Kiểm tra dây chuyền sản xuất',
    otherEquipment: (equipment: string): string => `Thiết bị theo kế hoạch là ${equipment}.`,
    otherEquipmentUnnamed: 'Lệnh này được lên kế hoạch cho thiết bị khác.',
    otherLine: 'Lệnh này được lên kế hoạch cho dây chuyền sản xuất khác.',
    question: (equipment: string): string =>
      `Bắt đầu công việc trên thiết bị ${equipment} của máy trạm này?`,
    questionHere: 'Bắt đầu công việc trên máy trạm này?',
    confirm: 'Bắt đầu sản xuất',
  },

  cancelStart: {
    title: 'Hủy bắt đầu sản xuất',
    body: (workOrderNo: string): string =>
      `Đưa ${workOrderNo} về trạng thái chưa bắt đầu. Vật tư đã đưa vào cũng bị hủy theo. Nếu đã có ghi nhận như sản lượng hoặc lỗi thì không hủy được.`,
    confirm: 'Hủy bắt đầu',
  },

  remaining: {
    worker: 'Vui lòng nhập mã nhân viên',
    select: 'Vui lòng chọn lệnh sản xuất',
    ready: 'Có thể bắt đầu công việc',
    resume: 'Có thể tiếp tục lại công việc đã tạm dừng',
    continue: 'Có thể làm tiếp công việc đang thực hiện',
    restart: 'Có thể bắt đầu lại công việc đã tạm dừng bằng phiên mới',
  },

  blocked: {
    unidentified:
      'Không xác nhận được máy trạm nên không thể tiếp tục. Vui lòng hoàn tất đăng ký máy rồi mở lại',
    processNone:
      'Máy trạm chưa được gán công đoạn nên không thể tiếp tục. Vui lòng yêu cầu quản trị viên ánh xạ công đoạn cho máy trạm',
    processMultiple:
      'Máy trạm có nhiều công đoạn nên không xác nhận được quyền bắt đầu sản xuất. Vui lòng liên hệ quản trị viên',
    checking: 'Đang kiểm tra quyền của máy trạm',
    denied:
      'Máy trạm chưa có quyền bắt đầu công việc của công đoạn này nên không thể tiếp tục. Vui lòng yêu cầu quản trị viên ánh xạ công đoạn cho máy trạm',
    deniedProcess: (processName: string): string =>
      `Máy trạm chưa có quyền bắt đầu công việc ${processName} nên không thể tiếp tục. Vui lòng yêu cầu quản trị viên ánh xạ công đoạn cho máy trạm`,
    notStartedElsewhere:
      'Lệnh sản xuất chưa bắt đầu. Sau khi bắt đầu ở máy trạm có quyền bắt đầu công việc, máy trạm này có thể làm tiếp',
    heldElsewhere:
      'Lệnh sản xuất đang tạm dừng. Sau khi tiếp tục lại ở máy trạm có quyền bắt đầu công việc, máy trạm này có thể làm tiếp',
    unavailable: 'Không xác nhận được quyền của máy trạm. Vui lòng bấm Kiểm tra lại',
    retry: 'Kiểm tra lại',

    offline: 'Mất kết nối nên không bắt đầu được. Khi kết nối lại, danh sách sẽ được tải lại',
  },

  closing: {
    fulfilled:
      'Lệnh sản xuất này đã hoàn tất đăng ký sản lượng. Vui lòng kết thúc lệnh trên Web quản trị.',
    fulfilledWithOpenSession:
      'Đã hoàn tất đăng ký sản lượng nhưng vẫn còn công việc đang làm. Vui lòng hoàn tất công việc đang làm rồi kết thúc lệnh sản xuất trên Web quản trị.',
    fulfilledHere: (screen: string): string =>
      `Lệnh sản xuất này đã hoàn tất đăng ký sản lượng. Vui lòng kết thúc lệnh tại màn hình ${screen}.`,
    fulfilledHereWithOpenSession: (screen: string): string =>
      `Đã hoàn tất đăng ký sản lượng nhưng vẫn còn công việc đang làm. Vui lòng hoàn tất công việc đang làm rồi kết thúc lệnh sản xuất tại màn hình ${screen}.`,
  },

  resume: {
    sessionNotFound:
      'Không tìm thấy bản ghi công việc đã tạm dừng nên không thể tiếp tục lại. Vui lòng liên hệ quản trị viên',
    sessionLookupFailed: 'Không xác nhận được công việc đang làm. Vui lòng chọn lại lệnh sản xuất',
    checking: 'Đang kiểm tra công việc đang làm',
  },

  result: {
    started: (workOrderNo: string): string => `Đã bắt đầu sản xuất ${workOrderNo}.`,
    resumed: (workOrderNo: string): string => `Đã tiếp tục lại ${workOrderNo}.`,
    restarted: (workOrderNo: string): string => `Đã bắt đầu lại ${workOrderNo}.`,
    conflict: 'Trạng thái lệnh sản xuất đã thay đổi. Đang tải lại danh sách.',
    notOpened:
      'Kết quả kiểm tra đã được ghi nhận nhưng công việc chưa bắt đầu. Vui lòng bấm lại Bắt đầu sản xuất.',
    startFailed: 'Không bắt đầu được công việc. Vui lòng kiểm tra kết nối rồi bấm lại.',
    resumeFailed: 'Không tiếp tục lại được công việc. Vui lòng kiểm tra kết nối rồi bấm lại.',
    startCancelled: (workOrderNo: string): string => `Đã hủy bắt đầu ${workOrderNo}.`,
    cancelStartFailed: 'Không hủy bắt đầu được công việc.',
  },
};
