import type { ko } from '../ko';
import type { Translated } from './translated';

/**
 * W-06-03 불량·원인코드 2계층 마스터. 두 탭이 문구 한 벌을 그대로 나눠 쓴다 —
 * 탭마다 달라지는 말은 `tabs`·`filters`에만 있다.
 *
 * 계층의 단은 `cấp`, 대분류는 `cấp lớn`, 상세는 `chi tiết` 으로 한 벌로 맞춘다.
 */
export const defectCauseCode: Translated<typeof ko.defectCauseCode> = {
  title: 'Mã lỗi · mã nguyên nhân',
  breadcrumbRoot: 'Chất lượng',
  tabs: {
    defect: 'Mã lỗi',
    mapping: 'Liên kết mã lỗi - công đoạn',
  },
  panes: {
    list: (tab: string): string => `Danh sách ${tab}`,
    form: (tab: string): string => `Đăng ký · sửa ${tab}`,
    mapping: 'Ánh xạ mã lỗi chi tiết theo công đoạn',
  },
  actions: {
    addCategory: 'Thêm cấp lớn',
    addCategoryTarget: 'Cấp lớn',
    addChild: 'Thêm mã cấp dưới',
  },
  actionReasons: {
    addChildNeedsCategory: 'Thêm chi tiết chỉ dùng được sau khi chọn một cấp lớn.',
    parentLockedByChildren:
      'Cấp lớn này có mã chi tiết bên dưới nên không đổi được cấp lớn bên trên.',
    codeLockedReferenced: 'Mã này đã được dùng trong hồ sơ khác nên không thể đổi.',
  },
  loading: {
    codes: 'Đang tải danh sách mã',
    codeDetail: 'Đang tải thông tin mã',
    mapping: 'Đang tải ánh xạ công đoạn',
  },
  /** 서버가 목록을 잘라 내려보냈을 때. 잘림을 감추지 않고 조건을 좁힐 방법을 함께 알린다. */
  listTruncated: (shown: number, total: number): string =>
    `Hiển thị ${shown} trong tổng số ${total}. Hãy thu hẹp điều kiện rồi tra cứu.`,
  optionsTruncated:
    'Chỉ hiển thị một phần danh sách chọn. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách chọn. Chỉ hiển thị giá trị đang lưu.',
  /** 상위가 목록에 없는 코드를 모으는 그룹. 감추면 사용자는 코드가 사라진 줄 안다. */
  groupHeaderOrphan: 'Mã không tìm được cấp trên',
  categoryWarning:
    'Cấp lớn là trục dùng chung toàn công ty. Thêm vào thì mọi hiện trường đều dùng, hãy cân nhắc kỹ.',
  parentListProvisional: 'Danh sách cấp lớn là tạm thời, có thể thay đổi sau khi chốt.',
  empty: {
    codeNoneTitle: 'Chưa đăng ký mã nào',
    codeNoneDescription: 'Hãy đăng ký cấp lớn đầu tiên bằng «Thêm cấp lớn».',
    codeNoMatchTitle: 'Không có kết quả khớp điều kiện',
    codeNoMatchDescription: 'Hãy giảm bớt hoặc đặt lại điều kiện rồi tra cứu lại.',
    codeNotSelected: 'Hãy chọn mã ở bên trái hoặc bắt đầu bằng «Thêm cấp lớn»',
    codeNotSelectedTitle: 'Hãy chọn mã',
    codeNotSelectedDescription: 'Chọn trong danh sách thì thông tin chi tiết sẽ hiện ra.',
    mappingNoneTitle: 'Không có mã lỗi chi tiết để ánh xạ',
    mappingNoneDescription: 'Hãy đăng ký mã chi tiết dưới cấp lớn ở tab mã lỗi trước.',
    processNoneTitle: 'Không có công đoạn để ánh xạ',
    processNoneDescription:
      'Hãy đăng ký công đoạn sẽ dùng ở tab dữ liệu gốc công đoạn của màn hình Routing trước.',
  },
  filters: {
    label: 'Điều kiện tra cứu mã lỗi',
    defectSearchLabel: 'Tìm mã lỗi',
    defectSearchPlaceholder: 'Nhập mã lỗi hoặc tên lỗi',
    usage: 'Chọn trạng thái sử dụng',
    chipRemoveIncludeInactive: 'Bỏ điều kiện gồm cả mục ngừng dùng',
    disposition: 'Chọn loại xử lý',
    process: 'Tìm công đoạn',
    all: 'Tất cả',
  },
  fields: {
    code: 'Mã',
    name: 'Tên',
    parent: 'Cấp lớn bên trên',
    isActive: 'Sử dụng',
    kind: 'Phân loại',
    defectCode: 'Mã lỗi',
    defectName: 'Tên lỗi',
    disposition: 'Loại xử lý',
    process: 'Công đoạn',
    nameKo: 'Tên tiếng Hàn',
    nameVi: 'Tên tiếng Việt',
    referenceCount: 'Hồ sơ đã dùng',
  },
  picker: {
    title: (tab: string): string => `Tìm ${tab}`,
    keywordLabel: 'Từ khóa',
    search: 'Tìm',
    cancel: 'Hủy',
    pick: 'Chọn',
    searching: 'Đang tìm.',
    noResult: 'Không tìm thấy mã.',
    searchFailed: 'Không tìm được mã. Hãy thử lại.',
    select: 'Chọn',
    clear: (tab: string): string => `Xóa tìm ${tab}`,
  },
  processPicker: {
    title: 'Tìm công đoạn',
    placeholder: 'Nhập mã công đoạn hoặc tên công đoạn',
    code: 'Mã công đoạn',
    name: 'Tên công đoạn',
    fieldPlaceholder: 'Nhập công đoạn',
    clear: 'Xóa tìm công đoạn',
  },
  tree: {
    collapse: 'Thu gọn mã cấp dưới',
    expand: 'Mở rộng mã cấp dưới',
    collapseAll: 'Thu gọn tất cả',
    expandAll: 'Mở rộng tất cả',
  },
  usage: {
    label: 'Lọc theo trạng thái sử dụng',
    active: 'Sử dụng',
    inactive: 'Ngừng dùng',
    count: (label: string, count: number): string => `${label} ${String(count)}`,
  },
  listColumns: {
    defectCode: 'Mã lỗi',
    defectName: 'Tên lỗi',
    kind: 'Phân loại',
    isActive: 'Sử dụng',
    manage: 'Quản lý',
    linkedProcesses: 'Công đoạn liên kết',
  },
  mappingView: {
    searchLabel: 'Tìm mã lỗi',
    searchPlaceholder: 'Nhập mã lỗi hoặc tên lỗi',
    rowHeader: 'Mã lỗi · Tên',
    categoryLabel: 'Chọn cấp lớn',
    linkLabel: 'Lọc theo trạng thái liên kết',
    processLabel: 'Chọn công đoạn',
    linked: 'Ánh xạ',
    unlinked: 'Bỏ ánh xạ',
    noMatchTitle: 'Không có mã lỗi khớp điều kiện',
    noMatchDescription: 'Hãy rút gọn từ khóa hoặc đặt lại rồi tìm lại.',
    counts: (defects: number, processes: number): string =>
      `${String(defects)} mã lỗi chi tiết · ${String(processes)} công đoạn`,
    filterLabel: 'Điều kiện tra cứu liên kết công đoạn',
    processSearchLabel: 'Công đoạn',
    processSearchPlaceholder: 'Mã · tên công đoạn',
    processListLabel: 'Danh sách công đoạn',
    processName: 'Công đoạn',
    processCode: 'Mã công đoạn',
    linkedColumn: 'Mã lỗi liên kết',
    linkedOf: (linked: number, total: number): string => `${String(linked)} / ${String(total)}`,
    processNoMatchTitle: 'Không có công đoạn khớp điều kiện',
    detailLabel: 'Chi tiết công đoạn',
    pickTitle: 'Hãy chọn công đoạn',
    pickHint: 'Chọn trong danh sách để xem mã lỗi cần liên kết.',
    linkedHead: 'Liên kết',
    codesTitle: 'Mã lỗi',
    viewLabel: 'Xem theo trạng thái liên kết',
    viewAll: 'Tất cả',
    viewLinked: 'Đã liên kết',
    viewUnlinked: 'Chưa liên kết',
    groupLinked: (linked: number, total: number): string =>
      `Đã liên kết ${String(linked)}/${String(total)} mã cấp dưới`,
  },
  detail: {
    title: (tab: string): string => `Chi tiết ${tab}`,
    edit: 'Sửa',
    chipActive: 'Sử dụng',
    chipInactive: 'Ngừng dùng',
    kindCategory: 'Cấp lớn',
    kindChild: 'Chi tiết',
    childrenTitle: 'Mã cấp dưới',
    childrenNone: 'Chưa có mã cấp dưới nào.',
    processesTitle: 'Công đoạn liên kết',
    processesNone: 'Chưa liên kết công đoạn nào.',
    goMapping: 'Sửa ở tab liên kết công đoạn',
    processName: 'Công đoạn',
    processCode: 'Mã công đoạn',
    childCountValue: (count: number): string => `${String(count)} mã`,
  },
  dialog: {
    createCategoryTitle: (tab: string): string => `Thêm cấp lớn ${tab}`,
    createChildTitle: (tab: string): string => `Thêm chi tiết ${tab}`,
    editTitle: (tab: string): string => `Sửa ${tab}`,
    defectCodePlaceholder: 'Nhập mã lỗi',
    defectNamePlaceholder: 'Nhập tên lỗi',
    nameKoPlaceholder: 'Nhập tên tiếng Hàn',
    nameViPlaceholder: 'Nhập tên tiếng Việt',
  },
  values: {
    /** 사용 유무 칸 값 — 목록 · 상세 모두 Y · N(사용자 지시 2026-12-09, 단말 관리와 같다). */
    yes: 'Y',
    no: 'N',
    active: 'Đang dùng',
    inactive: 'Ngừng dùng',
    noParent: 'Không có (cấp lớn)',
    /** 미사용 항목을 선택지에 남길 때 라벨 뒤에 붙인다. */
    inactiveSuffix: ' (ngừng dùng)',
    disposition: { REWORKABLE: 'Có thể làm lại', SCRAP: 'Hủy bỏ' },
    dispositionNone: 'Chưa chọn',
    referenceCount: (count: number): string => `${String(count)} bản ghi`,
    processCount: (count: number): string => `${String(count)} công đoạn`,
    empty: '—',
    /** 그룹 머리글 — 대분류의 코드와 명칭을 함께 낸다. */
    groupHeader: (code: string, name: string): string => `${code} · ${name}`,
  },
  validation: {
    required: 'Đây là mục bắt buộc.',
    codeBlank: 'Mã không được chỉ gồm khoảng trắng.',
    parentSelfReference: 'Không chỉ định chính nó làm cấp trên được.',
    parentMustBeCategory: 'Cấp trên chỉ chỉ định được cấp lớn. Phân cấp tối đa 2 bậc.',
    parentBlockedByChildren:
      'Có mã cấp dưới nên không chỉ định được cấp trên. Phân cấp tối đa 2 bậc.',
  },
  /** 되돌리기 어려운 액션이라 확인을 한 단계 둔다. 무엇이 일어나는지 먼저 밝힌다. */
  deactivate: {
    title: 'Ngừng sử dụng mã lỗi',
    caption: 'Đối tượng ngừng sử dụng',
    question: 'Bạn có muốn ngừng sử dụng mã lỗi này không?',
    description:
      'Ngừng sử dụng thì không chọn được mã này ở công việc mới. Dữ liệu cũ vẫn được giữ.',
    confirm: 'Ngừng sử dụng',
    /* 목록이 잘렸으면 하위 건수가 실제보다 적을 수 있어 「표시된 목록 기준」이라는 단서를 함께 남긴다. */
    childCount: (count: number): string => `Có ${String(count)} mã cấp dưới được liên kết.`,
  },
  activate: {
    title: 'Dùng lại mã lỗi',
    caption: 'Đối tượng dùng lại',
    question: 'Bạn có muốn dùng lại mã lỗi này không?',
    description: 'Dùng lại thì có thể chọn lại mã này ở công việc mới.',
    confirm: 'Dùng lại',
  },
  mapping: {
    assigned: 'Đã ánh xạ',
    notAssigned: 'Chưa ánh xạ',
    partial: 'Ánh xạ một phần',
    saved: 'Đã áp dụng ánh xạ công đoạn',
    truncated:
      'Danh sách mã lỗi hoặc công đoạn chỉ hiển thị một phần nên không sửa được toàn bộ ánh xạ.',
  },
};
