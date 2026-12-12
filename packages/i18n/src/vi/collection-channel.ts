import type { ko } from '../ko';
import type { Translated } from './translated';

export const collectionChannel: Translated<typeof ko.collectionChannel> = {
  title: 'Quản lý ánh xạ kênh thu thập',
  optionsTruncated:
    'Danh sách lựa chọn chỉ hiển thị một phần. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách lựa chọn. Chỉ hiển thị giá trị đang lưu.',
  equipment: {
    paneTitle: 'Danh sách thiết bị',
    searchLabel: 'Tìm thiết bị',
    searchPlaceholder: 'Số thiết bị hoặc tên thiết bị',
    plantAll: 'Tất cả nhà máy',
    loading: 'Đang tải danh sách thiết bị',
    emptyTitle: 'Chưa đăng ký thiết bị nào',
    emptyDescription: 'Đăng ký thiết bị thì sẽ hiện ở đây.',
    noMatchTitle: 'Không có thiết bị khớp điều kiện',
    noMatchDescription: 'Hãy bớt điều kiện hoặc đặt lại rồi tra cứu lại.',
    truncated: (shown: number, total: number): string =>
      `Hiển thị ${shown} trong tổng ${total} mục. Hãy thu hẹp điều kiện rồi tra cứu.`,
    selectLabel: (code: string, name: string): string => `Xem kênh thu thập của ${code} ${name}`,
  },
  channels: {
    paneTitle: 'Ánh xạ kênh',
    detailRegion: 'Chi tiết ánh xạ kênh',
    paneOf: (code: string, name: string): string => `Kênh thu thập của ${code} · ${name}`,
    noEquipmentTitle: 'Hãy chọn thiết bị',
    noEquipmentDescription:
      'Chọn thiết bị ở bên trái thì kênh thu thập của thiết bị đó sẽ hiện ra.',
    loading: 'Đang tải danh sách kênh thu thập',
    emptyTitle: 'Chưa đăng ký kênh thu thập nào',
    emptyDescription: 'Đăng ký tín hiệu nhận từ thiết bị này thành kênh thì sẽ hiện ở đây.',
    noMatchTitle: 'Không có kênh thu thập khớp điều kiện',
    noMatchDescription: 'Hãy bớt điều kiện hoặc đặt lại rồi xem lại.',
    unmappedOnly: 'Chỉ xem kênh chưa ánh xạ',
    unmappedSummary: (count: number): string =>
      `Có ${count} kênh không có hạng mục kiểm tra đích. Giá trị vào bằng kênh này không được lưu mà bị bỏ đi.`,
    unmappedSummaryTitle: 'Có kênh nhận vào nhưng không được dùng',
    unmappedOnLoadedOnly:
      'Điều kiện chưa ánh xạ chỉ áp dụng cho danh sách đang tải. Phần bị cắt có thể còn kênh chưa ánh xạ nên hãy thu hẹp điều kiện rồi tra cứu.',
    listTruncated: (shown: number, total: number): string =>
      `Hiển thị ${shown} mục trên tổng ${total} mục.`,
    mayHaveMore: (shown: number): string => `Hiển thị ${shown} mục. Có thể còn nữa.`,
  },
  scope: {
    columnHeader: 'Điều kiện',
    all: 'Tất cả',
    itemLabel: 'Điều kiện mặt hàng',
    processLabel: 'Điều kiện công đoạn',
    anyOption: 'Tất cả (không điều kiện)',
    note: 'Để trống là tất cả — kênh này của thiết bị này luôn đi vào hạng mục đó.',
    join: ' / ',
    entry: (axisLabel: string, valueLabel: string): string => `${axisLabel} ${valueLabel}`,
    item: 'Mặt hàng',
    process: 'Công đoạn',
  },
  fields: {
    activation: 'Sử dụng',
    plant: 'Nhà máy',
    equipment: 'Thiết bị',
    equipmentCode: 'Số thiết bị',
    equipmentName: 'Tên thiết bị',
    channelKey: 'Tên kênh',
    signalName: 'Tên tín hiệu',
    unit: 'Đơn vị',
    inspectionItem: 'Hạng mục kiểm tra đích',
    isActive: 'Sử dụng',
    notRecorded: 'Không có ghi nhận',
  },
  mapping: {
    unmapped: 'Chưa ánh xạ',
    mapped: 'Đã nối',
    itemLabel: (code: string, name: string): string => `${code} · ${name}`,
    nameUnavailable:
      'Có dòng đã nối nhưng không nhận được tên hạng mục kiểm tra — chỉ hiển thị đã nối hay chưa.',
  },
  warnings: {
    summaryTitle: 'Có ánh xạ cần xem lại',
    staleRevisionChip: 'Rev trước',
    staleRevision: (count: number): string =>
      `Có ${count} kênh nối vào hạng mục kiểm tra của Rev trước. Hạng mục nào của Rev mới tương ứng thì chỉ người mới biết nên màn hình không chuyển.`,
    staleRevisionRow: (revision: number | null): string =>
      revision === null
        ? 'Là hạng mục kiểm tra của Rev trước.'
        : `Là hạng mục kiểm tra của Rev ${revision}.`,
    unitMismatchChip: 'Lệch đơn vị',
    unitMismatch: (count: number): string =>
      `Có ${count} kênh có đơn vị khác với đơn vị của hạng mục kiểm tra. Giá trị không được đổi tự động nên hãy chỉnh phía gửi hoặc định nghĩa hạng mục cho khớp.`,
    unitMismatchRow: (channelUnitCode: string, itemUnitCode: string): string =>
      `Kênh này nhận bằng ${channelUnitCode} còn hạng mục kiểm tra dùng ${itemUnitCode}.`,
  },
  actions: {
    addChannel: 'Thêm kênh',
    importFromLog: 'Lấy từ nhật ký nhận',
  },
  importLog: {
    title: 'Lấy từ nhật ký nhận',
    loading: 'Đang tải tín hiệu nhận gần đây',
    noObservationsReason:
      'Lấy từ nhật ký nhận chỉ dùng được khi thiết bị này đã có bản ghi nhận. Hiện chưa có tín hiệu nào vào.',
    emptyTitle: 'Không có tín hiệu để chọn',
    emptyDescription: 'Không còn tín hiệu chưa nối. Muốn xem tất cả thì hãy tắt điều kiện.',
    unmappedOnly: 'Chỉ mục chưa nối',
    alreadyMapped: 'Đã đăng ký',
    loadFailed: 'Không tải được tín hiệu nhận gần đây.',
    confirm: 'Tạo kênh từ tín hiệu đã chọn',
    selectedCount: (count: number): string => `Đã chọn ${String(count)} mục`,
    resultTitle: 'Kết quả lấy về',
    createdCount: (count: number): string => `Đã tạo ${String(count)} mục thành kênh.`,
    failedCount: (count: number): string =>
      `${String(count)} mục không tạo được. Đã để lại bên dưới, hãy thử lại hoặc đăng ký bằng tay.`,
    failedRow: (channelKey: string, reason: string): string => `${channelKey} — ${reason}`,
    unknownReason: 'Thất bại vì lý do không rõ.',
    fields: {
      channelKey: 'Tên tín hiệu',
      lastValue: 'Giá trị gần nhất',
      observedAt: 'Thời điểm nhận',
    },
    notRecorded: 'Không có ghi nhận',
  },
  form: {
    createTitle: 'Đăng ký kênh thu thập',
    editTitle: 'Sửa kênh thu thập',
    unitPlaceholder: 'Hãy chọn đơn vị',
    channelKeyPlaceholder: 'Hãy nhập tên kênh',
    signalNamePlaceholder: 'Hãy nhập tên tín hiệu',
    equipmentFixed: (code: string, name: string): string => `${code} · ${name}`,
  },
  itemPicker: {
    legend: 'Hạng mục kiểm tra đích',
    planLabel: 'Tiêu chuẩn kiểm tra',
    versionLabel: 'Phiên bản tiêu chuẩn kiểm tra',
    itemLabel: 'Hạng mục kiểm tra',
    planPlaceholder: 'Hãy chọn tiêu chuẩn kiểm tra',
    versionPlaceholder: 'Hãy chọn phiên bản',
    itemPlaceholder: 'Hãy chọn hạng mục kiểm tra',
    versionOption: (planVersion: number, statusLabel: string): string =>
      `Rev ${String(planVersion)} · ${statusLabel}`,
    unmapAction: 'Gỡ nối',
    legendInfo:
      'Nếu không nối hạng mục kiểm tra, giá trị vào bằng kênh này không được lưu mà bị bỏ đi.',
    mappedUnknown:
      'Đã nối hạng mục kiểm tra. Là hạng mục nào thì màn hình này không xác nhận được, muốn biết thì hãy chọn lại ở bên dưới.',
    noVersions: 'Tiêu chuẩn kiểm tra này chưa có phiên bản.',
    noItems: 'Phiên bản này chưa có hạng mục kiểm tra.',
    plansLoadFailed: 'Không tải được danh sách tiêu chuẩn kiểm tra.',
    versionsLoadFailed: 'Không tải được danh sách phiên bản.',
    itemsLoadFailed: 'Không tải được danh sách hạng mục kiểm tra.',
  },
  unitMatch: {
    mismatchTitle: 'Đơn vị khác nhau',
    mismatch: (channelUnitCode: string, itemUnitCode: string): string =>
      `Kênh này nhận bằng ${channelUnitCode} còn hạng mục kiểm tra đã chọn dùng ${itemUnitCode}. Giá trị không được đổi tự động nên hãy chỉnh phía gửi hoặc định nghĩa hạng mục cho khớp.`,
    unknown:
      'Không xác nhận được đơn vị của hạng mục kiểm tra đã chọn nên chưa đối chiếu được với đơn vị của kênh này. Vẫn lưu được nhưng hãy tự kiểm tra xem đơn vị có khớp không.',
  },
  activation: {
    deactivateAction: 'Ngừng sử dụng',
    resumeAction: 'Dùng lại',
    deactivateLabel: (channelKey: string): string => `Ngừng sử dụng ${channelKey}`,
    resumeLabel: (channelKey: string): string => `Dùng lại ${channelKey}`,
    deactivateTitle: 'Ngừng sử dụng kênh',
    resumeTitle: 'Tiếp tục sử dụng kênh',
    deactivateCaption: 'Đối tượng ngừng sử dụng',
    resumeCaption: 'Đối tượng tiếp tục sử dụng',
    deactivateQuestion: 'Bạn có muốn ngừng sử dụng kênh này không?',
    resumeQuestion: 'Bạn có muốn tiếp tục sử dụng kênh này không?',
    deactivateImpact:
      'Ngừng sử dụng thì kênh này không còn trong danh sách. Hạng mục kiểm tra đã nối với kênh không bị xóa.',
    deactivateReversible:
      'Đây là tắt chứ không phải xóa. Bật «gồm cả mục ngừng dùng» thì tìm lại và bật lại được.',
    resumeImpact:
      'Bật lại thì kênh này trở lại danh sách. Hạng mục kiểm tra đã nối cũng giữ nguyên.',
  },
  actionReasons: {
    importNeedsObservations:
      'Đăng ký kênh thu thập vẫn làm bằng tay được. Hãy dùng «Thêm kênh» bên dưới.',
    equipmentFixed:
      'Thiết bị được định theo cái đã chọn ở bên trái và không thể chuyển ở cửa sổ này.',
    channelKeyFixed: 'Tên kênh được định khi đăng ký và không thể đổi về sau.',
  },
  validation: {
    required: 'Mục bắt buộc.',
    channelKeyBlank: 'Không thể tạo tên kênh chỉ bằng khoảng trắng.',
    duplicateScope: (channelKey: string): string =>
      `Kênh ${channelKey} của thiết bị này đã có ánh xạ cùng điều kiện mặt hàng · công đoạn. Hãy đặt điều kiện khác hoặc sửa ánh xạ đó.`,
  },
  values: {
    active: 'Đang sử dụng',
    inactive: 'Ngừng dùng',
  },
};
