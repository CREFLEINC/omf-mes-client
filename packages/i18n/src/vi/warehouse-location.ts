import type { ko } from '../ko';
import type { Translated } from './translated';

/**
 * W-06-02 창고·Location. `Location` 은 계약·화면이 영어 그대로 쓰므로 옮기지 않는다.
 * 계층은 `phân cấp`, 발행 회차는 `lượt` 으로 한 벌로 맞춘다.
 */
export const warehouseLocation: Translated<typeof ko.warehouseLocation> = {
  title: 'Kho · Location',
  breadcrumbRoot: 'Dữ liệu gốc',
  splitter: 'Kéo để chỉnh độ rộng danh sách · chi tiết',
  listCollapse: 'Thu gọn danh sách kho',
  listExpand: 'Mở danh sách kho',
  placeholders: {
    enter: (label: string): string => `Hãy nhập ${label.charAt(0).toLowerCase()}${label.slice(1)}`,
    select: (label: string): string => `Hãy chọn ${label.charAt(0).toLowerCase()}${label.slice(1)}`,
  },
  panes: {
    filters: 'Điều kiện tra cứu kho',
    list: 'Danh sách kho',
    detail: 'Chi tiết kho',
  },
  sections: {
    warehouse: 'Thông tin kho',
    location: 'Location',
  },
  actions: {
    addRack: 'Thêm kệ',
    printLabels: 'In nhãn',
    activate: 'Dùng lại',
    editWarehouse: 'Thông tin kho',
  },
  layoutLink: {
    header: 'Sơ đồ',
    label: (code: string): string => `Sửa sơ đồ ${code}`,
  },
  selection: {
    label: 'Vị trí đã chọn',
    count: (count: number): string => `Đã chọn ${String(count)}`,
    clear: 'Bỏ chọn',
  },
  warehouseCreate: {
    addTarget: 'Kho bán thành phẩm',
    title: 'Thêm kho bán thành phẩm',
    note: 'Kho MES không có trong ERP. Hàng đạt của kết quả sản xuất được ghi vào tồn kho này.',
    defaultName: 'Kho bán thành phẩm',
    alreadyExists: (code: string, name: string): string =>
      `Nhà máy này đã có kho bán thành phẩm ${code} (${name}). Mỗi nhà máy chỉ có một kho bán thành phẩm.`,
    erpCode: 'Đây là mã kho ERP. Hãy nhập mã không có trong ERP.',
    codeTaken: 'Mã kho đã được dùng.',
    submit: 'Thêm',
  },
  warehouseInfo: {
    editTitle: 'Sửa thông tin kho',
    countLabel: 'Số vị trí',
    total: (count: number): string => `Tất cả ${String(count)}`,
    level: (label: string, count: number): string => `${label} ${String(count)}`,
    inactive: (count: number): string => `Ngừng dùng ${String(count)}`,
  },
  locationPrefix: {
    label: 'Mã vị trí kho',
  },
  externalConfirm: {
    on: 'Chuyển thành kho bên ngoài?',
    off: 'Bỏ đánh dấu kho bên ngoài?',
    hiddenNote:
      'Kho bên ngoài không hiển thị trong danh sách. Bật «Gồm cả mục ngừng dùng» để xem lại.',
  },
  defectConfirm: {
    on: 'Chuyển thành kho hàng lỗi?',
    off: 'Bỏ kho hàng lỗi?',
  },
  actionReasons: {
    locationHierarchyUnavailable: 'Tải xong phân cấp Location rồi mới thêm được.',
  },
  loading: {
    warehouses: 'Đang tải danh sách kho',
    warehouseDetail: 'Đang tải thông tin kho',
    locations: 'Đang tải Location',
    locationDetail: 'Đang tải thông tin Location mới nhất.',
  },
  /** 서버가 목록을 잘라 내려보냈을 때. 잘림을 감추지 않고 조건을 좁힐 방법을 함께 알린다. */
  listTruncated: (shown: number, total: number): string =>
    `Hiển thị ${shown} trong tổng số ${total}. Hãy thu hẹp điều kiện rồi tra cứu.`,
  optionsTruncated:
    'Có thể chỉ hiển thị một phần các mục có thể chọn. Nếu không thấy mục cần tìm, hãy liên hệ người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách chọn. Chỉ hiển thị giá trị đang lưu.',
  empty: {
    warehouseNoneTitle: 'Chưa đăng ký kho nào',
    warehouseNoMatchTitle: 'Không có kết quả khớp điều kiện',
    locationNoneTitle: 'Chưa đăng ký Location',
    locationNoneDescription: 'Hãy tạo bằng [Thêm Location].',
    locationNoMatchTitle: 'Không có Location khớp điều kiện',
    locationNoMatchDescription: 'Xóa từ khóa thì thấy lại toàn bộ phân cấp.',
    warehouseNotSelectedTitle: 'Thông tin kho',
    warehouseNotSelectedDescription: 'Hãy chọn kho trước',
  },
  view: {
    label: 'Cách xem',
    tree: 'Phân cấp',
    leaf: 'Danh sách',
    parentPath: 'Vị trí cấp trên',
    emptyLeaf: 'Chưa có vị trí cất hàng',
  },
  filters: {
    searchLabel: 'Tìm kho',
    searchPlaceholder: 'Mã kho hoặc tên kho',
    locationSearchLabel: 'Tìm Location',
    locationSearchPlaceholder: 'Mã vị trí hoặc tên gọi khác',
    plantAll: 'Tất cả nhà máy',
    typeAll: 'Tất cả loại',
  },
  fields: {
    plant: 'Nhà máy',
    businessUnit: 'Đơn vị kinh doanh',
    warehouseCode: 'Mã kho',
    warehouseName: 'Tên kho',
    warehouseType: 'Loại kho',
    isExternal: 'Kho bên ngoài',
    isDefect: 'Kho hàng lỗi',
    replenishSource: 'Kho vật tư liên kết',

    isActive: 'Trạng thái sử dụng',
    warehouse: 'Kho',
    parentLocation: 'Vị trí cấp trên',
    locationCode: 'Mã vị trí',
    locationLevel: 'Phân loại',
    aliasName: 'Tên gọi khác',
  },
  values: {
    selectPlaceholder: 'Chọn',
    noReplenishSource: 'Không chỉ định',
    currentParentOutsideList: 'Vị trí cấp trên hiện tại (ngoài danh sách tra cứu)',
    /** 미사용 항목을 선택지에 남길 때 라벨 뒤에 붙인다. */
    inactiveSuffix: ' (ngừng dùng)',
    /** 위치 단계(서버 `locationLevelCode`) — 창고 › 구역 › 랙 › 층 › 셀. */
    locationLevels: { ZONE: 'Khu', RACK: 'Kệ', LEVEL: 'Tầng', CELL: 'Ô' },
    /** 서버가 만든 자리의 역할 이름 — 수정 창 머리에 단계 대신 보인다. */
    systemRoles: { PUTAWAY_STAGING: 'Chờ cất hàng', WAREHOUSE_WHOLE: 'Toàn kho' },
  },
  validation: {
    required: 'Đây là mục bắt buộc.',
    codeBlank: 'Mã không được chỉ gồm khoảng trắng.',
    codeDuplicated: 'Mã này đang được dùng. Hãy nhập mã khác.',
    aliasTooLong: (max: number): string => `Tên gọi khác tối đa ${String(max)} ký tự.`,
  },
  locationTable: {
    expand: 'Mở cấp dưới',
    collapse: 'Thu cấp dưới',
    collapseAll: 'Thu gọn tất cả',
    expandAll: 'Mở rộng tất cả',
    selectionLabel: 'Chọn Location',
  },
  dialog: {
    createRackTitle: 'Thêm kệ',
    editRackTitle: 'Sửa kệ',
    editTitle: 'Sửa Location',
    /** 창 안의 묶음 제목 — 짧게. */
    sections: { basic: 'Thông tin cơ bản', layout: 'Bố trí tầng·ô' },
  },
  /** 위치 수정 창 안의 보관 품목(사용자 지시 2026-10-29) — 품목 무관 · 지정 품목만 둘 중 하나. 안내문 없이. */
  /** 정보 판에서 연필로 고치는 값(별칭). */
  bulkCreate: {
    open: 'Thêm Location',
    modeLabel: 'Cách thêm',
    modeNew: 'Thêm từ khu mới',
    modeExisting: 'Thêm kệ vào khu có sẵn',
    zoneCount: 'Số khu thêm',
    racksPerZone: 'Số kệ mỗi khu',
    levelsPerRack: 'Số tầng mỗi kệ',
    cellsPerLevel: 'Số ô mỗi tầng',
    rackHint: 'Nhập 0 thì chỉ thêm khu, không có kệ.',
    levelHint: 'Nhập 0 thì chỉ thêm kệ, không có tầng · ô.',
    cellHint: 'Nhập 0 thì chỉ thêm tới tầng, không có ô.',
    pickZones: 'Khu sẽ thêm kệ',
    noZones: 'Không có khu để thêm kệ.',
    zoneName: (code: string, alias: string): string => `${code} · ${alias}`,
    zoneInfo: (racks: number, cells: number): string =>
      `Hiện ${String(racks)} kệ · ${String(cells)} ô`,
    stockBlocked: 'Có tồn kho nên không thể thêm kệ',
    pickRequired: 'Hãy chọn ít nhất một khu để thêm kệ.',
    rackNoLeft: 'Mỗi khu thêm tối đa 999 kệ. Hãy giảm số kệ.',
    total: 'Vị trí sẽ thêm',
    count: (count: number): string => `${count.toLocaleString('vi-VN')} vị trí`,
    parts: (zones: number | null, racks: number, levels: number, cells: number): string =>
      [
        zones === null ? null : `Khu ${String(zones)}`,
        `Kệ ${String(racks)}`,
        `Tầng ${String(levels)}`,
        `Ô ${String(cells)}`,
      ]
        .filter((part) => part !== null)
        .join(' · '),
    overCells: (count: number): string =>
      `Mỗi lần tạo tối đa 1.000 ô (hiện ${count.toLocaleString('vi-VN')}). Hãy giảm số lượng.`,
    overAll: (count: number): string =>
      `Mỗi lần tạo tối đa 1.200 vị trí (hiện ${count.toLocaleString('vi-VN')}). Hãy giảm số lượng.`,
    make: 'Thêm',
    making: (done: number, total: number): string => `Đang thêm ${String(done)}/${String(total)}`,
    done: (count: number): string => `Đã thêm ${count.toLocaleString('vi-VN')} vị trí.`,
    partial: (created: number, failedRacks: number): string =>
      `Đã tạo ${created.toLocaleString('vi-VN')}, chưa tạo được ${String(failedRacks)} kệ.`,
    partialNames: (created: number): string =>
      `Đã tạo ${created.toLocaleString('vi-VN')}, một số tên chưa được đặt.`,
    failure: (code: string, reason: string): string => `${code} — ${reason}`,
    retryRest: 'Tạo lại phần còn lại',
    renameFailed: (reason: string): string => `Đã tạo nhưng chưa đặt được tên — ${reason}`,
    netFail: 'Không kết nối được máy chủ nên đã dừng.',
  },
  aliasEdit: {
    edit: (locationCode: string): string => `Sửa tên gọi khác ${locationCode}`,
    conflict: 'Người khác đã sửa trước — đã tải tên gọi khác mới nhất.',
  },
  factEdit: {
    start: (label: string): string => `Sửa ${label}`,
    done: (label: string): string => `Xong sửa ${label}`,
  },
  itemsSection: {
    title: 'Mặt hàng lưu trữ (hướng dẫn)',
    list: 'Mặt hàng chỉ định',
    none: 'Chưa có mặt hàng chỉ định',
    addItem: 'Thêm mặt hàng',
    remove: (itemCode: string): string => `Xóa ${itemCode}`,
    loading: 'Đang tải mặt hàng lưu trữ',
    loadFailed: 'Không tải được mặt hàng lưu trữ.',
    /** 목록의 위치 코드 옆 자물쇠 — 「지정 품목만 받기」를 켠 위치에만. */
    restricted: 'Chỉ nhận mặt hàng chỉ định',
    restrict: {
      label: 'Chỉ nhận mặt hàng chỉ định',
      noItems: 'Chưa có mặt hàng chỉ định.',
      system: 'Không bật được cho vị trí toàn kho và khu chờ cất.',
    },
  },
  /** 랙의 층 · 셀 설정 대화상자(사용자 지시 2026-10-29). */
  deleteLocation: {
    title: 'Xóa vị trí',
    caption: 'Đối tượng xóa',
    question: 'Bạn có muốn xóa vị trí này không?',
    /** 그 위치와 밑의 위치 수. */
    count: (count: number): string =>
      count > 1 ? `${String(count)} vị trí sẽ cùng bị xóa.` : '1 vị trí sẽ bị xóa.',
    confirm: 'Xóa',
    deleted: 'Đã xóa',
  },
  rackLayout: {
    levelCount: 'Hàng (số tầng)',
    cellCount: 'Cột (số ô mỗi tầng)',
    levelCountPlaceholder: 'Hãy nhập số tầng',
    cellCountPlaceholder: 'Hãy nhập số ô mỗi tầng',
    countInvalid: (min: number, max: number): string =>
      `Nhập số từ ${String(min)} đến ${String(max)}.`,
    previewLabel: 'Bố trí tầng·ô',
    levelHeader: 'Tầng',
    rowHeader: (levelNo: number): string => `Tầng ${String(levelNo)}`,
    columnHeader: (cellNo: number): string => `Cột ${String(cellNo)}`,
    saving: (done: number, total: number): string => `Đang thêm ${String(done)}/${String(total)}`,
    stopped: (done: number, reason: string): string =>
      `Đã dừng sau khi tạo ${String(done)} mục. ${reason} Lưu lại để chỉ tạo phần còn lại.`,
  },
  /** 위치 수정 창 안의 라벨(사용자 지시 2026-10-29) — 안내문 없이 그림과 단추만. */
  labelSection: {
    title: 'Nhãn',
    loading: 'Đang tải nhãn',
    listFailed: 'Không tải được nhãn.',
    imageFailed: 'Không tạo được ảnh nhãn.',
    alt: (locationCode: string, issueSeq: number): string =>
      `Nhãn ${locationCode} lượt ${String(issueSeq)}`,
    issue: 'Phát hành nhãn',
    reissue: 'Phát hành lại',
    download: 'Tải ảnh về',
    issued: 'Đã phát hành nhãn.',
  },
  labelIssue: {
    title: 'Phát hành lại nhãn',
    alreadyIssued: (count: number): string => `${String(count)} mục đã được phát hành.`,
    reason: 'Lý do phát hành lại',
    reasonPlaceholder: 'Hãy chọn lý do phát hành lại',
    confirm: 'Phát hành lại',
  },
  /** 라벨 일괄 출력(사용자 지시 2026-10-29) — 발행한 그림을 모아 보고 인쇄한다. */
  labelPreview: {
    title: 'In nhãn',
    seq: (issueSeq: number): string => `lượt ${String(issueSeq)}`,
    print: 'In',
  },
  /** 되돌리기 어려운 액션이라 확인을 한 단계 둔다. 무엇이 일어나는지 먼저 밝힌다. */
  deactivate: {
    title: 'Ngừng sử dụng vị trí',
    caption: 'Đối tượng ngừng sử dụng',
    question: 'Bạn có muốn ngừng sử dụng vị trí này không?',
    warehouseQuestion: 'Bạn có muốn ngừng sử dụng kho này không?',
    description: 'Không xóa. Ngừng sử dụng thì không chọn được ở công việc mới.',
    confirm: 'Ngừng sử dụng',
    count: (count: number): string =>
      count > 1 ? `${String(count)} vị trí sẽ cùng ngừng sử dụng.` : '1 vị trí sẽ ngừng sử dụng.',
    warehouseTitle: 'Ngừng sử dụng kho',
    warehouseLine: 'Không chọn được kho này ở công việc mới.',
    stockLeft: (itemCount: number, lotCount: number): string =>
      `Tồn kho còn lại: ${String(itemCount)} mặt hàng, ${String(lotCount)} LOT`,
    stockCheckFailed: 'Không kiểm tra được tồn kho.',
  },
  activate: {
    title: 'Dùng lại vị trí',
    caption: 'Đối tượng dùng lại',
    question: 'Bạn có muốn dùng lại vị trí này không?',
    warehouseQuestion: 'Bạn có muốn dùng lại kho này không?',
    confirm: 'Dùng lại',
    count: (count: number): string =>
      count > 1 ? `${String(count)} vị trí sẽ cùng được dùng lại.` : '1 vị trí sẽ được dùng lại.',
    warehouseTitle: 'Dùng lại kho',
  },
};
