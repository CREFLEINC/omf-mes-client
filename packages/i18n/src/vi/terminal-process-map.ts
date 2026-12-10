import type { ko } from '../ko';
import type { Translated } from './translated';

/**
 * W-CO-06 단말기-공정 매핑 설정.
 *
 * ⚠ **단말(`máy quét`)과 설비(`thiết bị`)를 섞지 않는다.** 이 화면은 한 표 안에 둘을 나란히
 * 세운다 — 단말에 어떤 설비가 붙어 있는가가 곧 한 열이다. 용어집이 가른 두 말을 지킨다.
 *
 * ⭐ **여덟 플래그는 보안이 아니라 오조작 방지다.** `quyền`(권한)으로 옮기지 않는다 — 그 말은
 * 사용자·역할 화면이 쓰는 보안 경계이고, 여기서 여는 것은 단말에 띄울 기능일 뿐이다.
 *
 * ⭐ **중지는 지우는 것이 아니다.** `xóa` 를 쓰지 않는다 — 그 단말이 남긴 기록이 참조로 남는다.
 */
export const terminalProcessMap: Translated<typeof ko.terminalProcessMap> = {
  title: 'Quản lý thiết bị đầu cuối',
  menuPath: 'Hệ thống › Quản lý thiết bị đầu cuối',

  panes: {
    list: 'Danh sách máy quét',
    terminal: 'Thông tin máy quét',
    grid: 'Công đoạn sử dụng',
    search: 'Điều kiện tra cứu máy quét',
    settings: 'Thiết lập máy quét',
  },

  filters: {
    search: 'Tìm mã máy quét',
    searchPlaceholder: 'Nhập mã máy quét',
    includeInactive: 'Gồm cả không sử dụng',
    apply: 'Tra cứu',
    clear: 'Đặt lại',
    type: 'Chọn loại thiết bị',
    equipment: 'Chọn thiết bị lắp đặt',
    warehouse: 'Chọn kho',
    all: 'Tất cả',
  },

  list: {
    code: 'Mã máy quét',
    type: 'Loại',
    status: 'Trạng thái vận hành',
    registration: 'Đăng ký',
    registrationPending: 'Chưa đăng ký',
    registrationComplete: 'Đã đăng ký',
    registrationUnknown: 'Chưa xác nhận',
    yes: 'Y',
    no: 'N',
    equipment: 'Thiết bị lắp đặt',
    warehouse: 'Kho',
    warehouseAll: 'Toàn nhà máy',
    activeHeader: 'Sử dụng',
    notAvailable: '—',
    emptyTitle: 'Không có máy quét',
    empty: 'Không có máy quét khớp điều kiện. Hãy nới điều kiện hoặc đăng ký máy quét mới.',
    select: 'Chọn',
    selected: 'Máy quét đã chọn',
    loadFailed: 'Không tải được danh sách máy quét.',
  },

  chips: {
    label: 'Trạng thái đăng ký',
    filterOn: (label: string): string => `Chỉ xem ${label}`,
    filterOff: (label: string): string => `Bỏ lọc ${label}`,
  },

  terminal: {
    create: 'Thêm máy quét',
    addTarget: 'Máy quét',
    edit: 'Sửa máy quét',
    widthGrip: 'Kéo để chỉnh độ rộng cửa sổ',
    code: 'Mã máy quét',
    /** ⛔ 등록 뒤에는 못 바꾼다 — 키다. */
    codeLocked: 'Không thể thay đổi sau khi đăng ký.',
    plant: 'Nhà máy',
    type: 'Loại máy quét',
    status: 'Trạng thái vận hành',
    registration: 'Đăng ký',
    /** 단말 정보 카드 — 설비 · 창고를 정하지 않았을 때(사용자 지시 2026-11-20 · #333). */
    unassigned: 'Chưa chỉ định',
    allProcesses: 'Tất cả công đoạn',
    registeredAt: 'Thời điểm đăng ký',
    equipment: 'Thiết bị lắp đặt',
    equipmentNone: 'Chưa chỉ định',
    plantPlaceholder: 'Chọn nhà máy',
    typePlaceholder: 'Chọn loại',
    warehouse: 'Kho',
    warehouseAll: 'Toàn nhà máy',
    register: 'Đăng ký',
    optionalMark: '(tùy chọn)',
    save: 'Lưu',
    saving: 'Đang lưu.',
    saved: 'Đã lưu thông tin máy quét.',
    registered: 'Đã đăng ký.',
    cancel: 'Hủy',
    deactivate: 'Ngừng sử dụng',
    deactivateAction: 'Ngừng sử dụng (chặn kết nối thiết bị)',
    deactivated: 'Đã ngừng máy quét. Bản ghi vẫn còn.',
    activate: 'Dùng lại',
    activated: 'Đã dùng lại thiết bị đầu cuối.',
    deactivateTitle: 'Ngừng sử dụng máy quét',
    deactivateCaption: 'Đối tượng ngừng sử dụng',
    deactivateMeta: (type: string): string => `Loại máy quét: ${type}`,
    deactivateQuestion: 'Bạn có muốn ngừng sử dụng máy quét này không?',
    /** ⭐ `xóa` 를 쓰지 않는다 — 끄는 것이지 지우는 것이 아니다. */
    deactivateLead: 'Bản ghi máy quét để lại vẫn được giữ để tham chiếu.',
    deactivateConfirm: 'Ngừng sử dụng',
    requiredCode: 'Hãy nhập mã máy quét.',
    requiredPlant: 'Hãy chọn nhà máy.',
    requiredType: 'Hãy nhập mã loại.',
    requiredStatus: 'Hãy nhập mã trạng thái vận hành.',
    plantLookupFailed: 'Không tải được danh sách nhà máy nên hiện chưa chọn được.',
    lookupTruncated:
      'Chỉ hiển thị một phần danh sách. Không thấy cái cần tìm thì hãy hỏi người phụ trách.',
    selectPlaceholder: 'Hãy chọn',
    codeLockedFooter: 'Không thể đổi mã máy quét sau khi đăng ký.',
    moreTypes: 'Xem thêm',
    autoMark: 'Tự động',
    warehouseNeedsPlant: 'Chọn nhà máy trước',
    equipmentPopOnly: 'Chỉ máy quét POP',
    equipmentWarehouseSet: 'Không chọn khi đã chỉ định kho',
    codeNeedsType: 'Tự điền khi chọn loại',
    codePlaceholder: 'Nhập mã máy quét',
    typeHints: { POP: 'Máy quét tại xưởng', MOBILE: 'Máy quét cầm tay kho' },
  },

  wizard: {
    stepsLabel: 'Các bước đăng ký',
    stepInfo: 'Thông tin máy quét',
    stepProcesses: 'Công đoạn sử dụng',
    stepConnect: 'Kết nối thiết bị',
    popOnly: '(chỉ POP)',
    next: 'Tiếp',
    back: 'Quay lại',
    skip: 'Bỏ qua',
    register: 'Đăng ký',
    retry: 'Thử lại',
    done: 'Hoàn tất',
    saving: 'Đang đăng ký.',
    summary: (code: string, count: number): string => `${code} · ${String(count)} công đoạn`,
    registered: (code: string): string => `Đã đăng ký máy quét ${code}.`,
    unfinished: 'Đã đăng ký máy quét nhưng chưa hoàn tất các bước còn lại. Hãy thử lại.',
  },

  token: {
    issue: 'Phát hành lại mã đăng ký',
    title: 'Đăng ký thiết bị',
    lead: 'Quét mã QR trên thiết bị cần đăng ký.',
    imageLabel: 'Hình mã dùng để đăng ký máy quét',
    copy: 'Sao chép mã đăng ký',
    copied: 'Đã sao chép',
    copyFailed: 'Không sao chép được. Hãy kiểm tra quyền bảng nhớ tạm của trình duyệt.',
    copyUnavailable:
      'Trình duyệt chặn sao chép trên địa chỉ này nên không thể sao chép mã đăng ký. Hãy quét mã QR trên máy để đăng ký.',
    copyError: 'Không sao chép được. Hãy thử lại hoặc quét mã QR trên máy để đăng ký.',
    issuedAt: 'Thời điểm phát hành',
    expiresAt: 'Thời điểm hết hạn',
    noExpiry: 'Không hết hạn',
    close: 'Đóng',
    failed: 'Không phát hành được mã đăng ký. Hãy thử lại.',
    textOmitted: 'Dán mã đã sao chép vào màn hình đăng ký của thiết bị.',
  },

  grid: {
    process: 'Công đoạn',
    /** 어디서든 사용 가능한 단말(omf-all-around#402) — 켜면 공정을 고르지 않는다. */
    anyProcess: 'Máy quét dùng ở mọi công đoạn',
    anyProcessNote:
      'Dùng mọi chức năng ở tất cả công đoạn. Công đoạn mới cũng được tự động thêm vào.',
    /** 1단계(omf-all-around#402) — 공정별 기능 권한은 고르지 않는다. */
    allFunctionsNote:
      'Ở công đoạn được gán, dùng được mọi chức năng (bắt đầu, nạp liệu, kết quả, đóng lệnh, trả liệu…).',
    /** 설비를 고른 POP 은 사용 공정이 있어야 W/O 목록이 보인다 — 없으면 저장을 막는다(omf-all-around#490). */
    processRequired:
      'Máy POP đã gắn thiết bị cần chọn công đoạn sử dụng. Không có công đoạn thì danh sách lệnh sản xuất sẽ không hiển thị.',
    add: 'Thêm công đoạn',
    nothingToAdd: 'Không còn công đoạn để thêm.',
    /** 공정 추가 창(omf-all-around#402) — 여러 공정을 한 번에 고른다. */
    pickAll: 'Chọn tất cả',
    processCode: 'Mã công đoạn',
    processName: 'Tên công đoạn',
    pickNeeded: 'Hãy chọn công đoạn cần thêm.',
    pickedCount: (count: number): string => `Đã chọn ${String(count)}`,
    manage: 'Loại trừ công đoạn',
    remove: 'Loại trừ',
    emptyTitle: 'Chưa có công đoạn nào được thiết lập.',
    save: 'Lưu',
    saved: 'Đã lưu cấu hình chức năng.',
    saving: 'Đang lưu.',
    reset: 'Hủy',
    selectTerminalTitle: 'Vui lòng chọn máy quét.',
    selectTerminal: 'Có thể xem thông tin và công đoạn sử dụng của máy quét đã chọn.',
    noTerminalTitle: 'Không có máy quét.',
    loadFailed: 'Không tải được công đoạn sử dụng.',
    processLookupFailed: 'Không tải được danh sách công đoạn nên hiện chưa thể thêm công đoạn.',
    lockLoading: 'Đang tải cấu hình máy quét. Lát nữa hãy lưu.',
    lockFailed: 'Không tải được cấu hình máy quét nên không lưu được. Hãy thử lại.',
  },

  /** 여덟 플래그. ⚠ 이름만 보면 창고 작업 같지만 실재하는 여덟은 전부 생산 축이다. */
  flags: {
    canStartWork: 'Bắt đầu công việc',
    canCompleteWork: 'Hoàn tất công việc',
    canCloseWorkOrder: 'Đóng lệnh sản xuất',
    canInputMaterial: 'Đưa vật tư vào',
    canInputResult: 'Nhập kết quả',
    canInputInspection: 'Nhập kiểm tra',
    canPrintLabel: 'Phát hành nhãn',
    canCancelInput: 'Hủy đưa vào',
    canReturnMaterial: 'Trả lại vật tư',
  },
};
