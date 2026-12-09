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
  shortageTitle: 'Mặt hàng thiếu',
  noSelection: {
    title: 'Hãy chọn yêu cầu xuất kho',
    description: 'Bấm yêu cầu trong danh sách hoặc tạo mới bằng «+ Yêu cầu xuất kho».',
    shortageTitle: 'Hãy bấm «Yêu cầu xuất thêm»',
    shortageDescription: 'Mẫu yêu cầu xuất kho đã điền W/O, mặt hàng, số lượng sẽ mở ở đây.',
  },
  views: {
    label: 'Chế độ xem',
    list: 'Danh sách yêu cầu',
    shortage: 'Thiếu',
    shortageCount: (count: number): string => `Thiếu ${String(count)}`,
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
    description: 'Hãy nới điều kiện hoặc đặt lại rồi tra cứu lại.',
    noPlant: 'Không có nhà máy để tra cứu.',
  },
  detail: {
    label: 'Chi tiết yêu cầu xuất kho',
    close: 'Đóng',
    headLabel: 'Thông tin yêu cầu',
    planLabel: 'Kế hoạch sản xuất',
    releaseFailed: (text: string): string =>
      `Không phát hành được. Nguyên nhân: ${text} Sửa nguyên nhân thì lần xử lý sau sẽ phát hành lại.`,
    locked:
      'Đã bắt đầu lấy hàng nên không thể đổi ngày xuất kho, nơi xuất, nơi nhận hoặc hủy. Chỉ sửa được số lượng yêu cầu không nhỏ hơn số đã xuất.',
    legacy: 'Yêu cầu tạo trước quy tắc kho sản xuất nên không sửa được.',
    cancelled: 'Yêu cầu đã hủy. Không sửa được.',
    closed: (reason: string, picked: string): string =>
      picked === ''
        ? `Đã đóng phần chưa xuất do ${reason}.`
        : `Đã đóng phần chưa xuất do ${reason}. ${picked} đã lấy nhưng chưa xuất vẫn giữ nguyên.`,
    issueWorkDate: 'Ngày xuất kho',
    changeDate: 'Đổi',
    sourceWarehouse: 'Kho sản xuất xuất đi',
    destination: 'Nơi nhận',
    hints: {
      WAITING: 'Sẽ phát hành lúc 00:00 ngày đó',
      RELEASED: 'Lùi sang tương lai thì trở về trạng thái chờ',
    },
    lines: {
      label: 'Mặt hàng yêu cầu',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      requested: 'Yêu cầu',
      picked: 'Đã lấy',
      issued: 'Đã xuất',
      outstanding: 'Chưa xuất',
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
        'Yêu cầu nguyên LOT đã bắt đầu lấy hàng nên không sửa được số lượng. Hủy lấy tất cả LOT trên PDA thì sửa được.',
      saveLocked:
        'LOT đã được lấy nên không sửa được số lượng. Hãy hủy lấy tất cả LOT trên PDA rồi sửa lại.',
      completionTitle: { PICKED: 'Xuất có lấy hàng', UNPICKED: 'Hoàn tất không lấy hàng' },
      completionAction: { PICKED: 'Hoàn tất', UNPICKED: 'Đã kiểm tra' },
      completionWorker: (name: string, device: string): string =>
        device === '' ? `Công nhân ${name}` : `Công nhân ${name} (${device})`,
      excessPlanned: (qty: string): string =>
        `Dự kiến xuất nhiều hơn yêu cầu ${qty}. Vật tư dư được xử lý bằng trả tại hiện trường, trả kho hoặc hủy sau sử dụng khi đóng cuối.`,
      excessIssued: (qty: string): string =>
        `Đã xuất nhiều hơn yêu cầu ${qty}. Vật tư dư được xử lý bằng trả tại hiện trường, trả kho hoặc hủy sau sử dụng khi đóng cuối.`,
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
    events: {
      CREATED: (): string => 'Tạo, chờ',
      RELEASED: (): string => 'Phát hành',
      RELEASE_FAILED: (error: string): string =>
        error === '' ? 'Phát hành lỗi' : `Phát hành lỗi: ${error}`,
      REVERTED_TO_WAITING: (): string => 'Trở về chờ (đóng chỉ thị lấy hàng)',
      ISSUE_DATE_CHANGED: (before: string, after: string): string =>
        `Đổi ngày xuất kho ${before} → ${after}`,
      SOURCE_CHANGED: (before: string, after: string): string =>
        `Đổi kho sản xuất xuất đi ${before} → ${after}`,
      DESTINATION_CHANGED: (before: string, after: string): string =>
        `Đổi nơi nhận ${before} → ${after}`,
      QTY_CHANGED: (item: string, before: string, after: string): string =>
        `Đổi số lượng yêu cầu ${item} ${before} → ${after}`,
      QTY_CHANGED_SHORTAGE: (
        item: string,
        before: string,
        after: string,
        shortageBefore: string,
        shortageAfter: string,
      ): string =>
        `Đổi số lượng yêu cầu ${item} ${before} → ${after}, thiếu ${shortageBefore} → ${shortageAfter}`,
      CANCELLED: (reason: string): string => (reason === '' ? 'Hủy' : `Hủy: ${reason}`),
      CLOSED: (reason: string): string =>
        reason === '' ? 'Đóng phần chưa xuất' : `Đóng phần chưa xuất: ${reason}`,
      PLANNED_OVERRIDE: (reason: string): string =>
        reason === ''
          ? 'Lấy phần dự kiến xuất của W/O khác'
          : `Lấy phần dự kiến xuất của W/O khác, lý do ${reason}`,
    },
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
      'Là hôm nay hoặc ngày đã qua nên lưu sẽ phát hành ngay (tạo chỉ thị lấy hàng và thông báo người phụ trách).',
    backToWaiting: (date: string): string =>
      `Lùi sang ${date} thì trở về «Chờ», chỉ thị lấy hàng bị đóng và biến khỏi danh sách hiện trường.`,
    scheduled: (date: string): string => `Sẽ phát hành lúc 00:00 ngày ${date}.`,
    cancel: 'Hủy',
    submit: 'Đổi',
  },
  holidayDialog: {
    title: 'Là ngày nghỉ',
    body: (date: string): string =>
      `${date} là ngày nghỉ của nhà máy này. Vẫn lấy ngày này làm ngày xuất kho?`,
    note: 'Sẽ phát hành lúc 00:00 ngày đó và gửi thông báo công việc bàn giao cho người phụ trách kho sản xuất.',
    back: 'Chọn lại ngày',
    submit: 'Vẫn đổi',
  },
  cancelDialog: {
    title: (requestNo: string): string => `Hủy ${requestNo}?`,
    released:
      'Yêu cầu đã phát hành. Hủy sẽ đóng cả chỉ thị lấy hàng và giải phóng dự kiến xuất. Không thể hoàn tác.',
    waiting: 'Hủy sẽ giải phóng dự kiến xuất. Không thể hoàn tác.',
    reason: 'Lý do hủy',
    reasonPlaceholder: 'Ví dụ: đổi kế hoạch',
    close: 'Đóng',
    submit: 'Hủy yêu cầu',
  },
  toast: {
    saved: 'Đã lưu yêu cầu. Đã điều chỉnh dự kiến xuất',
    releasedNow: (date: string): string => `Đã đổi ngày xuất kho sang ${date} và phát hành ngay`,
    dateChanged: (date: string): string => `Đã đổi ngày xuất kho sang ${date}`,
    cancelled: (requestNo: string): string => `Đã hủy ${requestNo}. Đã giải phóng dự kiến xuất`,
  },
  errors: {
    sourceWarehouseInvalid:
      'Kho sản xuất xuất đi chỉ được chọn trong các kho sản xuất của nhà máy của W/O này. Hãy tải lại rồi chọn.',
    belowIssued: 'Số lượng yêu cầu không được nhỏ hơn số đã xuất.',
    versionConflict: 'Người khác đã đổi yêu cầu này trước. Hãy tải lại rồi sửa.',
    stateLocked: 'Trong lúc đó đã bắt đầu lấy hàng nên không lưu được thay đổi này. Đã tải lại.',
    reload: 'Tải lại',
  },
  shortage: {
    intro:
      'Nhóm trên là vật tư không đưa vào yêu cầu vì không có kho sản xuất còn tồn (theo W/O), bên dưới là mặt hàng có dự kiến xuất lớn hơn tồn khả dụng của kho sản xuất. Bổ sung kho sản xuất ở «Xuất kho vật tư»; nếu gấp, bấm «Yêu cầu xuất thêm» để mở yêu cầu xuất kho đã điền sẵn ở bên phải.',
    warehouse: 'Kho sản xuất',
    item: 'Mặt hàng',
    itemPlaceholder: 'Mã hoặc tên mặt hàng',
    tableLabel: 'Thiếu ở kho sản xuất',
    columns: {
      warehouse: 'Kho sản xuất',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      available: 'Khả dụng',
      planned: 'Dự kiến xuất',
      shortage: 'Thiếu',
      allocation: 'Phân bổ yêu cầu (thiếu từ yêu cầu có ngày xuất muộn nhất)',
    },
    unsourcedTitle: 'Không có kho sản xuất còn tồn',
    unsourcedCount: (count: number): string => `${String(count)} W/O`,
    unsourcedNote:
      'Vật tư không đưa vào yêu cầu xuất vì khi phát hành không kho sản xuất nào còn tồn. Hãy bổ sung kho sản xuất ở «Xuất kho vật tư» rồi yêu cầu xuất thêm. Có tồn rồi cũng không tự yêu cầu.',
    none: 'Không có',
    warehouseGroup: 'Thiếu theo kho sản xuất',
    warehouseGroupCount: (count: number): string => `${String(count)} mặt hàng`,
    workOrderLine: (workOrderNo: string, date: string): string =>
      date === '' ? workOrderNo : `${workOrderNo}, ngày sản xuất ${date}`,
    allocation: (workOrderNo: string, date: string, planned: string): string =>
      `${workOrderNo}, xuất ${date}, dự kiến ${planned}`,
    replenish: 'Yêu cầu xuất thêm →',
    replenishLabel: (target: string): string => `Yêu cầu xuất thêm ${target}`,
    replenished: (requestNo: string): string => `Đã yêu cầu xuất thêm (${requestNo})`,
    overrideNote: (at: string, actor: string, requestNo: string, text: string): string =>
      `${at} ${actor}, ${requestNo}: ${text}`,
    empty: 'Không có mặt hàng thiếu.',
  },
};
