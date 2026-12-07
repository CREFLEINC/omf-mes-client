import type { ko } from '../ko';
import type { Translated } from './translated';

/**
 * W-CO-02 사용자·역할·권한 관리.
 *
 * ⛔ **「관리자」(`quản trị viên`)라는 낱말을 이 슬라이스에 쓰지 않는다.** 어느 역할이
 * 관리자인지 판정할 근거가 계약에 없어 화면이 그 판정을 하지 않기로 했다(계획 결정 4) —
 * 옮기면서 그 낱말을 들이면 베트남어 화면에서만 화면이 판정하는 것처럼 읽힌다.
 *
 * ⚠ **로그인 ID 는 `tên đăng nhập`.** 로그인 화면(`vi/login.ts`)이 같은 값을 그 말로 부르고,
 * 사번(`mã nhân viên`)과는 다른 것이다 — 용어집이 가른 두 말을 지킨다.
 *
 * ⚠ **역할·권한 탭의 문구는 아직 없다.** 만든 화면의 몫만 옮긴다 — 없는 화면의 라벨을 미리
 * 지으면 무엇이 렌더되는지 흐려진다.
 */
export const usersRoles: Translated<typeof ko.usersRoles> = {
  tabs: {
    label: 'Quản lý người dùng · vai trò · quyền',
    users: 'Người dùng',
    roles: 'Vai trò · quyền',
  },
  panes: {
    userList: 'Người dùng',
    userForm: 'Thông tin người dùng',
    roleAssign: 'Gán vai trò',
    dataScope: 'Phạm vi truy cập dữ liệu',
    userSettings: 'Cài đặt người dùng',
    roleList: 'Danh sách vai trò',
    roleForm: 'Thông tin chi tiết vai trò',
    permission: 'Quyền chức năng',
    roleSettings: 'Thiết lập vai trò',
  },
  actions: {
    prevPage: 'Trước',
    nextPage: 'Sau',
    goFirstPage: 'Về trang đầu',
    addUser: 'Thêm người dùng',
    addUserTarget: 'Người dùng',
    addRole: 'Thêm vai trò',
    addRoleTarget: 'Vai trò',
    resetPassword: 'Đặt lại mật khẩu',
    activate: 'Dùng lại',
    saveInfo: 'Lưu',
    saveRoles: 'Lưu',
    saveScopes: 'Lưu',
  },
  /** 비활성 사유는 **그 컨트롤의 이름으로 시작한다**(배치 규범 4). 옮긴 말에서도 앞머리를 지킨다. */
  actionReasons: {
    statusLookupLoading:
      'Trong lúc tải danh sách tình trạng làm việc thì chưa chọn được tình trạng làm việc.',
    statusLookupFailed:
      'Không tải được danh sách tình trạng làm việc. Thông tin khác vẫn lưu được và tình trạng làm việc cũ được giữ nguyên.',
    statusLookupEmpty:
      'Chưa đăng ký tình trạng làm việc nào nên không chọn được tình trạng làm việc.',
    /** ⚠ 「언젠가 풀린다」가 아니라 **보낼 자리가 없다**는 뜻이다 — 그 사실 그대로 옮긴다. */
    deactivateRoleAlreadyDone: 'Ngừng sử dụng không làm lại được với vai trò đã ngừng dùng.',
    saveNoChanges: 'Lưu chỉ bấm được khi có nội dung đã sửa.',
    addRoleNoInput: 'Thêm vai trò chỉ bấm được khi đã nhập nội dung.',
    dataScopeTargetRequired:
      'Xác nhận chỉ bấm được sau khi chọn ít nhất một trong đơn vị kinh doanh và nhà máy.',
    /** ⚠ 비운 축을 「(전체)」로 접어 판정한다 — 그 사실을 빼면 중복 사유가 설명되지 않는다. */
    dataScopeDuplicate: 'Hãy chọn sao cho không trùng với phạm vi truy cập đã đăng ký.',
  },
  /** ⛔ 참조 건수·배정 건수를 내지 않는다 — 화면이 낼 수 있는 건수가 그 뜻이 아니다. */
  dialog: {
    deactivateUserTitle: 'Ngừng sử dụng tài khoản',
    deactivateUserCaption: 'Đối tượng ngừng sử dụng',
    deactivateUserLoginId: (loginId: string): string => `ID đăng nhập: ${loginId}`,
    deactivateUserDescription: 'Bạn có muốn ngừng cho tài khoản này sử dụng hệ thống?',
    deactivateUserWarning: 'Sau khi ngừng sử dụng, không thể đăng nhập bằng tài khoản này.',
    activateUserTitle: 'Dùng lại tài khoản',
    activateUserCaption: 'Đối tượng dùng lại',
    activateUserDescription: 'Bạn có muốn cho tài khoản này sử dụng lại hệ thống?',
    activateUserNote:
      'Sau khi dùng lại, có thể đăng nhập lại bằng tài khoản này.\nMật khẩu vẫn giữ nguyên như trước khi ngừng sử dụng.',
    deactivateRoleTitle: 'Ngừng sử dụng vai trò',
    deactivateRoleCaption: 'Đối tượng ngừng sử dụng',
    deactivateRoleCode: (roleCode: string): string => `Mã vai trò: ${roleCode}`,
    /** ⚠ 사용자 문구를 그대로 쓰지 않는다 — 중지했을 때 일어나는 일이 서로 다르다. */
    deactivateRoleDescription: 'Bạn có muốn ngừng sử dụng vai trò này?',
    deactivateRoleWarning:
      'Không thể gán mới, và quyền của người dùng hiện có cũng bị ảnh hưởng.\nDữ liệu hiện có được giữ nguyên, nhưng không thể khôi phục sau khi ngừng sử dụng.',
    /** ⚠ 임시 비밀번호는 **한 번만** 보인다 — 누르기 전과 받은 뒤 두 번 말한다. */
    resetPasswordTitle: 'Đặt lại mật khẩu',
    resetPasswordQuestion: 'Bạn có muốn cấp mật khẩu tạm thời mới không?',
    resetPasswordDescription: 'Mật khẩu tạm thời chỉ xem được một lần sau khi cấp.',
    resetPasswordConfirm: 'Đặt lại mật khẩu',
    temporaryPasswordTitle: 'Mật khẩu tạm thời',
    temporaryPasswordLead:
      'Mật khẩu chỉ xem được lần này. Hãy chuyển cho người dùng trước khi đóng cửa sổ.',
    /** ⛔ 「바꾸기 전엔 다른 화면을 못 쓴다」고 옮기지 않는다 — 막지 않는다. */
    temporaryPasswordNextLogin:
      'Khi đăng nhập bằng mật khẩu tạm thời này, màn hình đổi sang mật khẩu mới sẽ hiện ra trước.',
    temporaryPasswordLabel: 'Mật khẩu tạm thời',
    temporaryPasswordCopy: 'Sao chép mật khẩu tạm thời',
    temporaryPasswordCopied: 'Đã sao chép mật khẩu tạm thời.',
    temporaryPasswordCopyFailed:
      'Không sao chép được. Hãy kiểm tra quyền bảng nhớ tạm của trình duyệt.',
  },
  optionsTruncated:
    'Danh sách lựa chọn chỉ hiện một phần. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách lựa chọn. Chỉ hiện giá trị đang lưu.',
  pageNav: {
    label: 'Chuyển trang',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / tổng ${String(total)} mục`,
    totalOnly: (total: number): string => `Tổng ${String(total)} mục`,
  },
  filters: {
    departmentSearchPlaceholder: 'Nhập bộ phận',
    pane: 'Điều kiện tìm người dùng',
    rolePane: 'Điều kiện tìm vai trò',
    userSearchLabel: 'Tìm người dùng',
    userSearchPlaceholder: 'Nhập tên đăng nhập hoặc tên',
    department: 'Chọn phòng ban',
    departmentAll: 'Tất cả',
    /** ⚠ 인사 상태다 — 사용 여부(ngừng dùng)와 다른 축이라 가려 부른다. */
    status: 'Tình trạng làm việc',
    statusAll: 'Tất cả tình trạng làm việc',
    includeInactive: 'Bao gồm không sử dụng',
    roleSearchLabel: 'Tìm vai trò',
    roleSearchPlaceholder: 'Nhập mã hoặc tên vai trò',
    roleIncludeInactive: 'Bao gồm không sử dụng',
    roleReset: 'Đặt lại',
    roleStatusChipsLabel: 'Trạng thái sử dụng',
  },
  loading: {
    users: 'Đang tải danh sách người dùng',
    userDetail: 'Đang tải thông tin người dùng',
    roleAssign: 'Đang tải phần vai trò đã gán',
    dataScopes: 'Đang tải phạm vi truy cập dữ liệu',
    roles: 'Đang tải danh sách vai trò',
    roleDetail: 'Đang tải thông tin vai trò',
    permissions: 'Đang tải quyền chức năng',
  },
  empty: {
    beyondLastTitle: 'Trang này không có kết quả',
    beyondLastDescription: 'Hãy về trang đầu.',
  },
  values: {
    empty: '—',
    inactiveSuffix: ' (ngừng dùng)',
    /** ⛔ 못 찾은 번호를 그대로 내지 않는다 — 내부 식별자가 화면에 서면 자료로 읽힌다. */
    unknown: 'Không rõ',
    active: 'Sử dụng',
    inactive: 'Không sử dụng',
  },
  user: {
    fields: {
      loginId: 'Tên đăng nhập',
      userName: 'Tên',
      department: 'Phòng ban',
      email: 'Thư điện tử',
      phoneNumber: 'Số điện thoại di động',
      status: 'Tình trạng làm việc',
      initialPassword: 'Mật khẩu ban đầu',
    },
    placeholders: {
      loginId: 'Hãy nhập tên đăng nhập',
      initialPassword: 'Hãy nhập mật khẩu ban đầu',
      userName: 'Hãy nhập tên',
      email: 'Hãy nhập thư điện tử',
      phoneNumber: 'Hãy nhập số điện thoại di động',
    },
    statusDefault: 'Mặc định (đang làm việc)',
    showPassword: 'Hiện mật khẩu',
    optionalMark: '(tùy chọn)',
    hidePassword: 'Ẩn mật khẩu',
    /** 부서를 고르지 않은 상태. 계약이 널을 허용하므로 **비우는 것이 정상 값이다.** */
    departmentNone: 'Không chỉ định',
    empty: {
      noneTitle: 'Chưa đăng ký người dùng nào',
      noneDescription: 'Hãy đăng ký người dùng đầu tiên bằng «Thêm người dùng».',
      noMatchTitle: 'Không có người dùng khớp điều kiện',
      noMatchDescription: 'Hãy bớt điều kiện hoặc đặt lại rồi tra cứu lại.',
      notSelected: 'Hãy chọn người dùng trong danh sách bên trái',
    },
    validation: {
      required: 'Đây là mục bắt buộc.',
      loginIdBlank: 'Tên đăng nhập không được chỉ gồm khoảng trắng.',
      userNameBlank: 'Tên không được chỉ gồm khoảng trắng.',
      loginIdTooLong: 'Tên đăng nhập không được quá 100 ký tự.',
      userNameTooLong: 'Tên không được quá 200 ký tự.',
      emailTooLong: 'Thư điện tử không được quá 200 ký tự.',
      emailFormat: 'Không đúng dạng thư điện tử. Hãy nhập theo dạng «tên@tên miền».',
      phoneFormat: 'Không đúng dạng số điện thoại di động Việt Nam (ví dụ: 0912 345 678)',
      /** 빈 값은 이 키를 쓰지 않는다 — 그 갈래는 이미 있는 `required`를 그대로 쓴다. */
      initialPasswordWeak: (minLength: number): string =>
        `Mật khẩu ban đầu phải có tối thiểu ${String(minLength)} ký tự, gồm cả chữ cái và chữ số.`,
    },
  },
  role: {
    fields: {
      roleCode: 'Mã vai trò',
      roleName: 'Tên vai trò',
      description: 'Mô tả',
      status: 'Trạng thái sử dụng',
    },
    placeholders: {
      roleCode: 'Hãy nhập mã vai trò',
      roleName: 'Hãy nhập tên vai trò',
      description: 'Hãy nhập mô tả',
    },
    codeInUse: 'Không thể thay đổi mã đang được sử dụng.',
    empty: {
      noneTitle: 'Chưa đăng ký vai trò nào',
      noneDescription: 'Hãy đăng ký vai trò đầu tiên bằng «Thêm vai trò».',
      noMatchTitle: 'Không có vai trò khớp điều kiện',
      noMatchDescription: 'Hãy bớt điều kiện hoặc đặt lại rồi tra cứu lại.',
    },
    validation: {
      required: 'Đây là mục bắt buộc.',
      roleCodeBlank: 'Mã vai trò không được chỉ gồm khoảng trắng.',
      roleNameBlank: 'Tên vai trò không được chỉ gồm khoảng trắng.',
      roleCodeTooLong: 'Mã vai trò không được quá 50 ký tự.',
      roleNameTooLong: 'Tên vai trò không được quá 200 ký tự.',
    },
  },
  /** 기능 권한 격자 — **부여·회수할 수 있다.** 저장은 이 역할의 권한 전체를 한 번에 바꾼다. */
  permission: {
    editNote:
      'Nhấn vào ô để cấp hoặc thu hồi quyền, rồi lưu. Lần lưu sẽ thay toàn bộ quyền của vai trò này.',
    /* 표의 열 머리. 권한이 117개라 세로로 세우고, 코드는 화면을 짚어 보는 열쇠라 함께 보인다. */
    columns: {
      granted: 'Cấp quyền',
      name: 'Tên chức năng',
      code: 'Nơi dùng',
    },
    tableCaption: (roleLabel: string) => `Quyền chức năng của vai trò ${roleLabel}`,
    /* 고르기만 하고 저장하지 않는다 - 되돌리는 길은 「취소」다. */
    selectAll: 'Chọn tất cả quyền',
    clearAll: 'Bỏ chọn tất cả quyền',
    groupSelectAll: 'Cả nhóm',
    platforms: { W: 'WEB', P: 'POP', M: 'PDA' } as Record<string, string>,
    groupCount: (granted: number, total: number): string => `${String(granted)} / ${String(total)}`,
    groupCountLabel: (granted: number, total: number): string =>
      `Đã cấp ${String(granted)} / ${String(total)}`,
    /*
     * 묶음 이름 - groupCode 는 개체 식별자라 서버가 이름을 주지 않는다.
     * 고정 설계의 권한 목록 생성기가 적어 둔 축 7개를 옮겼고, 모르는 축은 코드를 그대로 낸다.
     */
    groups: {
      byCode: {
        '01': 'Vật tư · Kho',
        '02': 'Thực thi sản xuất',
        '03': 'Chất lượng',
        '04': 'Xuất hàng thành phẩm',
        '05': 'Thiết bị · Khuôn',
        '06': 'Dữ liệu gốc',
        CO: 'Dùng chung',
      } as Record<string, string | undefined>,
      ungrouped: 'Không thuộc nhóm',
      unlisted: 'Quyền không có trong danh sách',
    },
    unlistedNotice:
      'Vai trò này còn giữ quyền không có trong danh sách quyền cấp được. Chúng nằm ở nhóm «Quyền không có trong danh sách»; nếu lưu nguyên như vậy, máy chủ có thể từ chối.',
    lastAdmin: {
      title: 'Sẽ không còn ai giữ quyền này',
      description:
        'Không lưu được vì sẽ không còn ai giữ quyền «Quản lý người dùng · vai trò · quyền». Hãy cấp quyền này cho một vai trò khác trước, rồi thu hồi lại.',
    },
    /** ⚠ 부여되지 않은 칸의 접근 이름도 **화면이 만든다** — 없으면 빈 칸의 뜻이 닿지 않는다. */
    granted: 'Đã cấp',
    notGranted: 'Chưa cấp',
    empty: {
      none: 'Không có quyền chức năng nào để cấp',
      noneDescription: 'Không tải được danh sách quyền hoặc danh sách đang trống. Hãy thử lại sau.',
    },
  },
  assign: {
    empty: {
      none: 'Không có vai trò nào để chọn',
      noneDescription: 'Vai trò được đăng ký thì sẽ gán được ở đây.',
    },
    /** ⚠ 미사용 역할은 **이미 부여돼 있을 때만** 남는다 — 빼면 저장할 때 그 부여가 사라진다. */
    lockedInactiveNote:
      'Vai trò ngừng dùng còn trong danh sách vì đã được gán sẵn. Ở đây không đổi được.',
  },
  scope: {
    fields: {
      businessUnit: 'Đơn vị kinh doanh',
      plant: 'Nhà máy',
      edit: 'Quản lý',
    },
    values: {
      /** ⭐ 빈 축은 「고르지 않음」이 아니라 **고른 값**이다 — 그 축 전체를 뜻한다. */
      all: '(Tất cả)',
      pair: (businessUnit: string, plant: string): string => `${businessUnit} · ${plant}`,
    },
    actions: {
      add: 'Thêm phạm vi',
      editRow: (label: string): string => `Sửa phạm vi ${label}`,
      removeRow: (label: string): string => `Xóa phạm vi ${label}`,
      editTooltip: 'Sửa',
      removeTooltip: 'Xóa',
      confirm: 'Xác nhận',
    },
    dialog: {
      addTitle: 'Thêm phạm vi truy cập',
      editTitle: 'Sửa phạm vi truy cập',
      addLead: 'Chọn bộ phận kinh doanh và nhà máy cần thêm.',
      allBusinessUnits: 'Chọn bộ phận kinh doanh',
      allPlants: 'Chọn nhà máy',
      add: 'Thêm',
      apply: 'Áp dụng thay đổi',
    },
    hint: 'Có thể truy cập dữ liệu của bộ phận kinh doanh và nhà máy đã chọn.',
    empty: {
      none: 'Chưa chỉ định phạm vi nào',
      noneDescription: 'Có thể xem dữ liệu của mọi nhà máy.',
    },
  },
  statusChips: {
    label: 'Tình trạng làm việc',
    filterOn: (label: string): string => `Chỉ xem ${label}`,
    filterOff: (label: string): string => `Bỏ lọc ${label}`,
  },
  pickRole: {
    title: 'Hãy chọn vai trò.',
    hint: 'Có thể xem thông tin và quyền của vai trò đã chọn.',
    noRolesTitle: 'Không có vai trò để hiển thị.',
    noRolesHint: 'Hãy thay đổi điều kiện tìm kiếm hoặc thêm vai trò.',
  },
  pickUser: {
    title: 'Hãy chọn người dùng.',
    hint: 'Thông tin chi tiết · vai trò · phạm vi truy cập dữ liệu của người dùng được chọn sẽ hiển thị.',
    noUsersTitle: 'Không có người dùng để hiển thị.',
    noUsersHint: 'Hãy đổi điều kiện tìm kiếm hoặc thêm người dùng.',
  },
  discard: {
    title: 'Thay đổi chưa lưu',
    body: 'Nếu rời đi mà không lưu, các thay đổi sẽ bị mất.',
    keep: 'Tiếp tục chỉnh sửa',
    confirm: 'Rời đi không lưu',
  },
  workerLink: {
    title: 'Người lao động đã liên kết',
    linked: 'Đã liên kết',
    unlinked: 'Chưa liên kết',
    hintUnlinked: 'Để lưu phán định kiểm tra đầu vào, cần liên kết người lao động.',
    titleUnlinked: 'Liên kết người lao động hiện trường',
    noDepartment: 'Không có bộ phận',
    connect: 'Liên kết người lao động',
    change: 'Đổi người lao động',
    unlink: 'Hủy liên kết',
    inputLabel: 'Mã nhân viên',
    inputLabelChange: 'Mã nhân viên cần đổi',
    inputLabelConnect: 'Mã nhân viên cần liên kết',
    inputPlaceholderConnect: 'Nhập mã nhân viên',
    currentCaption: 'Người lao động đang liên kết',
    inputPlaceholder: 'Nhập mã nhân viên',
    inputPlaceholderChange: 'Nhập mã nhân viên',
    submitConnect: 'Liên kết',
    submitConnectDialog: 'Liên kết người lao động',
    submitChange: 'Đổi người lao động',
    unlinkConfirmTitle: 'Hủy liên kết người lao động',
    unlinkCaption: 'Người lao động đã liên kết',
    unlinkImpact: 'Sau khi hủy liên kết, tài khoản này không lưu được phán định kiểm tra đầu vào.',
    linkedToast: (summary: string): string => `Đã liên kết người lao động — ${summary}`,
    unlinkedToast: 'Đã hủy liên kết người lao động.',
    notFound: 'Không tìm thấy người lao động đang làm việc có mã nhân viên này.',
    noActiveWorker: 'Không có mã nhân viên đang làm việc.',
    linkedElsewhere: 'Mã nhân viên này đã được liên kết với tài khoản khác.',
    createLabel: 'Mã nhân viên cần liên kết',
    metaLabels: {
      workerNo: 'Mã NV',
      departmentCode: 'Mã bộ phận',
      departmentName: 'Tên bộ phận',
      department: 'Bộ phận',
    },
    createLinkFailed:
      'Đã thêm người dùng nhưng chưa liên kết được người lao động. Hãy liên kết lại trong chi tiết.',
    workerNoRequired: 'Hãy nhập mã nhân viên.',
  },
};
