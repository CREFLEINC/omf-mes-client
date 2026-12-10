import type { ko } from '../ko';
import type { Translated } from './translated';

/**
 * W-05-13 툴/금형/지그 마스터 관리. 테이블 이름은 금형이지만 담는 것은 모든 도구라,
 * 문구는 「툴」의 말(`công cụ`)을 쓰고 금형(`khuôn`)은 캐비티 자리에서만 선다.
 */
export const toolMaster: Translated<typeof ko.toolMaster> = {
  paneTitle: 'Danh sách công cụ',
  actions: {
    addTool: 'Tạo công cụ',
    addToolTarget: 'Công cụ',
    importTools: 'Tải lên Excel',
  },
  import: {
    title: 'Tải lên Excel công cụ',
    partialWarningTitle: 'Tải lên không hoàn tác toàn bộ',
    partialWarning:
      'Dòng thành công vẫn được đăng ký, chỉ dòng thất bại quay lại. Tải lên sai cũng không có cách hoàn tác nên hãy kiểm tra tệp trước.',
    noLabelNote: 'Tải lên chỉ tạo dòng dữ liệu gốc. Nhãn không được phát hành.',
    plantLabel: 'Nhà máy đích',
    plantPlaceholder: 'Hãy chọn nhà máy',
    plantRequired: 'Hãy chọn nhà máy cần tải lên trước.',
    fileLabel: 'Tệp Excel công cụ',
    filePlaceholder: 'Chọn tệp',
    submit: 'Tải lên',
    resultTitle: 'Kết quả tải lên',
    succeeded: (count: number): string => `Đã đăng ký ${count} mục.`,
    failed: (count: number): string => `${count} mục thất bại.`,
    allSucceeded: 'Không có dòng nào thất bại.',
    noneSucceeded: 'Không có dòng nào được đăng ký.',
    /** ⛔ 엑셀 행 번호라고 말하지 않는다 — 아는 것은 「몇 번째 자료 줄인가」뿐이다. */
    rowLabel: (dataRowNumber: number): string => `Dòng dữ liệu thứ ${dataRowNumber}`,
    rowNote: 'Là số thứ tự dòng dữ liệu, không tính dòng tiêu đề.',
    fields: {
      row: 'Dòng',
      key: 'Giá trị định danh',
      reason: 'Lý do',
    },
    keyUnknown: 'Không có giá trị định danh',
  },
  loading: {
    tools: 'Đang tải danh sách công cụ',
    detail: 'Đang tải chi tiết công cụ',
  },
  detail: {
    title: 'Chi tiết công cụ',
    edit: 'Sửa',
    notSelectedTitle: 'Hãy chọn công cụ',
    notSelectedDescription: 'Chọn trong danh sách thì thông tin chi tiết sẽ hiển thị.',
    labels: {
      activeCavityReason: 'Lý do giảm cavity',
      pmTriggerType: 'Tiêu chí bảo trì',
      nextPmDate: 'Bảo trì kế tiếp',
    },
  },
  /* ⛔ 「못 받았다」와 가른다 — 사용자가 할 일이 다르다(omf-all-around#52). */
  typeOptionsEmpty: 'Chưa có giá trị loại công cụ · Hãy đăng ký trong mã chung',
  optionsTruncated:
    'Danh sách lựa chọn chỉ hiển thị một phần. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách lựa chọn. Chỉ hiển thị giá trị đang lưu.',
  empty: {
    noneTitle: 'Chưa đăng ký công cụ nào',
    noneDescription: 'Đăng ký công cụ thì sẽ hiện ở đây.',
    noMatchTitle: 'Không có công cụ khớp điều kiện',
    noMatchDescription: 'Hãy bớt điều kiện hoặc đặt lại rồi tra cứu lại.',
  },
  filters: {
    searchLabel: 'Tìm công cụ',
    searchPlaceholder: 'Mã công cụ hoặc tên công cụ',
    plantAll: 'Tất cả nhà máy',
    typeAll: 'Tất cả loại',
    /** 적정타수가 비면 사용 가능 타수도 초과율도 셀 수 없다 — 채울 것을 세는 자리다. */
    /** 체크칸 무리의 이름표 — 기본 조회 조건과 갈라 읽히게 한다. */
    extraLabel: 'Bộ lọc thêm',
    guaranteedMissingOnly: 'Chưa đặt số nhát dập đảm bảo',
    pmDueOnly: 'Chỉ mục đến hạn bảo trì phòng ngừa',
    sortLabel: 'Sắp xếp',
    sort: {
      shotUsageDesc: 'Tỷ lệ vượt cao trước',
      nextPmAsc: 'Ngày dự kiến kế tiếp sớm trước',
      code: 'Theo mã',
    },
    chipRemoveGuaranteedMissing: 'Bỏ điều kiện «chỉ mục chưa có số nhát dập đảm bảo»',
    chipRemovePmDue: 'Bỏ điều kiện «chỉ mục đến hạn bảo trì phòng ngừa»',
    chipRemoveIncludeInactive: 'Bỏ điều kiện gồm cả mục ngừng dùng',
  },
  fields: {
    toolCode: 'Mã công cụ',
    toolName: 'Tên công cụ',
    toolType: 'Loại công cụ',
    plant: 'Nhà máy',
    status: 'Trạng thái vận hành',
    pm: 'Bảo trì phòng ngừa',
    availableShotCount: 'Số nhát dập khả dụng',
    shotUsageRatio: 'Tỷ lệ vượt',
    cavityCount: 'Số khoang khuôn',
    activeCavityCount: 'Số cavity sử dụng',
    activeCavityReason: 'Lý do giảm cavity sử dụng',
    guaranteedShotCount: 'Số nhát dập đảm bảo',
    currentShotCount: 'Số nhát dập lũy kế',
    pmTriggerType: 'Tiêu chí đánh giá bảo trì phòng ngừa',
    pmCycleInterval: 'Khoảng chu kỳ bảo trì phòng ngừa',
    pmCycleUnit: 'Đơn vị chu kỳ bảo trì phòng ngừa',
    lastPmDate: 'Ngày bảo trì phòng ngừa gần nhất',
    nextPmDate: 'Ngày dự kiến bảo trì phòng ngừa kế tiếp',
    labelIssueCount: 'Số lần đã phát hành nhãn',
    isActive: 'Sử dụng',
    pmCycle: 'Chu kỳ bảo trì phòng ngừa',
  },
  form: {
    /** 창의 세 구획 — 「고칠 값 → 예방보전 설정 → 보기만 하는 값」 차례로 읽힌다. */
    sections: {
      basic: 'Thông tin cơ bản',
      pm: 'Thiết lập bảo trì phòng ngừa',
      status: 'Trạng thái hiện tại',
    },
    createTitle: 'Đăng ký công cụ',
    editTitle: 'Sửa công cụ',
    plantPlaceholder: 'Hãy chọn nhà máy',
    typePlaceholder: 'Hãy chọn loại công cụ',
    cycleUnitPlaceholder: 'Hãy chọn đơn vị chu kỳ',
    codePlaceholder: 'Hãy nhập mã công cụ',
    namePlaceholder: 'Hãy nhập tên công cụ',
    cavityCountPlaceholder: 'Hãy nhập số khoang khuôn',
    activeCavityCountPlaceholder: 'Để trống nếu dùng toàn bộ cavity',
    activeCavityReasonPlaceholder: 'VD: Cavity số 4 bị tắc',
    guaranteedShotCountPlaceholder: 'Hãy nhập số nhát dập đảm bảo',
    guaranteedShotCountInfo:
      'Nếu để trống, hệ thống sẽ không tính hạn bảo trì phòng ngừa theo số lần dập.',
    pmTriggerTypePlaceholder: 'Hãy chọn tiêu chí đánh giá bảo trì phòng ngừa',
    pmCycleIntervalPlaceholder: 'Hãy nhập khoảng chu kỳ bảo trì phòng ngừa',
    labelIssued: (count: number): string => `${count} lần`,
  },
  /** 계약이 네 값과 뜻을 함께 못박았다 — 화면이 지어낸 값이 아니다. */
  pmTrigger: {
    shot: 'Số nhát dập',
    date: 'Ngày',
    both: 'Số nhát dập và ngày',
    none: 'Không thực hiện',
  },
  pmCycleUnit: {
    day: 'Ngày',
    month: 'Tháng',
  },
  retire: {
    deactivateTitle: 'Ngừng sử dụng công cụ',
    deactivateCaption: 'Đối tượng ngừng sử dụng',
    deactivateQuestion: 'Bạn có muốn ngừng sử dụng công cụ này không?',
    deactivateImpact:
      'Kết quả mà công cụ này để lại vẫn giữ nguyên, chỉ khi chọn mới thì nó không còn trong danh sách.',
    deactivateNotReversibleHere:
      'Không xóa. Nhưng màn hình này không có cách bật lại, muốn hoàn tác thì phải nhờ người phụ trách.',
    deactivateConfirm: 'Ngừng sử dụng',
    disposeTitle: 'Thanh lý công cụ',
    disposeCaption: 'Đối tượng thanh lý',
    disposeQuestion: 'Bạn có muốn thanh lý công cụ này không?',
    /** 사용 중지와 다른 축이다 — 그것은 감추는 것이고 이것은 자산이 끝난 것이다. */
    disposeImpact:
      'Đây là xử lý khác với ngừng sử dụng. Ngừng sử dụng là ẩn khỏi danh sách, còn thanh lý là tài sản đã kết thúc.',
    disposeNotReversible:
      'Không thể hoàn tác. Sau khi thanh lý thì tải lại cũng không mở được chỉnh sửa.',
    disposeConfirm: 'Xử lý thanh lý',
    referenceCount: (count: number): string => `Có ${count} dữ liệu tham chiếu đến công cụ này.`,
    referenceNone: 'Không có dữ liệu nào tham chiếu đến công cụ này.',
    /** ⛔ 모르는 것을 「없다」로 그리지 않는다. */
    referenceUnknown: 'Không đếm được số dữ liệu tham chiếu đến công cụ này.',
    labelIssued: (count: number): string =>
      `Nhãn của công cụ này đã phát hành ${count} lần và đang ở hiện trường.`,
  },
  /** ⭐ 감추지 않고 「왜 여기서 못 하는지」를 말한다. */
  actionReasons: {
    alreadyInactive: 'Công cụ này đã ngừng sử dụng.',
    alreadyDisposed: 'Công cụ này đã thanh lý.',
    targetUnknown: 'Chưa tải được thông tin công cụ.',
    disposeUnavailable:
      'Danh sách giá trị trạng thái tài sản chưa sẵn sàng nên chưa thể xử lý thanh lý.',
  },
  validation: {
    required: 'Mục bắt buộc.',
    codeBlank: 'Không thể tạo mã công cụ chỉ bằng khoảng trắng.',
    cavityPositiveInteger: 'Hãy nhập số khoang khuôn là số nguyên từ 1 trở lên.',
    activeCavityRange: 'Số cavity sử dụng phải là số nguyên từ 1 đến số cavity.',
    guaranteedPositiveInteger:
      'Hãy nhập số nhát dập đảm bảo là số nguyên từ 1 trở lên. Không có thì để trống.',
    cycleRequired: 'Đã đưa ngày vào tiêu chí đánh giá thì hãy nhập cả khoảng chu kỳ và đơn vị.',
    intervalPositiveInteger: 'Hãy nhập khoảng chu kỳ là số nguyên từ 1 trở lên.',
  },
  shots: {
    guaranteedMissing: 'Không có số nhát dập đảm bảo',
    notCalculable: 'Không tính được',
    percent: (ratio: string): string => `${ratio}%`,
  },
  /** ⛔ 「판정 없음」과 「도래 전」은 다른 말이다 — 앞은 모르는 것이고 뒤는 정상이다. */
  pm: {
    notRequired: 'Không phải đối tượng',
    due: 'Đến hạn',
    dueByAxis: (axis: string): string => `Đến hạn theo ${axis}`,
    beforeDue: 'Chưa đến hạn',
    unknown: 'Không có đánh giá',
    /** 배지 문장 가운데에만 서므로 소문자로 둔다. */
    axis: {
      shot: 'số nhát dập',
      date: 'ngày',
    },
  },
};
