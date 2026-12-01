import type { ko } from '../ko';
import type { Translated } from './translated';

/**
 * W-06-01 Routing(공정) 등록·관리. `Routing`·`Rev`는 계약이 쓰는 말이라 옮기지 않는다.
 *
 * 상태 문구(작성중·확정·폐기)는 화면이 매핑해서 고른다 — 매핑의 정본은
 * screens/routing/routing-status.ts 한 곳이다.
 */
export const routing: Translated<typeof ko.routing> = {
  title: 'Routing (công đoạn)',
  breadcrumbRoot: 'Quản lý dữ liệu gốc',
  panes: {
    itemList: 'Danh sách mặt hàng',
    revision: 'Danh sách Rev',
    header: 'Thông tin Routing',
    operations: 'Dòng công đoạn',
    processList: 'Danh sách công đoạn',
    processForm: 'Chi tiết công đoạn',
  },
  card: {
    title: 'Lộ trình công đoạn',
    tabsLabel: 'Chi tiết lộ trình công đoạn',
    settingsTab: 'Thiết lập',
    historyTab: 'Quản lý lịch sử',
    /** 설정 탭 맨 아래 취소 · 저장 · 확정 · 폐기 줄(#231). */
    actionsLabel: 'Nút chỉnh sửa',
    operationsTitle: 'Cấu thành công đoạn',
    operationsCount: (count: number): string => `${count}`,
    revisionChip: (revision: string, status: string): string => `${revision} · ${status}`,
    draftNotice: 'Rev đang soạn chưa được dùng cho lệnh sản xuất. Phải xác nhận thì mới áp dụng.',
  },
  actions: {
    viewDetailLabel: (revision: string): string => `Xem chi tiết ${revision}`,
    editPqcPlan: 'Sửa tiêu chuẩn kiểm tra',
    registerPqcPlan: 'Đăng ký tiêu chuẩn kiểm tra',
    newRevision: 'Phát hành Rev mới',
    createRouting: 'Đăng ký Routing',
    addOperation: 'Thêm công đoạn',
    addProcess: 'Thêm công đoạn',
    editProcess: 'Sửa',
    activateProcess: 'Dùng lại',
    /** 공정 수정 팝업 제목 — 목록 행 끝 [수정]으로 연다(#360). */
    editProcessTitle: 'Sửa công đoạn',
    confirm: 'Xác nhận',
    obsolete: 'Hủy bỏ',
    discard: 'Hủy bản nháp',
    dependencies: 'Thiết lập trước sau',
    compareRevisions: 'So sánh Rev',
    changeHistory: 'Lịch sử thay đổi',
    /* 행 안의 아이콘 버튼은 보이는 글자가 없다 — 표시 번호를 함께 넣어야 행마다 이름이 갈린다. */
    editOperation: (displayNo: number): string => `Sửa công đoạn số ${displayNo}`,
    removeOperation: (displayNo: number): string => `Xóa công đoạn số ${displayNo}`,
  },
  actionReasons: {
    dependenciesBlockedByUnsaved:
      'Không thể thiết lập trước sau khi còn dòng công đoạn chưa lưu. Hãy lưu hoặc hủy công đoạn trước.',
    dependenciesNeedOperations: 'Cần lưu ít nhất 2 công đoạn mới thiết lập được trước sau.',
    removeBlockedWhileCheckingDependencies:
      'Đang kiểm tra quan hệ trước sau. Hãy thử lại sau giây lát.',
    removeBlockedByDependencyLoadError:
      'Không tải được quan hệ trước sau nên không xác nhận được có xóa được hay không. Hãy tải lại trang rồi thử lại.',
    removeBlockedByDependencies: (relations: string): string =>
      `Công đoạn này đang có quan hệ trước sau (${relations}). Hãy xóa quan hệ đó ở [Thiết lập trước sau] trước rồi mới xóa công đoạn.`,
    compareRevisionsUnavailable:
      'Việc so sánh Rev hiện chưa thể thực hiện. Khi chức năng so sánh sẵn sàng thì có thể dùng nút này.',
    changeHistoryUnavailable:
      'Lịch sử thay đổi hiện chưa thể xem. Khi chức năng tra cứu sẵn sàng thì có thể dùng nút này.',
    /** 계약이 라인 1건 이상을 요구한다(위반 시 400 LINE_REQUIRED) — 화면이 먼저 막고 사유를 밝힌다. */
    confirmNeedsOperations:
      'Việc xác nhận chỉ thực hiện được sau khi đã đăng ký ít nhất 1 công đoạn.',
    confirmNeedsDraft:
      'Việc xác nhận chỉ thực hiện được với Rev đang soạn. Muốn thay đổi thì hãy phát hành Rev mới.',
    /* 확정하면 그 Rev는 더 이상 수정할 수 없다 — 저장하지 않은 편집을 잃기 전에 막는다. */
    confirmBlockedByUnsaved:
      'Việc xác nhận không thực hiện được khi còn thay đổi chưa lưu. Hãy lưu hoặc hủy trước.',
    obsoleteNeedsConfirmed:
      'Việc hủy bỏ chỉ thực hiện được với Rev đã xác nhận. Hãy xác nhận trước.',
    /* 발행하면 새 판이 선택돼 지금 판을 떠난다 — 저장하지 않은 편집은 그때 사라진다. */
    newRevisionBlockedByUnsaved:
      'Việc phát hành Rev mới không thực hiện được khi còn thay đổi chưa lưu. Hãy lưu hoặc hủy trước.',
    /** 첫 Rev 등록 폼이 열려 있는 동안. 여러 컨트롤이 공유하는 안내라 무엇에 대한 안내인지로 시작한다. */
    transitionNeedsRouting: 'Việc xác nhận · hủy bỏ chỉ thực hiện được sau khi đã đăng ký Routing.',
    /*
     * 확정·폐기 Rev에서는 공정 라인도 잠긴다. 여러 컨트롤이 공유하는 안내라
     * 컨트롤 이름이 아니라 무엇에 대한 안내인지로 시작한다.
     */
    operationsLocked:
      'Dòng công đoạn chỉ sửa được ở Rev đang soạn. Muốn thay đổi thì hãy phát hành Rev mới.',
    /* 라인을 저장하면 헤더도 다시 불러온다 — 저장하지 않은 헤더 편집을 조용히 잃지 않도록 먼저 막는다. */
    operationsSaveBlockedByHeader:
      'Việc lưu công đoạn không thực hiện được khi thông tin Routing còn thay đổi chưa lưu. Hãy lưu hoặc hủy trước.',
    operationsSaveBlockedByInvalid:
      'Việc lưu công đoạn không thực hiện được khi còn công đoạn chưa nhập xong. Hãy sửa công đoạn đó trong bảng.',
  },
  discard: {
    title: 'Có thay đổi chưa lưu',
    body: 'Nếu chuyển đi bây giờ, thông tin Routing và công đoạn đã sửa ở Rev này sẽ mất vì chưa lưu. Muốn giữ lại, hãy bấm «Tiếp tục sửa» rồi lưu.',
    bodyCreating:
      'Nếu chuyển đi bây giờ, nội dung đăng ký Rev đầu tiên đã nhập sẽ mất vì chưa lưu. Muốn giữ lại, hãy bấm «Tiếp tục sửa» rồi đăng ký.',
    bodyProcess:
      'Nếu chuyển đi bây giờ, thông tin công đoạn đã nhập sẽ không được lưu và bị mất. Để giữ lại, hãy bấm «Tiếp tục chỉnh sửa» rồi lưu.',
    stay: 'Tiếp tục sửa',
    confirm: 'Chuyển mà không lưu',
  },
  filters: {
    searchLabel: 'Tìm mặt hàng',
    all: 'Tất cả',
    processSearchLabel: 'Tìm công đoạn',
  },
  loading: {
    items: 'Đang tải danh sách mặt hàng',
    revisions: 'Đang tải danh sách Rev',
    header: 'Đang tải thông tin Routing',
    operations: 'Đang tải dòng công đoạn',
    processes: 'Đang tải danh sách công đoạn',
    processDetail: 'Đang tải chi tiết công đoạn',
  },
  optionsTruncated:
    'Chỉ hiển thị một phần danh sách chọn. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách chọn. Chỉ hiển thị giá trị đang lưu.',
  empty: {
    itemNoneTitle: 'Chưa đăng ký mặt hàng',
    itemNoneDescription: 'Khi mặt hàng được đăng ký thì có thể chọn trong danh sách này.',
    itemNoMatchTitle: 'Không có mặt hàng khớp điều kiện',
    itemNoMatchDescription: 'Hãy giảm bớt hoặc đặt lại điều kiện rồi tra cứu lại.',
    itemNotSelected: 'Hãy chọn mặt hàng',
    revisionNoneTitle: 'Chưa đăng ký Rev',
    revisionNoneDescription: 'Hãy tạo Rev đầu tiên bằng «Đăng ký Routing».',
    revisionNotSelected: 'Hãy chọn phiên bản sửa đổi',
    operationNoneTitle: 'Chưa đăng ký công đoạn',
    operationNoneDescription: 'Hãy đăng ký công đoạn đầu tiên bằng «Thêm công đoạn».',
    processNoneTitle: 'Chưa đăng ký công đoạn',
    processNoneDescription: 'Hãy đăng ký công đoạn đầu tiên bằng «Thêm công đoạn».',
    processNoMatchTitle: 'Không có công đoạn khớp điều kiện',
    processNoMatchDescription: 'Hãy giảm bớt hoặc đặt lại điều kiện rồi tra cứu lại.',
    processNotSelected: 'Hãy chọn công đoạn hoặc thêm công đoạn mới',
  },
  fields: {
    item: 'Mặt hàng',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    routingCode: 'Mã Routing',
    revision: 'Rev',
    status: 'Trạng thái',
    /** 이력 관리 표 — 확정 일시(#231). */
    confirmedAt: 'Thời điểm xác nhận',
    defaultRevision: 'Rev mặc định',
    /** 품목 목록 열 — 최신 Rev · 그 상태 · 발행한 Rev 수(#231). */
    latestRevision: 'Rev mới nhất',
    progressStatus: 'Tiến độ',
    revisionCount: 'Số Rev',
    operationNo: 'Thứ tự',
    process: 'Công đoạn',
    processCode: 'Mã công đoạn',
    processName: 'Tên công đoạn',
    processType: 'Loại công đoạn',
    isActive: 'Trạng thái sử dụng',
    /** 목록 행 끝 단추 열(사용 중지/재사용 · 수정 · #360). */
    manage: 'Quản lý',
    operationName: 'Tên công đoạn',
    managedItems: 'Hạng mục quản lý',
    /** 단위를 라벨에 적는다 — 값만 보고는 분·초를 구분할 수 없다. */
    standardCycleTimeSec: 'C/T tiêu chuẩn (giây)',
    /** 허용 범위를 라벨에 적는다 — 퍼센트로 오입력하면 100배가 조용히 통과한다. */
    standardYieldRate: 'Tỷ lệ đạt tiêu chuẩn (%)',
    pqcPlan: 'Tiêu chuẩn PQC',
    /** 행 안의 수정·삭제 열. 머리글이 없으면 보조기술이 열의 뜻을 읽을 수 없다. */
    rowActions: 'Chỉnh sửa',
  },
  /** 공정 라인의 관리 플래그 7종. 표에서는 켜진 것의 이름만 이어 낸다. */
  operationFlags: {
    mesManaged: 'Quản lý MES',
    materialInputManaged: 'Quét nạp vật tư',
    productionResultManaged: 'Quản lý sản lượng',
    inspectionManaged: 'Quản lý kiểm tra',
    outputLotRequired: 'Bắt buộc LOT đầu ra',
    equipmentRequired: 'Bắt buộc thiết bị',
    moldRequired: 'Bắt buộc khuôn',
    isOutsourced: 'Công đoạn thuê ngoài',
  },
  compare: {
    title: 'So sánh Rev',
    base: 'Rev gốc',
    target: 'Rev so sánh',
    headerTitle: 'So sánh thông tin cơ bản',
    operationsTitle: 'So sánh cấu thành công đoạn',
    fieldColumn: 'Mục',
    processColumn: 'Công đoạn',
    changesColumn: 'Thay đổi',
    detailColumn: 'Nội dung thay đổi',
    added: 'Thêm',
    removed: 'Xóa',
    changed: 'Thay đổi',
    same: 'Giống',
    hideSame: 'Ẩn công đoạn giống nhau',
    noDiff: 'Không có công đoạn thay đổi.',
    noOperations: 'Cả hai Rev đều không có công đoạn.',
    count: (count: number): string => `Tổng ${String(count)}`,
    loading: 'Đang tải Rev để so sánh',
  },
  history: {
    title: 'Lịch sử thay đổi',
    range: '1 năm gần nhất',
    occurredAt: 'Thời điểm',
    performedBy: 'Người xử lý',
    action: 'Loại',
    changeField: 'Mục thay đổi',
    before: 'Trước',
    after: 'Sau',
    created: 'Đăng ký lộ trình',
    revised: 'Phát hành Rev mới',
    discarded: 'Hủy bản nháp',
    headerSaved: 'Sửa thông tin cơ bản',
    operationsSaved: 'Sửa cấu thành công đoạn',
    dependenciesSaved: 'Sửa liên kết công đoạn',
    confirmed: 'Xác nhận',
    obsoleted: 'Hủy bỏ',
    defaultSet: 'Đặt mặc định',
    defaultUnset: 'Bỏ mặc định',
    updated: 'Sửa',
    copiedFrom: 'Bản gốc',
    operationCountLabel: 'Số công đoạn',
    countValue: (count: number): string => String(count),
    dependencyCountLabel: 'Liên kết công đoạn',
    dependencyCountValue: (count: number): string => String(count),
    operationField: (process: string, field: string): string => `${process} · ${field}`,
    operationAdded: 'Thêm công đoạn',
    operationRemoved: 'Xóa công đoạn',
    yes: 'Có',
    no: 'Không',
    unknownUser: (userId: number): string => `Người dùng #${String(userId)}`,
    system: 'Hệ thống',
    none: 'Chưa có lịch sử thay đổi',
    noneDescription: 'Được ghi lại từ khi lưu · xác nhận · hủy · đặt mặc định.',
    loading: 'Đang tải lịch sử thay đổi',
  },
  values: {
    draft: 'Đang soạn',
    confirmed: 'Đã xác nhận',
    obsolete: 'Đã hủy bỏ',
    /** 공정 마스터의 사용여부. 표의 칸과 편집 폼이 같은 말을 써야 두 자리가 갈리지 않는다. */
    active: 'Đang dùng',
    inactive: 'Ngừng dùng',
    none: 'Không có',
    moreItems: (first: string, rest: number): string => `${first} và ${rest} mục khác`,
    inputScanOff: 'Không quét vật tư',
    inputScanUsed: 'Có dùng',
    inputScanNotUsed: 'Không quét',
    inputScanWorkOrderNote:
      'W/O theo giá trị dòng công đoạn tại thời điểm phát lệnh. Rev đã xác nhận không sửa được nên không đổi sau khi phát lệnh.',
    empty: '—',
    /** 표준 수율 표시 — 화면은 퍼센트(#231). */
    percent: (value: string): string => `${value}%`,
    inactiveSuffix: ' (ngừng dùng)',
    revision: (version: number): string => `Rev ${version}`,
    /** 품목 목록 「진행 상태」 — Rev 가 하나도 없는 품목(#231). */
    unregistered: 'Chưa đăng ký',
    lockedBadge: 'Không thể sửa · thay đổi',
    dependenciesBlockedBadge: 'Cần từ 2 công đoạn',
    /** 이력 관리 — 기본 Rev 고르기 칸 · 확인 창(#231). */
    defaultSelect: 'Rev mặc định',
    defaultNone: 'Chưa chỉ định',
    defaultNoConfirmed: 'Chưa có Rev đã xác nhận',
    /** Rev 상세 보기 창 제목(#231). */
    detailTitle: (revision: string): string => `Chi tiết ${revision}`,
    setDefaultConfirm: 'Đặt làm mặc định',
    setDefaultTitle: 'Chỉ định Rev mặc định',
    setDefaultQuestion: (revision: string): string => `Chỉ định ${revision} làm Rev mặc định?`,
    setDefaultDescription: 'Nếu đang có Rev mặc định, Rev đó sẽ tự động bị bỏ mặc định.',
    setDefaultDone: 'Đã chỉ định Rev mặc định.',
    pqcPlanItem: (code: string, name: string): string => `${code} · ${name}`,
    pqcPlanNone: 'Chưa chỉ định tiêu chuẩn kiểm tra',
  },
  validation: {
    required: 'Đây là mục bắt buộc.',
    codeBlank: 'Mã Routing không được chỉ gồm khoảng trắng.',
    operationNameBlank: 'Tên công đoạn không được chỉ gồm khoảng trắng.',
    processCodeRequired: 'Hãy nhập mã công đoạn.',
    processNameRequired: 'Hãy nhập tên công đoạn.',
    processCodeBlank: 'Mã công đoạn không được chỉ gồm khoảng trắng.',
    processNameBlank: 'Tên công đoạn không được chỉ gồm khoảng trắng.',
    processTypeRequired: 'Hãy chọn loại công đoạn.',
    /** 단위가 초이고 0은 불가다 — 라벨과 같은 말을 오류에도 적어야 무엇을 고칠지 알 수 있다. */
    cycleTimeInvalid: 'C/T tiêu chuẩn phải là số theo đơn vị giây và lớn hơn 0.',
    /** 퍼센트로 넣으면 여기서 막힌다. 막지 않으면 100배 오입력이 조용히 통과한다. */
    yieldRateInvalid: 'Nhập tỷ lệ đạt tiêu chuẩn trong khoảng 0~100.',
  },
  dialog: {
    operationCreateTitle: 'Thêm công đoạn',
    operationEditTitle: 'Sửa công đoạn',
    processPlaceholder: 'Hãy chọn công đoạn',
    operationNamePlaceholder: 'Hãy nhập tên công đoạn',
    cycleTimePlaceholder: 'Hãy nhập C/T tiêu chuẩn',
    yieldRatePlaceholder: 'Hãy nhập tỷ lệ đạt tiêu chuẩn',
    processCodePlaceholder: 'Hãy nhập mã công đoạn',
    processTypePlaceholder: 'Hãy chọn loại công đoạn',
    inputScanHelp:
      'Công đoạn mới bật sẵn 「Quét nạp vật tư」. Nếu tắt, POP không nhận nạp LOT vật tư và khi chốt cuối, vật tư được nối theo thứ tự xuất kho. Bán thành phẩm của công đoạn trước luôn được nạp.',
    /* 되돌리기 어려운 전이라 무엇이 일어나는지와 그 뒤에 무엇을 할 수 있는지를 먼저 밝힌다. */
    confirmTitle: 'Xác nhận Rev',
    confirmCaption: 'Đối tượng xác nhận',
    confirmQuestion: 'Bạn có muốn xác nhận Rev này không?',
    confirmDescription:
      'Đã xác nhận thì Rev này không sửa được nữa. Muốn thay đổi thì phải phát hành Rev mới.',
    obsoleteTitle: (revision: string): string => `Hủy bỏ ${revision}`,
    obsoleteCaption: 'Đối tượng hủy bỏ',
    obsoleteQuestion: 'Bạn có muốn hủy bỏ Rev này không?',
    obsoleteDescription: 'Rev đã hủy bỏ không dùng được cho công việc mới.',
    obsoleteNote: 'Sau khi hủy bỏ, lịch sử hiện có vẫn được giữ nguyên.',
    discardTitle: (revision: string): string => `Hủy bản nháp ${revision}`,
    discardCaption: 'Đối tượng hủy bản nháp',
    discardQuestion: 'Bạn có muốn hủy bản nháp Rev này không?',
    discardDescription:
      'Rev nháp cùng cấu hình công đoạn · liên kết công đoạn sẽ bị xóa và không thể khôi phục.',
    discardDone: 'Đã hủy bản nháp.',
    confirmDone: 'Đã xác nhận.',
    obsoleteDone: 'Đã hủy bỏ.',
    processDeactivated: 'Đã ngừng sử dụng công đoạn.',
    processReactivated: 'Đã dùng lại công đoạn.',
    flagsTitle: 'Thiết lập quản lý',
    flagsSelected: (count: number): string => `Đã chọn ${String(count)}`,
    deactivateProcessTitle: 'Ngừng sử dụng công đoạn',
    deactivateProcessCaption: 'Đối tượng ngừng sử dụng',
    deactivateProcessQuestion: 'Ngừng sử dụng công đoạn này?',
    deactivateProcessDescription:
      'Sau khi ngừng sử dụng, không thể thêm công đoạn này vào quy trình công đoạn mới.',
    deactivateProcessImpact: (count: number | null): string =>
      count === null
        ? 'Không ảnh hưởng đến quy trình đã xác nhận.'
        : `Không ảnh hưởng đến quy trình đã xác nhận. Đang tham chiếu ${String(count)}.`,
    activateProcessTitle: 'Dùng lại công đoạn',
    activateProcessCaption: 'Đối tượng dùng lại',
    activateProcessQuestion: 'Dùng lại công đoạn này?',
    activateProcessDescription:
      'Khi dùng lại, có thể thêm công đoạn này vào quy trình công đoạn mới.',
  },
  dependencies: {
    title: (revision: string): string => `Liên kết công đoạn · ${revision}`,
    itemCode: (code: string): string => `Mã mặt hàng ${code}`,
    predecessor: 'Công đoạn trước',
    successor: 'Công đoạn sau',
    predecessorPlaceholder: 'Hãy chọn công đoạn trước',
    successorPlaceholder: 'Hãy chọn công đoạn sau',
    type: 'Quan hệ',
    remove: (rowNo: number): string => `Xóa quan hệ thứ ${String(rowNo)}`,
    rowField: (rowNo: number, field: string): string => `${field} dòng ${String(rowNo)}`,
    removeColumn: 'Xóa',
    add: 'Thêm quan hệ',
    operationOption: (displayNo: number, name: string): string => `${String(displayNo)}. ${name}`,
    unknownOperation: 'Công đoạn không xác định',
    loading: 'Đang tải quan hệ trước sau',
    noneTitle: 'Chưa có quan hệ trước sau',
    typesLoadFailed:
      'Không tải được danh sách loại quan hệ. Hãy thử lại. Chưa tải xong thì chưa lưu được.',
    stateLocked:
      'Rev này đã được xác nhận nên không thể đổi quan hệ trước sau. Đã tải lại danh sách — muốn đổi thì hãy phát hành Rev mới.',
    validation: {
      required: 'Hãy chọn công đoạn trước và công đoạn sau.',
      predecessorRequired: 'Hãy chọn công đoạn trước.',
      successorRequired: 'Hãy chọn công đoạn sau.',
      self: 'Không thể chọn cùng một công đoạn cho trước và sau. Hãy chọn công đoạn khác.',
      duplicate: (from: string, to: string): string =>
        `Quan hệ này đã có (${from} → ${to}). Hãy xóa một dòng.`,
      cycle: (path: string): string =>
        `Quan hệ trước sau bị vòng lặp (${path}). Hãy xóa một dòng trong đó hoặc đổi chiều.`,
    },
    discard: {
      title: 'Có quan hệ trước sau chưa lưu',
      body: 'Nếu đóng, các thay đổi quan hệ trước sau trong cửa sổ này sẽ mất.',
      stay: 'Tiếp tục sửa',
      confirm: 'Đóng không lưu',
    },
  },
};
