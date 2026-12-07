import type { ko } from '../ko';
import type { Translated } from './translated';

/**
 * W-06-02 검사기준 등록. 샘플 비율의 라벨과 검증 문구는 단위 `%`를 그대로 담는다 —
 * 단위를 지우면 30을 30개로 읽는다(#201).
 */
export const inspectionStandard: Translated<typeof ko.inspectionStandard> = {
  panes: {
    plan: 'Tiêu chuẩn kiểm tra',
    version: 'Danh sách phiên bản',
    planForm: 'Thông tin tiêu chuẩn',
    versionForm: 'Thông tin phiên bản',
    items: 'Hạng mục kiểm tra',
    listCollapse: 'Thu gọn danh sách',
    listExpand: 'Mở rộng danh sách',
  },
  actions: {
    reactivate: 'Sử dụng lại',
    activateConfirm: 'Sử dụng lại',
    copy: 'Sao chép',
    /* 검사 항목 · 도면 탭의 바닥 단추 — 작성 중 버전에 담을 뿐이고 확정해야 반영된다(사용자 지시 · #227). */
    tempSave: 'Lưu tạm',
    prevPage: 'Trước',
    nextPage: 'Sau',
    goFirstPage: 'Về trang đầu',
    excelUpload: 'Tải lên Excel',
    addPlan: 'Thêm tiêu chuẩn',
    addPlanTarget: 'Tiêu chuẩn',
    createVersion: 'Đăng ký phiên bản',
    newRevision: 'Phát hành phiên bản mới',
    confirm: 'Xác nhận',
    obsolete: 'Ngừng dùng',
    obsoleteVersion: 'Ngừng dùng phiên bản',
    reactivateVersion: 'Sử dụng lại phiên bản',
    discard: 'Hủy bản nháp',
    compareVersions: 'So sánh phiên bản',
    addItem: 'Thêm hạng mục',
    /** 검사 항목 표 제목 줄 오른쪽 「+ 항목」 — 목록 「+ 기준」과 같은 단추(사용자 지시 2026-12-07). */
    addItemTarget: 'Hạng mục',
    /* 행 안의 아이콘 버튼은 보이는 글자가 없다 — 표시 번호를 함께 넣어야 행마다 이름이 갈린다. */
    editItem: (displayNo: number): string => `Sửa hạng mục số ${String(displayNo)}`,
    removeItem: (displayNo: number): string => `Xóa hạng mục số ${String(displayNo)}`,
  },
  actionReasons: {
    /* 계약의 Routing 조회가 품목을 필수 쿼리로 둔다 — 품목을 비우면 고를 라우팅 자체가 없다. */
    routingNeedsItem: 'Chọn mặt hàng thì routing sẽ hiển thị.',
    /* 발행하면 새 버전이 선택돼 지금 버전을 떠난다 — 저장하지 않은 편집은 그때 사라진다. */
    newVersionBlockedByUnsaved:
      'Việc phát hành phiên bản mới không thực hiện được khi còn thay đổi chưa lưu. Hãy lưu hoặc hủy trước.',
    /* 작성중 판은 기준당 하나만 둔다(#196). */
    newVersionBlockedByDraft: (planVersion: number): string =>
      `Phiên bản ${String(planVersion)} đang được soạn. Hãy xác nhận hoặc hủy soạn.`,
    confirmNeedsDraft:
      'Việc xác nhận chỉ thực hiện được với phiên bản đang soạn. Muốn thay đổi thì hãy phát hành phiên bản mới.',
    /* 계약이 항목 1건 이상을 요구한다(위반 시 400 LINE_REQUIRED) — 화면이 먼저 막고 사유를 밝힌다. */
    confirmNeedsItems:
      'Việc xác nhận chỉ thực hiện được sau khi đã lưu ít nhất 1 hạng mục kiểm tra.',
    confirmBlockedByUnsaved:
      'Việc xác nhận không thực hiện được khi còn thay đổi chưa lưu. Hãy lưu hoặc hủy trước.',
    obsoleteNeedsConfirmed:
      'Việc ngừng dùng chỉ thực hiện được với phiên bản đã xác nhận. Hãy xác nhận trước.',
    discardNeedsDraft:
      'Chỉ hủy bản nháp được với phiên bản đang soạn. Phiên bản đã xác nhận thì hãy ngừng dùng.',
    /** 여러 컨트롤이 공유하는 안내라 무엇에 대한 안내인지로 시작한다. */
    transitionNeedsVersion:
      'Việc xác nhận · ngừng dùng chỉ thực hiện được sau khi đã đăng ký phiên bản.',
    /*
     * 확정·사용 중지 버전에서는 검사 항목도 잠긴다. 여러 컨트롤이 공유하는 안내라
     * 컨트롤 이름이 아니라 무엇에 대한 안내인지로 시작한다.
     */
    versionLocked:
      'Hạng mục kiểm tra chỉ sửa được ở phiên bản đang soạn. Muốn thay đổi thì hãy phát hành phiên bản mới.',
  },
  /**
   * 서버가 코드로만 알려 주는 거부 사유의 화면 문구.
   * 서버 문구가 비어 있어도 무엇을 하라는 안내가 남아야 한다.
   */
  serverErrors: {
    confirmedVersionRequired:
      'Việc phê duyệt chỉ thực hiện được khi có phiên bản đã xác nhận. Hãy xác nhận phiên bản trước.',
    lineRequired: 'Việc xác nhận chỉ thực hiện được sau khi đã lưu ít nhất 1 hạng mục kiểm tra.',
  },
  /** 확정·사용 중지 버전의 편집 잠금 안내. 「어떻게 풀 것인가」를 함께 담는다. */
  stateLock: {
    title: 'Đây là phiên bản hiện không sửa được',
    confirmed:
      'Phiên bản đã xác nhận thì không sửa được. Muốn thay đổi thì hãy phát hành phiên bản mới.',
    obsolete:
      'Phiên bản đã ngừng dùng thì không sửa được. Muốn thay đổi thì hãy phát hành phiên bản mới.',
  },
  dialog: {
    deactivateTitle: 'Ngừng sử dụng tiêu chuẩn kiểm tra',
    deactivateCaption: 'Đối tượng ngừng sử dụng',
    deactivateQuestion: 'Bạn có muốn ngừng sử dụng tiêu chuẩn kiểm tra không?',
    activateTitle: 'Sử dụng lại tiêu chuẩn kiểm tra',
    activateCaption: 'Đối tượng sử dụng lại',
    activateQuestion: 'Bạn có muốn sử dụng lại tiêu chuẩn kiểm tra không?',
    activateDescription: 'Sử dụng lại thì có thể áp dụng tiêu chuẩn này cho lần kiểm tra mới.',
    deactivateDescription:
      'Khi ngừng dùng, tiêu chuẩn sẽ không áp dụng được cho lần kiểm tra mới. Thông tin tiêu chuẩn kiểm tra không bị xóa.',
    confirmTitle: 'Xác nhận phiên bản',
    confirmCaption: 'Đối tượng xác nhận',
    confirmQuestion: 'Xác nhận phiên bản này?',
    confirmDescription:
      'Đã xác nhận thì phiên bản này không sửa được nữa. Muốn thay đổi thì phải phát hành phiên bản mới.',
    obsoleteTitle: 'Ngừng dùng phiên bản',
    obsoleteCaption: 'Đối tượng ngừng sử dụng',
    obsoleteQuestion: 'Ngừng dùng phiên bản này?',
    obsoleteDescription:
      'Khi ngừng dùng, phiên bản sẽ không áp dụng cho lần kiểm tra mới. Dữ liệu hiện có vẫn được giữ, và có thể dùng lại khi cần.',
    reactivateVersionTitle: 'Sử dụng lại phiên bản',
    reactivateVersionCaption: 'Đối tượng sử dụng lại',
    reactivateVersionQuestion: 'Sử dụng lại phiên bản này?',
    reactivateVersionDescription:
      'Sử dụng lại thì phiên bản này trở lại là phiên bản xác nhận và được áp dụng cho lần kiểm tra mới.',
    discardTitle: 'Hủy soạn phiên bản',
    discardCaption: 'Đối tượng hủy soạn',
    discardQuestion: 'Hủy phiên bản đang soạn này?',
    discardDescription:
      'Phiên bản này và các hạng mục kiểm tra sẽ bị xóa, không khôi phục được. Thay đổi chưa lưu cũng mất.',
    itemCreateTitle: 'Thêm hạng mục kiểm tra',
    itemEditTitle: 'Sửa hạng mục kiểm tra',
    numericSpecTitle: 'Nhập tiêu chuẩn số',
    /*
     * 순서 컬럼에 유일 제약이 있어 행 단위 저장이 성립하지 않는다 —
     * 이 창의 확인은 표에만 반영된다는 사실을 감추지 않는다.
     */
    itemLocalNote: 'Bấm Xác nhận thì thêm vào danh sách, bấm Lưu thì mới áp dụng chính thức.',
    planCodePlaceholder: 'Để trống để tự động cấp mã',
    planPlaceholders: {
      inspectionPlanName: 'Nhập tên tiêu chuẩn',
      inspectionType: 'Chọn loại kiểm tra',
    },
    versionPlaceholders: {
      samplingMethod: 'Chọn phương pháp lấy mẫu',
      aqlInspectionLevel: 'Chọn mức kiểm tra AQL',
      samplingRatio: 'Nhập tỷ lệ lấy mẫu',
      samplingQty: 'Nhập số lượng mẫu',
      aqlValueSelect: 'Chọn AQL',
      aqlValue: 'Nhập AQL',
      acceptanceNumber: 'Nhập số chấp nhận',
      rejectionNumber: 'Nhập số bác bỏ',
    },
    guideTextPlaceholder: 'Nhập hướng dẫn',
    itemPlaceholders: {
      inspectionItemCode: 'Để trống để tự động cấp mã',
      inspectionItemName: 'Nhập tên hạng mục',
      dataType: 'Chọn kiểu dữ liệu',
      uom: 'Chọn đơn vị',
      targetValue: 'Nhập giá trị mục tiêu',
      lowerLimit: 'Nhập giới hạn dưới',
      upperLimit: 'Nhập giới hạn trên',
      inspectionMethod: 'Chọn phương pháp kiểm tra',
      defaultInspectionEquipment: 'Chọn dụng cụ kiểm tra',
      measurementCount: 'Nhập số lần đo',
    },
    requiredFlagLabel: 'Hạng mục kiểm tra bắt buộc',
    automaticJudgmentLabel: 'Sử dụng tự động phán định',
  },
  /** 되돌리기 어려운 상태 변경은 일반 저장과 구별해 방금 끝난 일을 그대로 말한다. */
  result: {
    deactivated: 'Đã ngừng sử dụng tiêu chuẩn kiểm tra.',
    activated: 'Đã sử dụng lại tiêu chuẩn kiểm tra.',
    copied:
      'Đã tạo bản sao tiêu chuẩn kiểm tra. Phiên bản đang soạn — hãy kiểm tra nội dung rồi xác nhận.',
    confirmed: 'Đã xác nhận phiên bản.',
    obsoleted: 'Đã ngừng dùng phiên bản.',
    reactivated: 'Đã sử dụng lại phiên bản.',
    discarded: 'Đã hủy phiên bản đang soạn.',
  },
  import: {
    title: 'Tải lên Excel tiêu chuẩn kiểm tra',
    partialWarning:
      'Khi tải lên, mỗi tiêu chuẩn tạo phiên bản mới và xác nhận ngay, không thể hủy hàng loạt.',
    guideHeaderRow: 'Dòng đầu của trang tính thứ nhất được dùng làm tiêu đề.',
    guideRequiredColumns: 'Cột bắt buộc: mã tiêu chuẩn, mã hạng mục, tên hạng mục',
    guideTckt: 'Cũng có thể tải lên tệp Bảng tiêu chuẩn kiểm tra (TCKT) hiện có.',
    fileLabel: 'Tệp Excel',
    fileHint: '.xlsx · có thể chọn nhiều tệp',
    filePlaceholder: 'Thêm tệp',
    fileRequired: 'Hãy chọn tệp cần tải lên trước.',
    fileCount: (count: number): string => `Đã chọn ${String(count)} tệp`,
    removeFile: (name: string): string => `Bỏ ${name}`,
    progress: (done: number, total: number): string =>
      `Đã xử lý ${String(done)}/${String(total)} tệp. Đừng đóng cửa sổ.`,
    formatGuide: 'Hướng dẫn định dạng Excel',
    submit: 'Tải lên',
    retry: 'Thử lại tệp thất bại',
    summary: (total: number, succeeded: number, failed: number): string =>
      `Tổng ${String(total)} · Thành công ${String(succeeded)} · Thất bại ${String(failed)}`,
    status: {
      pending: 'Chờ',
      running: 'Đang xử lý',
      success: 'Thành công',
      failed: 'Thất bại',
      partial: 'Thất bại một phần',
      unknown: 'Cần kiểm tra',
    },
    criteriaCounts: (succeeded: number, failed: number): string =>
      `Tiêu chuẩn thành công ${String(succeeded)} · thất bại ${String(failed)}`,
    failureLine: (key: string, reason: string): string => `${key} · ${reason}`,
    keyUnknown: 'Không có mã tiêu chuẩn',
    confirmFailed: (key: string, reason: string): string =>
      `${key} · Đã tải lên nhưng chưa xác nhận được: ${reason}`,
    partialNote:
      'Có tiêu chuẩn đã thành công nên bỏ khỏi thử lại. Hãy tải riêng các tiêu chuẩn thất bại.',
    unknownNote:
      'Lỗi khi xử lý nên chưa xác nhận được kết quả. Một số tiêu chuẩn có thể đã được áp dụng nên bỏ khỏi thử lại. Hãy kiểm tra trong danh sách.',
    confirmNote:
      'Phiên bản chưa xác nhận vẫn ở trạng thái đang soạn. Hãy kiểm tra và xác nhận trong danh sách.',
  },
  filters: {
    versionStatus: 'Chọn trạng thái',
    versionStatusAll: 'Tất cả',
    versionStatuses: { draft: 'Đang soạn', confirmed: 'Đã xác nhận', obsolete: 'Ngừng dùng' },
    chipVersionStatus: (label: string): string => `Trạng thái: ${label}`,
    chipRemoveVersionStatus: 'Bỏ điều kiện trạng thái',
    inspectionType: 'Chọn loại kiểm tra',
    typeAll: 'Tất cả loại',
    chipKeyword: (value: string): string => `Từ khóa: ${value}`,
    chipInspectionType: (label: string): string => `Loại kiểm tra: ${label}`,
    chipRemoveKeyword: 'Bỏ điều kiện từ khóa',
    chipRemoveInspectionType: 'Bỏ điều kiện loại kiểm tra',
    usageSelect: 'Chọn trạng thái sử dụng',
    usageLabel: 'Sử dụng',
    usageActive: 'Đang dùng',
    usageInactive: 'Ngừng dùng',
    usageCount: (label: string, count: number): string => `${label} ${String(count)}`,
    item: 'Mặt hàng',
    itemPlaceholder: 'Chọn mặt hàng',
    itemClear: 'Xóa điều kiện mặt hàng',
    all: 'Tất cả',
    chipItem: (label: string): string => `Mặt hàng: ${label}`,
    chipRemoveItem: 'Bỏ điều kiện mặt hàng',
  },
  /** IQC 기준 상세의 품목 검사 수준 칸 — 검사 수준 설정 화면을 합쳤다(omf-all-around#357). */
  itemLevel: {
    label: 'Mức kiểm tra',
    unset: 'Chưa chỉ định',
    loadFailed: 'Không tải được',
    /** 기본 정보 수정 창 — 수준을 바꾸면 나오는 사유 칸(선택 · 이력에 남는다). */
    reason: 'Lý do thay đổi',
    reasonPlaceholder: 'Nhập lý do (không bắt buộc)',
    historyTitle: 'Lịch sử thay đổi mức kiểm tra',
    historyLink: 'Lịch sử thay đổi',
  },
  detail: {
    title: 'Chi tiết tiêu chuẩn kiểm tra',
    createTitle: 'Đăng ký tiêu chuẩn kiểm tra',
    createMode: 'Cách đăng ký',
    createNew: 'Tạo mới',
    createCopy: 'Sao chép tiêu chuẩn có sẵn',
    copySourcePlan: 'Tiêu chuẩn gốc',
    copySourceVersion: 'Phiên bản gốc',
    copySourcePick: 'Chọn tiêu chuẩn cần sao chép',
    copyTitle: 'Sao chép tiêu chuẩn kiểm tra',
    copyNote: (version: number): string =>
      `Sao chép thiết lập và hạng mục kiểm tra của phiên bản ${String(version)}. Không sao chép bản vẽ.`,
    chipActive: 'Sử dụng',
    chipInactive: 'Ngừng dùng',
    editBasic: 'Sửa thông tin cơ bản',
    itemUnset: 'Chưa chỉ định mặt hàng',
    pqcSkipOn: 'Áp dụng',
    pqcSkipOff: 'Không áp dụng',
    close: 'Đóng',
    defaultSkipLabel: 'Có bỏ qua mặc định',
    rohsLabel: 'RoHS',
    activeLabel: 'Trạng thái sử dụng',
  },
  versionSection: {
    inspectionMethodText: 'Phương pháp kiểm tra',
    inspectionMethodPlaceholder: 'Phương pháp kiểm tra (vd: Kiểm tra bằng mắt)',
    inspectionCondition: 'Điều kiện kiểm tra',
    sampleSize: 'Số mẫu',
    sampleSizeValue: (n: string, c: string): string => `n=${n}, C=${c}`,
    sampleRatioValue: (ratio: string, c: string): string => `${ratio}%, C=${c}`,
    sampleAll: 'Toàn bộ',
    sampleQtyN: 'Mẫu n',
    acceptanceC: 'Chấp nhận C',
    conditionsTitle: 'Điều kiện vận hành',
    /* 검사 안내 문구(#252). */
    guideText: 'Hướng dẫn',
    guideTooLong: (max: number): string => `Tối đa ${max.toLocaleString()} ký tự.`,
    samplingByRatio: 'Tỷ lệ (%)',
    samplingByQty: 'Số lượng',
    samplingBasis: 'Chọn cách lấy mẫu',
    samplingBasisLocked:
      'Kiểm tra toàn bộ không nhập mẫu. Đổi phương thức sang lấy mẫu thì mới chọn được.',
    samplingQtyValue: (qty: string): string => `${qty} cái`,
    aqlByLot: 'Tính theo bảng AQL dựa trên số lượng LOT',
    title: 'Phiên bản tiêu chuẩn kiểm tra',
    sampling: 'Lấy mẫu',
    effectivePeriod: 'Thời hạn hiệu lực',
    itemsTitle: (count: number): string => `Hạng mục kiểm tra (${String(count)})`,
    tabItems: 'Hạng mục kiểm tra',
    settingsTitle: 'Thiết lập theo phiên bản',
    settingsBlockTitle: 'Cài đặt phiên bản',
    rowItemsCount: (count: number): string => `(${String(count)})`,
    rowDrawings: 'Bản vẽ kiểm tra',
    rowDrawingsCount: (count: number): string => `(${String(count)})`,
    rowGuide: 'Chỉ thị kiểm tra',
    guideNoneTitle: 'Chưa có chỉ thị',
    history: 'Lịch sử phiên bản',
    drawingsLoading: 'Đang tải bản vẽ',
    drawingsNone: 'Chưa có bản vẽ',
    drawingAlt: (index: number): string => `Bản vẽ ${String(index)}`,
    drawingPrev: 'Bản vẽ trước',
    drawingNext: 'Bản vẽ sau',
    drawingAdd: 'Thêm bản vẽ',
    drawingRemove: 'Xóa bản vẽ',
    drawingRemoveOf: (index: number): string => `Xóa bản vẽ ${String(index)}`,
    drawingReplace: 'Thay bản vẽ',
    drawingReplaceOf: (index: number): string => `Thay bản vẽ ${String(index)}`,
    drawingRemoveTitle: 'Xóa bản vẽ',
    drawingRemoveBody: (index: number): string => `Bạn có muốn xóa bản vẽ ${String(index)} không?`,
    drawingRemoveNote: 'Chỉ xóa khỏi phiên bản đang soạn, không ảnh hưởng đến các phiên bản khác.',
    drawingRemoveConfirm: 'Xóa',
    drawingFileInvalid: 'Chỉ tải lên được hình PNG·JPEG.',
    drawingFileTooLarge: 'Chỉ tải lên được hình tối đa 10MB.',
    /* 이미 붙은 도면과 내용이 같은 그림(#227). */
    drawingDuplicate: 'Bản vẽ đã được đăng ký.',
    drawingDuplicateFile: (name: string): string =>
      `Không thể thêm tệp ${name} vì đã được đăng ký.`,
    /* 그림이 아니거나 큰 파일 — 제목이 까닭을 말한다. */
    drawingRejectedFile: (name: string): string => `Không thể thêm tệp ${name}.`,
    notSet: 'Chưa thiết lập',
  },
  listColumns: {
    versionStatus: 'Trạng thái',
    item: 'Mặt hàng',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    active: 'Trạng thái sử dụng',
  },
  compare: {
    title: 'So sánh phiên bản',
    base: 'Phiên bản gốc',
    target: 'Phiên bản so sánh',
    settingsTitle: 'So sánh thiết lập phiên bản',
    itemsTitle: 'So sánh hạng mục kiểm tra',
    legendChanged: 'Đã đổi',
    legendAdded: 'Đã thêm',
    legendRemoved: 'Đã xóa',
    count: (count: number): string => `Tổng ${String(count)}`,
    fieldColumn: 'Mục',
    statusColumn: 'Trạng thái',
    itemColumn: 'Hạng mục kiểm tra',
    changesColumn: 'Thay đổi',
    added: 'Thêm',
    removed: 'Xóa',
    changed: 'Thay đổi',
    same: 'Giống',
    hideSame: 'Ẩn hạng mục giống nhau',
    noItemDiff: 'Không có hạng mục kiểm tra nào thay đổi.',
    noItems: 'Cả hai phiên bản đều không có hạng mục kiểm tra.',
    yes: 'Có',
    no: 'Không',
    change: (label: string, before: string, after: string): string =>
      `${label}: ${before} → ${after}`,
    needTwo: 'Chỉ so sánh được khi có từ 2 phiên bản trở lên.',
    loading: 'Đang tải phiên bản để so sánh',
  },
  history: {
    title: 'Lịch sử thay đổi',
    occurredAt: 'Thời điểm',
    performedBy: 'Người xử lý',
    action: 'Loại',
    changes: 'Nội dung thay đổi',
    created: 'Tạo phiên bản',
    revised: 'Phát hành phiên bản mới',
    settingsSaved: 'Thiết lập phiên bản',
    itemsSaved: 'Hạng mục kiểm tra',
    confirmed: 'Xác nhận',
    obsoleted: 'Ngừng dùng',
    reactivated: 'Sử dụng lại',
    discarded: 'Hủy soạn',
    updated: 'Sửa',
    unknownUser: (userId: number): string => `Người dùng #${String(userId)}`,
    system: 'Hệ thống',
    itemAdded: 'Thêm hạng mục',
    itemRemoved: 'Xóa hạng mục',
    itemField: (code: string, label: string): string => `${code} · ${label}`,
    none: 'Chưa có lịch sử thay đổi',
    noneDescription: 'Được ghi lại khi lưu · xác nhận · ngừng dùng · sử dụng lại phiên bản.',
    loading: 'Đang tải lịch sử thay đổi',
    range: '1 năm gần nhất',
  },
  editMode: {
    start: 'Sửa',
    editing: 'Đang sửa',
    chip: (version: number) => `Đang sửa phiên bản ${version}`,
    changed: (count: number) => `${count} ô đã đổi — dòng vàng`,
    invalid: 'Hãy sửa các ô màu đỏ rồi lưu tạm.',
  },
  inline: {
    cellLabel: (no: number, field: string) => `Hạng mục ${no} ${field}`,
    moveRow: (no: number) => `Đổi thứ tự hạng mục ${no} — kéo hoặc Alt + mũi tên lên / xuống`,
    rowMoved: (no: number, total: number) => `Đã chuyển đến vị trí ${no} / ${total}`,
    tolPlus: 'Dung sai +',
    tolMinus: 'Dung sai −',
    count: 'Đo',
    judgmentAuto: 'Tự động',
    judgmentManual: 'Thủ công',
    code: 'Mã',
    dataType: 'Loại',
    uom: 'Đơn vị',
    method: 'Phương pháp',
    equipment: 'Thiết bị',
    required: 'Bắt buộc',
    no: 'No',
    item: 'Hạng mục kiểm tra',
    lower: 'Dưới',
    upper: 'Trên',
    okNg: 'OK / NG',
    noSpec: (kind: string) => `Hạng mục ${kind} — không có quy cách`,
  },
  versionBar: {
    label: 'Phiên bản',
    menu: 'Phiên bản',
    openList: 'Danh sách phiên bản',
    close: 'Đóng',
  },
  picker: {
    title: 'Tìm tiêu chuẩn kiểm tra',
    keywordLabel: 'Từ khóa',
    keywordPlaceholder: 'Nhập mã tiêu chuẩn hoặc tên tiêu chuẩn',
    search: 'Tìm',
    cancel: 'Hủy',
    pick: 'Chọn',
    searching: 'Đang tìm.',
    noResult: 'Không tìm thấy tiêu chuẩn kiểm tra.',
    searchFailed: 'Không tìm được tiêu chuẩn kiểm tra. Hãy thử lại.',
    columns: {
      select: 'Chọn',
      code: 'Mã tiêu chuẩn',
      name: 'Tên tiêu chuẩn',
    },
  },
  loading: {
    plans: 'Đang tải danh sách tiêu chuẩn kiểm tra',
    planDetail: 'Đang tải thông tin tiêu chuẩn',
    versions: 'Đang tải danh sách phiên bản',
    versionDetail: 'Đang tải thông tin phiên bản',
    items: 'Đang tải hạng mục kiểm tra',
  },
  optionsTruncated:
    'Chỉ hiển thị một phần danh sách chọn. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách chọn. Chỉ hiển thị giá trị đang lưu.',
  empty: {
    planNoneTitle: 'Chưa đăng ký tiêu chuẩn kiểm tra',
    planNoneDescription: 'Hãy đăng ký tiêu chuẩn kiểm tra đầu tiên bằng «Thêm tiêu chuẩn».',
    planNoMatchTitle: 'Không có tiêu chuẩn kiểm tra khớp điều kiện',
    planNoMatchDescription: 'Hãy giảm bớt hoặc đặt lại điều kiện rồi tra cứu lại.',
    /* 결과는 있는데 이 쪽에만 없다 — 「등록된 것이 없다」로 내면 사실과 다른 안내가 된다. */
    beyondLastTitle: 'Trang này không có kết quả',
    beyondLastDescription: 'Hãy chuyển về trang đầu.',
    planNotSelected: 'Hãy chọn tiêu chuẩn kiểm tra trong danh sách trước',
    detailNotSelectedTitle: 'Hãy chọn tiêu chuẩn kiểm tra',
    detailNotSelectedDescription: 'Chọn trong danh sách để hiển thị thông tin chi tiết.',
    versionNoneTitle: 'Chưa đăng ký phiên bản',
    versionNoneDescription: 'Hãy tạo phiên bản đầu tiên bằng «Đăng ký phiên bản».',
    versionNotSelected: 'Hãy chọn phiên bản',
    versionNotSelectedDescription:
      'Thông tin tiêu chuẩn kiểm tra của phiên bản đã chọn sẽ hiển thị.',
    itemNoneTitle: 'Chưa đăng ký hạng mục kiểm tra',
    itemNoneDescription: 'Hãy đăng ký hạng mục kiểm tra.',
  },
  fields: {
    spec: 'Quy cách',
    inspectionPlanCode: 'Mã tiêu chuẩn',
    inspectionPlanName: 'Tên tiêu chuẩn',
    inspectionType: 'Loại kiểm tra',
    item: 'Mặt hàng',
    process: 'Công đoạn',
    routing: 'Routing',
    defaultSkip: 'Bỏ qua mặc định',
    active: 'Sử dụng',
    planVersion: 'Phiên bản',
    status: 'Trạng thái',
    effectiveFrom: 'Hiệu lực từ',
    effectiveTo: 'Hiệu lực đến',
    samplingMethod: 'Phương pháp lấy mẫu',
    /* 단위를 라벨에 박는다 — 받는 값이 백분율인데 라벨이 그것을 말하지 않으면 30을 30개로 읽는다(#201). */
    samplingRatio: 'Tỷ lệ lấy mẫu (%)',
    samplingQty: 'Số lượng mẫu',
    aqlValue: 'AQL',
    aqlInspectionLevel: 'Mức kiểm tra AQL',
    /** 합격·불합격 판정 개수는 AQL 표의 Ac·Re 다 — 검사 결과 건수가 아니다. */
    acceptanceNumber: 'Số chấp nhận',
    rejectionNumber: 'Số bác bỏ',
    inspectionFrequency: 'Chu kỳ kiểm tra',
    frequencyIntervalValue: 'Giá trị chu kỳ',
    frequencyIntervalUom: 'Đơn vị chu kỳ',
    guideText: 'Hướng dẫn',
    sequence: 'Thứ tự',
    /** 표의 「항목」 열 — 코드와 이름을 한 칸에 담는다. `item`(품목)과 다른 것이다. */
    itemSpec: 'Hạng mục',
    dataType: 'Kiểu dữ liệu',
    target: 'Mục tiêu',
    limitRange: 'Phạm vi',
    measurementCount: 'Số lần đo',
    judgment: 'Đánh giá',
    /** 행 안의 수정·삭제 열. 머리글이 없으면 보조기술이 열의 뜻을 읽을 수 없다. */
    rowActions: 'Chỉnh sửa',
    inspectionItemCode: 'Mã hạng mục',
    inspectionItemName: 'Tên hạng mục',
    uom: 'Đơn vị',
    targetValue: 'Giá trị mục tiêu',
    lowerLimit: 'Giới hạn dưới',
    upperLimit: 'Giới hạn trên',
    inspectionMethod: 'Phương pháp kiểm tra',
    defaultInspectionEquipment: 'Dụng cụ kiểm tra',
    requiredFlag: 'Bắt buộc',
    automaticJudgment: 'Đánh giá tự động',
  },
  values: {
    /* 검사값 유형 BOOLEAN 의 화면 이름 — 공통코드 「불리언」 대신(사용자 지시 2026-12-07). */
    booleanDataType: 'Đạt / Không đạt',
    /* 공정 · 라우팅을 비운 선택지(사용자 시안 · #208). */
    notSelected: 'Không chọn',
    /* 다른 자료가 쓰는 기준의 코드 잠금 안내(사용자 시안 · #208). */
    codeInUseLocked: 'Không thể thay đổi mã đang được sử dụng.',
    /** 값이 없는 칸. 빈 칸으로 두면 자료가 없는 것인지 화면이 빠뜨린 것인지 구분되지 않는다. */
    empty: '—',
    inactiveSuffix: ' (ngừng dùng)',
    /** 「전 품목 공통 기준」. 계약이 품목 널을 허용한다 — 빈 칸으로 두면 빠뜨린 것처럼 보인다. */
    allItems: 'Chung mọi mặt hàng',
    pickItem: 'Hãy chọn mặt hàng',
    active: 'Đang dùng',
    inactive: 'Ngừng dùng',
    /*
     * 검사 유형 3값. 약어(IQC·PQC·OQC)는 계약이 정한 코드라 옮기지 않고,
     * 괄호 안 풀이만 옮긴다 — `screens/inspection-standard/code-options.ts`가 짝이다.
     */
    inspectionTypes: {
      iqc: 'IQC (kiểm tra đầu vào)',
      pqc: 'PQC (kiểm tra công đoạn)',
      oqc: 'OQC (kiểm tra xuất hàng)',
    },
    samplingMethods: {
      fullInspection: 'Kiểm tra toàn bộ',
      sampleByUnit: 'Lấy mẫu (theo sản phẩm)',
      sampleByLot: 'Lấy mẫu (theo LOT)',
      aql: 'Lấy mẫu AQL',
    },
    aqlLevels: {
      'G-I': 'Thông thường G-I',
      'G-II': 'Thông thường G-II',
      'G-III': 'Thông thường G-III',
      'S-1': 'Đặc biệt S-1',
      'S-2': 'Đặc biệt S-2',
      'S-3': 'Đặc biệt S-3',
      'S-4': 'Đặc biệt S-4',
    } as Record<string, string>,
    routingOption: (code: string, version: number): string => `${code} · Rev ${String(version)}`,
    routingSummary: (code: string, version: number): string =>
      `Mã ${code} · Phiên bản Rev ${String(version)}`,
    version: (planVersion: number): string => `Phiên bản ${String(planVersion)}`,
    draft: 'Đang soạn',
    confirmed: 'Đã xác nhận',
    obsolete: 'Ngừng dùng',
    none: 'Không có',
    /** 「코드 · 이름」. 코드가 앞에 온다 — 중복 검증의 대상이라 훑을 수 있어야 한다. */
    itemLabel: (code: string, name: string): string => `${code} · ${name}`,
    planRowLabel: (type: string, planName: string): string => `${type}, ${planName}`,
    /** 목표·하한~상한·단위를 한 칸에 담는다. 없는 값은 지어내지 않고 자리를 비워 표기한다. */
    range: (lower: string, upper: string): string => `${lower}~${upper}`,
  },
  validation: {
    required: 'Đây là mục bắt buộc.',
    planCodeBlank: 'Mã tiêu chuẩn không được chỉ gồm khoảng trắng.',
    planNameBlank: 'Tên tiêu chuẩn không được chỉ gồm khoảng trắng.',
    effectiveRangeReversed: 'Hiệu lực đến phải bằng hoặc sau Hiệu lực từ.',
    /* 계약 CHECK > 0 — 0 은 「없음」이 아니라 위반이다. */
    rejectionNumberInvalid: 'Số bác bỏ phải là số lớn hơn 0.',
    /* 계약 CHECK ≥ 0 — 0 은 허용된다. 불합격판정개수와 규칙이 다르다. */
    acceptanceNumberInvalid: 'Số chấp nhận phải là số từ 0 trở lên.',
    /* 계약 exclusiveMinimum: 0 · maximum: 100. 라벨과 같은 말을 쓴다 — 단위 `%`를 빼지 않는다. */
    samplingRatioInvalid: 'Tỷ lệ lấy mẫu (%) phải là giá trị lớn hơn 0 và nhỏ hơn hoặc bằng 100.',
    samplingRatioRequired: 'Với phương thức lấy mẫu, hãy nhập tỷ lệ lấy mẫu (%) hoặc số lượng mẫu.',
    samplingQtyBoth: 'Chỉ nhập một trong tỷ lệ lấy mẫu (%) hoặc số lượng mẫu.',
    samplingQtyInvalid: 'Số lượng mẫu phải là số nguyên từ 1 trở lên.',
    /* 계약이 버전 내 유일 제약을 두지 않았다 — 중복이 저장되면 측정 기록의 임자를 가릴 수 없다. */
    itemCodeDuplicated: 'Mã hạng mục này đã có trong phiên bản này. Hãy nhập mã khác.',
    /* 계약 ck_inspection_limits — 데이터베이스가 막는다. 먼저 막는 것이 사용자에게 이롭다. */
    limitsReversed: 'Giới hạn trên phải bằng hoặc lớn hơn giới hạn dưới.',
    /* 계약 CHECK > 0. 측정 횟수는 표본 번호의 상한이라 정수여야 한다. */
    measurementCountInvalid: 'Số lần đo phải là số nguyên từ 1 trở lên.',
    /* 경고이지 차단이 아니다 — 관리 한계와 규격 한계가 다른 경우가 업무상 정상이다. */
    targetOutOfRange:
      'Giá trị mục tiêu nằm ngoài khoảng giới hạn dưới~giới hạn trên. Hãy kiểm tra xem có đúng ý định không.',
  },
  /** 쪽 이동. 번호 목록을 두지 않는다 — 조건을 좁히는 것이 정상 경로다. */
  pageNav: {
    label: 'Chuyển trang',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / Tổng ${String(total)}`,
    /** 이 쪽에 보일 것이 없을 때. 범위를 지어내지 않고 전체 건수만 밝힌다. */
    totalOnly: (total: number): string => `Tổng ${String(total)}`,
  },
};
