import type { ko } from '../ko';
import type { Translated } from './translated';

/** W-02-11 tình trạng yêu cầu xuất kho (003). Tên màn hình trùng với tên tab. */
export const materialIssueStatus: Translated<typeof ko.materialIssueStatus> = {
  title: 'Xuất kho sản xuất',
  breadcrumb: { root: 'Mua hàng / Quản lý vật tư', parent: 'Quản lý xuất kho' },
  today: (date: string): string => `Hôm nay ${date}`,
  /** 목록 상자 제목(입고 관리 「구매발주 목록」과 같은 자리). */
  listTitle: 'Danh sách yêu cầu xuất kho sản xuất',
  add: 'Yêu cầu xuất kho',
  noSelection: {
    title: 'Hãy chọn yêu cầu xuất kho',
    description:
      'Hãy chọn một yêu cầu trong danh sách hoặc tạo yêu cầu mới bằng «+ Yêu cầu xuất kho».',
  },
  filters: {
    label: 'Điều kiện tra cứu',
    plant: 'Nhà máy',
    issueWorkDate: 'Ngày dự kiến xuất kho',
    issueCompletedDate: 'Ngày hoàn tất xuất kho',
    productionDateFrom: 'Từ ngày sản xuất',
    productionDateTo: 'Đến ngày sản xuất',
    workOrder: 'W/O',
    workOrderPlaceholder: 'Số W/O',
    datePlaceholder: 'Chọn ngày',
    sourceWarehouse: 'Kho sản xuất xuất đi',
    all: 'Tất cả',
    status: 'Trạng thái',
    hasShortage: 'Chỉ yêu cầu có thiếu',
    releaseFailed: 'Chỉ phát hành lỗi',
    groupByPlan: 'Nhóm theo kế hoạch',
    chipPlant: (name: string): string => `Nhà máy: ${name}`,
    chipSourceWarehouse: (name: string): string => `Kho sản xuất xuất đi: ${name}`,
    search: 'Tra cứu',
    reset: 'Đặt lại',
  },
  columns: {
    requestNo: 'Số yêu cầu',
    workOrder: 'W/O',
    productionDate: 'Ngày sản xuất',
    issueWorkDate: 'Ngày dự kiến xuất kho',
    issueCompletedDate: 'Ngày hoàn tất xuất kho',
    sourceWarehouse: 'Kho sản xuất xuất đi',
    destination: 'Nơi nhận (hiện trường sản xuất)',
    lineCount: 'Số mặt hàng',
    status: 'Trạng thái',
    shortage: 'Thiếu',
  },
  sort: {
    issueWorkDate: {
      toDesc: 'Sắp xếp ngày xuất dự kiến giảm dần',
      toAsc: 'Sắp xếp ngày xuất dự kiến tăng dần',
      toNone: 'Bỏ sắp xếp ngày xuất dự kiến',
    },
    issueCompletedDate: {
      toDesc: 'Sắp xếp ngày hoàn tất xuất kho giảm dần',
      toAsc: 'Sắp xếp ngày hoàn tất xuất kho tăng dần',
      toNone: 'Bỏ sắp xếp ngày hoàn tất xuất kho',
    },
  },
  status: {
    WAITING: 'Chờ',
    RELEASED: 'Đã phát hành',
    IN_PROGRESS: 'Đang thực hiện',
    DONE: 'Hoàn thành',
    CANCELLED: 'Đã hủy',
  },
  closeReasons: {
    WO_CANCELLED: 'Hủy W/O',
    WO_CLOSED: 'Đóng W/O',
  },
  statusWithReason: (status: string, reason: string): string => `${status}, ${reason}`,
  releaseFailed: 'Phát hành lỗi',
  shortageChip: (qty: string): string => `Thiếu ${qty}`,
  planGroup: {
    title: (planNo: string): string => `Kế hoạch sản xuất ${planNo}`,
    none: 'Không có kế hoạch sản xuất',
    meta: (count: number, shortCount: number): string =>
      shortCount > 0
        ? `${String(count)} phiếu yêu cầu, ${String(shortCount)} phiếu thiếu`
        : `${String(count)} phiếu yêu cầu`,
  },
  pager: {
    total: (count: number): string => `Tổng ${String(count)}`,
    previous: 'Trước',
    next: 'Sau',
  },
  empty: {
    title: 'Không có yêu cầu xuất kho phù hợp điều kiện',
    description: 'Hãy nới điều kiện tra cứu hoặc đặt lại rồi tra cứu lại.',
    noPlant: 'Không có nhà máy để tra cứu.',
  },
  detail: {
    label: 'Chi tiết yêu cầu xuất kho',
    close: 'Đóng',
    headLabel: 'Thông tin yêu cầu',
    planLabel: 'Kế hoạch sản xuất',
    releaseFailed: (text: string): string =>
      `Không phát hành được. Nguyên nhân: ${text} Khi khắc phục nguyên nhân, hệ thống sẽ tự phát hành lại.`,
    locked:
      'Kho đã bắt đầu lấy vật tư nên không thể đổi ngày xuất kho, kho sản xuất xuất đi, nơi nhận và cũng không thể hủy yêu cầu. Chỉ đổi được số lượng yêu cầu, không nhỏ hơn số đã xuất.',
    legacy: 'Yêu cầu tạo theo cách cũ nên không sửa được.',
    cancelled: 'Yêu cầu đã hủy nên không sửa được.',
    closed: (reason: string, picked: string): string =>
      picked === ''
        ? `Do ${reason}, phần chưa xuất sẽ không xuất nữa.`
        : `Do ${reason}, phần chưa xuất sẽ không xuất nữa. Vật tư đã lấy (${picked}) vẫn giữ nguyên.`,
    issueWorkDate: 'Ngày xuất kho',
    changeDate: 'Đổi',
    sourceWarehouse: 'Kho sản xuất xuất đi',
    destination: 'Nơi nhận',
    hints: {
      WAITING: 'Tự động phát hành lúc 0 giờ ngày xuất kho',
      RELEASED: 'Lùi sang ngày mai trở đi thì trở về trạng thái «Chờ»',
    },
    lines: {
      label: 'Mặt hàng yêu cầu',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      location: 'Vị trí',
      requested: 'Yêu cầu',
      picked: 'Đã lấy',
      issued: 'Đã xuất',
      outstanding: 'Chưa xuất',
      incoming: 'Đang chuyển đến',
      transferredIn: 'Nhận chuyển',
      shortage: 'Thiếu',
      qtyLabel: (item: string): string => `Số lượng yêu cầu ${item}`,
      belowIssued: (item: string, issued: string): string =>
        `Số lượng yêu cầu ${item} không được nhỏ hơn số đã xuất (${issued}).`,
    },
    wholeLot: {
      chip: 'Nguyên LOT',
      planned: 'Dự kiến xuất',
      issued: 'Xuất',
      excess: 'Vượt',
      lotRowLabel: (lotNo: string): string => `LOT ${lotNo}`,
      outside: 'Ngoài LOT đề xuất',
      recommended: 'Đề xuất',
      issuedChip: 'Đã xuất',
      pickedChip: 'Đã lấy',
      locked:
        'Kho đã bắt đầu lấy LOT nên không đổi được số lượng. Hủy hết các LOT đã lấy trên PDA thì đổi được.',
      saveLocked:
        'Trong lúc đó kho đã lấy LOT nên không đổi được số lượng. Hãy hủy hết các LOT đã lấy trên PDA rồi đổi lại.',
      completionTitle: { PICKED: 'Xuất có lấy hàng', UNPICKED: 'Hoàn tất không lấy hàng' },
      completionAction: { PICKED: 'Hoàn tất', UNPICKED: 'Đã kiểm tra' },
      completionWorker: (name: string, device: string): string =>
        device === '' ? `Công nhân ${name}` : `Công nhân ${name} (${device})`,
      excessPlanned: (qty: string): string =>
        `Xuất nguyên LOT nên dự kiến xuất nhiều hơn yêu cầu ${qty}.`,
      excessIssued: (qty: string): string =>
        `Xuất nguyên LOT nên đã xuất nhiều hơn yêu cầu ${qty}.`,
    },
    history: 'Lịch sử',
    itemsTab: 'Vật tư yêu cầu',
    historyTab: (count: string): string => (count === '' ? 'Lịch sử' : `Lịch sử ${count}`),
    historyHead: { at: 'Thời gian', actor: 'Người thực hiện', kind: 'Loại', content: 'Nội dung' },
    eventKinds: {
      CREATED: 'Tạo',
      RELEASED: 'Phát hành',
      RELEASE_FAILED: 'Phát hành thất bại',
      REVERTED_TO_WAITING: 'Trả về chờ',
      ISSUE_DATE_CHANGED: 'Đổi ngày xuất kho',
      SOURCE_CHANGED: 'Đổi kho sản xuất xuất phát',
      DESTINATION_CHANGED: 'Đổi nơi nhận',
      QTY_CHANGED: 'Đổi số lượng yêu cầu',
      CANCELLED: 'Hủy',
      CLOSED: 'Đóng phần chưa xuất',
      PLANNED_OVERRIDE: 'Lấy phần dự kiến',
    },
    revertedDetail: 'Đóng lệnh picking',
    overrideDetail: (reason: string): string => `Phần dự kiến của W/O khác, lý do ${reason}`,
    overrideDetailNoReason: 'Phần dự kiến của W/O khác',
    shortageDetail: (before: string, after: string): string => `Thiếu ${before} → ${after}`,
    historyFailed: 'Không tải được lịch sử.',
    loadFailed: 'Không tải được yêu cầu xuất kho.',
    notFound: 'Không tìm thấy yêu cầu xuất kho này. Hãy chọn lại từ danh sách.',
    noHistory: 'Không có lịch sử.',
    systemActor: 'Phát hành tự động',
    cancel: 'Hủy yêu cầu',
    revert: 'Hoàn tác',
    save: 'Lưu',
  },
  dateDialog: {
    title: 'Đổi ngày xuất kho',
    current: (requestNo: string, date: string): string => `${requestNo}, hiện tại ${date}`,
    field: 'Ngày xuất kho mới',
    pickFirst: 'Hãy chọn ngày.',
    releaseNow:
      'Là hôm nay hoặc ngày đã qua nên lưu sẽ phát hành ngay. Người phụ trách kho sẽ nhận chỉ thị lấy hàng và thông báo.',
    backToWaiting: (date: string): string =>
      `Lùi sang ${date} thì trở về trạng thái «Chờ». Chỉ thị lấy hàng đã gửi cũng bị hủy và biến khỏi danh sách công việc của kho.`,
    scheduled: (date: string): string => `Tự động phát hành lúc 0 giờ ngày ${date}.`,
    cancel: 'Hủy',
    submit: 'Đổi',
  },
  holidayDialog: {
    title: 'Là ngày nghỉ',
    body: (date: string): string =>
      `Ngày đã chọn (${date}) là ngày nghỉ của nhà máy này. Vẫn lấy ngày này làm ngày xuất kho?`,
    note: 'Phát hành lúc 0 giờ ngày đó và gửi thông báo công việc cho người phụ trách kho sản xuất.',
    back: 'Chọn lại ngày',
    submit: 'Vẫn đổi',
  },
  cancelDialog: {
    title: (requestNo: string): string => `Hủy yêu cầu ${requestNo}?`,
    released:
      'Yêu cầu đã phát hành. Hủy thì chỉ thị lấy hàng đã gửi cho kho cũng bị hủy và số lượng dự kiến xuất đã giữ được giải phóng. Yêu cầu đã hủy không thể khôi phục.',
    waiting:
      'Hủy thì số lượng dự kiến xuất đã giữ được giải phóng. Yêu cầu đã hủy không thể khôi phục.',
    reason: 'Lý do hủy',
    reasonPlaceholder: 'Ví dụ: đổi kế hoạch',
    close: 'Đóng',
    submit: 'Hủy yêu cầu',
  },
  autoRelease: {
    label: 'Phát hành tự động 0 giờ',
    info: 'Khi bật, mỗi ngày lúc 0 giờ phát hành các yêu cầu 「Chờ」 đã đến ngày xuất kho. Khi tắt, yêu cầu vẫn ở 「Chờ」 dù đã đến ngày xuất kho.',
    on: 'Bật',
    off: 'Tắt',
    fromTomorrow: 'Từ ngày mai',
    serverOff: 'Máy chủ đang tắt',
    switchLabel: (plant: string): string => `Phát hành tự động 0 giờ ${plant}`,
    changed: (when: string, name: string | null): string =>
      name === null ? when : `${when} ${name}`,
    onTitle: (plant: string): string => `Bật phát hành tự động 0 giờ ${plant}`,
    onLead:
      'Khi bật, mỗi ngày lúc 0 giờ phát hành các yêu cầu 「Chờ」 đã đến ngày xuất kho và gửi chỉ thị lấy hàng cho kho.',
    overdue: (count: number): string =>
      `Có ${String(count)} yêu cầu 「Chờ」 có ngày xuất kho là hôm nay hoặc đã qua.`,
    noOverdue: 'Hiện không có yêu cầu 「Chờ」 nào cần phát hành.',
    startLabel: 'Bắt đầu phát hành',
    startNow: (count: number): string =>
      `Phát hành ngay ${String(count)} yêu cầu, từ ngày mai phát hành lúc 0 giờ`,
    startNowNote:
      'Phát hành ngay khi bật. Người phụ trách kho sản xuất sẽ nhận thông báo công việc.',
    startTomorrow: 'Phát hành từ 0 giờ ngày mai',
    startTomorrowNote: (count: number): string =>
      `${String(count)} yêu cầu tồn cũng được phát hành lúc 0 giờ ngày mai. Yêu cầu gấp thì đổi ngày xuất kho thành hôm nay.`,
    offTitle: (plant: string): string => `Tắt phát hành tự động 0 giờ ${plant}`,
    offLead: 'Khi tắt, yêu cầu vẫn ở 「Chờ」 dù đã đến ngày xuất kho.',
    offNote:
      'Để phát hành, đổi ngày xuất kho thành hôm nay trong chi tiết yêu cầu. Yêu cầu đã phát hành vẫn tiếp tục.',
    cancel: 'Hủy',
    confirmOn: 'Bật',
    confirmOff: 'Tắt',
    toastOn: 'Đã bật phát hành tự động 0 giờ',
    toastOnTomorrow: 'Đã bật phát hành tự động 0 giờ. Phát hành từ 0 giờ ngày mai',
    toastReleased: (released: number, failed: number): string =>
      failed === 0
        ? `Đã bật phát hành tự động 0 giờ và phát hành ${String(released)} yêu cầu`
        : `Đã bật phát hành tự động 0 giờ và phát hành ${String(released)} yêu cầu. ${String(failed)} yêu cầu không phát hành được, ghi là 「Phát hành thất bại」`,
    toastOff: 'Đã tắt phát hành tự động 0 giờ',
    rowLabel: 'Phát hành',
    rowOff:
      'Phát hành tự động 0 giờ đang tắt nên không phát hành dù đến ngày xuất kho. Đổi ngày xuất kho thành hôm nay để phát hành ngay.',
    rowServerOff:
      'Máy chủ đang tắt phát hành tự động 0 giờ nên không phát hành dù đến ngày xuất kho. Đổi ngày xuất kho thành hôm nay để phát hành ngay.',
    rowFromTomorrow:
      'Phát hành tự động 0 giờ bắt đầu từ 0 giờ ngày mai. Yêu cầu đã qua ngày xuất kho cũng được phát hành khi đó.',
  },
  toast: {
    saved: 'Đã lưu yêu cầu và điều chỉnh số lượng dự kiến xuất',
    releasedNow: (date: string): string => `Đã đổi ngày xuất kho sang ${date} và phát hành ngay`,
    dateChanged: (date: string): string => `Đã đổi ngày xuất kho sang ${date}`,
    cancelled: (requestNo: string): string =>
      `Đã hủy yêu cầu ${requestNo} và giải phóng số lượng dự kiến xuất`,
  },
  errors: {
    sourceWarehouseInvalid:
      'Kho sản xuất xuất đi chỉ được chọn trong các kho sản xuất của nhà máy của W/O này. Hãy tải lại rồi chọn lại.',
    belowIssued: 'Số lượng yêu cầu không được nhỏ hơn số đã xuất.',
    versionConflict: 'Người khác đã sửa yêu cầu này trước. Hãy tải lại rồi sửa.',
    stateLocked:
      'Trong lúc đó kho đã bắt đầu lấy vật tư nên không lưu được. Đã tải lại nội dung mới nhất.',
    reload: 'Tải lại',
  },
};
