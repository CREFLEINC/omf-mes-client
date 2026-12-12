import type { ko } from '../ko';
import type { Translated } from './translated';

export const commonCode: Translated<typeof ko.commonCode> = {
  tabs: {
    label: 'Mã chung · Tổ chức · Công nhân',
    code: 'Mã chung',
    org: 'Tổ chức (phòng ban)',
    worker: 'Công nhân',
    partner: 'Vai trò đối tác',
  },
  panes: {
    codeGroup: 'Nhóm mã',
    codeGroupForm: 'Thông tin chi tiết nhóm mã',
    department: 'Phòng ban',
    departmentForm: 'Thông tin chi tiết phòng ban',
    worker: 'Công nhân',
    workerDetail: 'Thông tin chi tiết công nhân',
    partner: 'Đối tác',
    partnerDetail: 'Thông tin chi tiết đối tác',
    partnerRoles: 'Vai trò đối tác',
    detail: 'Chi tiết',
  },
  actions: {
    goFirstPage: 'Về trang đầu',
    addCodeGroup: 'Thêm nhóm',
    addCodeGroupTarget: 'Nhóm',
    addDepartment: 'Thêm phòng ban',
    addDepartmentTarget: 'Phòng ban',
  },
  actionReasons: {
    deactivateAlreadyDone: (target: string): string =>
      `Ngừng sử dụng không thể thực hiện lại với ${target} vốn đã ngừng dùng.`,
    deactivateNeedsSaved: (target: string): string =>
      `Ngừng sử dụng chỉ thực hiện được sau khi đăng ký ${target} trước.`,
  },
  dialog: {
    deactivateCodeGroupTitle: 'Ngừng sử dụng nhóm mã',
    deactivateDepartmentTitle: 'Ngừng sử dụng phòng ban',
    deactivateCodeGroupQuestion: 'Bạn có muốn ngừng sử dụng nhóm mã này không?',
    deactivateDepartmentQuestion: 'Bạn có muốn ngừng sử dụng phòng ban này không?',
    deactivateCodeGroupDescription:
      'Khi ngừng sử dụng sẽ không thể chọn mới. Các bản ghi hiện có vẫn hiển thị nhóm mã này.',
    deactivateDepartmentDescription:
      'Khi ngừng sử dụng sẽ không thể chọn mới. Các bản ghi hiện có vẫn hiển thị phòng ban này.',
    deactivateWarning: 'Sau khi ngừng sử dụng sẽ không thể tiếp tục sử dụng lại.',
  },
  optionsTruncated:
    'Chỉ hiển thị một phần danh sách chọn. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách chọn. Chỉ hiển thị giá trị đang lưu.',
  pageNav: {
    label: 'Chuyển trang',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / Tổng ${String(total)}`,
    totalOnly: (total: number): string => `Tổng ${String(total)}`,
  },
  filters: {
    codeGroupSearchLabel: 'Tìm nhóm mã',
    codeGroupSearchPlaceholder: 'Nhập mã nhóm hoặc tên nhóm',
    departmentSearchLabel: 'Tìm phòng ban',
    departmentSearchPlaceholder: 'Nhập mã phòng ban hoặc tên phòng ban',
    businessUnit: 'Chọn đơn vị kinh doanh',
    businessUnitAll: 'Tất cả đơn vị kinh doanh',
    workerSearchLabel: 'Tìm công nhân',
    workerSearchPlaceholder: 'Nhập mã nhân viên hoặc họ tên',
    department: 'Chọn phòng ban',
    departmentAll: 'Tất cả phòng ban',
    partnerSearchLabel: 'Tìm đối tác',
    partnerSearchPlaceholder: 'Nhập mã đối tác hoặc tên đối tác',
  },
  loading: {
    codeGroups: 'Đang tải danh sách nhóm mã',
    codeGroupDetail: 'Đang tải thông tin nhóm mã',
    departments: 'Đang tải danh sách phòng ban',
    departmentDetail: 'Đang tải thông tin phòng ban',
    workers: 'Đang tải danh sách công nhân',
    workerDetail: 'Đang tải thông tin công nhân',
    partners: 'Đang tải danh sách đối tác',
    partnerDetail: 'Đang tải thông tin đối tác',
    partnerRoles: 'Đang tải vai trò đối tác',
  },
  targets: {
    codeGroup: 'nhóm mã',
    department: 'phòng ban',
  },
  empty: {
    beyondLastTitle: 'Trang này không có kết quả',
    beyondLastDescription: 'Hãy chuyển về trang đầu.',
  },
  values: {
    empty: '—',
    unknown: 'Không rõ',
  },
  codeGroup: {
    fields: {
      groupCode: 'Mã nhóm',
      groupName: 'Tên nhóm',
      description: 'Mô tả',
    },
    placeholders: {
      groupCode: 'Hãy nhập mã nhóm',
      groupName: 'Hãy nhập tên nhóm',
      description: 'Hãy nhập mô tả',
    },
    empty: {
      noneTitle: 'Chưa đăng ký nhóm mã',
      noneDescription: 'Hãy đăng ký nhóm mã đầu tiên bằng «Thêm nhóm».',
      noMatchTitle: 'Không có nhóm mã khớp điều kiện',
      noMatchDescription: 'Hãy giảm bớt hoặc đặt lại điều kiện rồi tra cứu lại.',
      notSelected: 'Hãy chọn nhóm mã.',
      notSelectedDescription: 'Thông tin và giá trị mã của nhóm đã chọn sẽ hiển thị.',
    },
    validation: {
      required: 'Đây là mục bắt buộc.',
      groupCodeBlank: 'Mã nhóm không được chỉ gồm khoảng trắng.',
      groupNameBlank: 'Tên nhóm không được chỉ gồm khoảng trắng.',
      groupCodeTooLong: 'Mã nhóm không được vượt quá 50 ký tự.',
      groupNameTooLong: 'Tên nhóm không được vượt quá 200 ký tự.',
    },
  },
  department: {
    fields: {
      departmentCode: 'Mã phòng ban',
      departmentName: 'Tên phòng ban',
      parentDepartment: 'Phòng ban cấp trên',
      businessUnit: 'Đơn vị kinh doanh',
    },
    placeholders: {
      departmentCode: 'Hãy nhập mã phòng ban',
      departmentName: 'Hãy nhập tên phòng ban',
    },
    values: {
      groupHeader: (code: string, name: string): string => `${code} · ${name}`,
      noParent: 'Không có (phòng ban gốc)',
    },
    groupHeaderOrphan: 'Phòng ban cấp trên không có ở trang này',
    notices: {
      deepHierarchy:
        'Có phân cấp từ 3 tầng trở lên. Danh sách này chỉ gom hiển thị đến 2 tầng cấp trên–cấp dưới nên hãy xem quan hệ sâu hơn ở mục phòng ban cấp trên trong thông tin phòng ban.',
    },
    empty: {
      noneTitle: 'Chưa đăng ký phòng ban',
      noneDescription: 'Hãy đăng ký phòng ban đầu tiên bằng «Thêm phòng ban».',
      noMatchTitle: 'Không có phòng ban khớp điều kiện',
      noMatchDescription: 'Hãy giảm bớt hoặc đặt lại điều kiện rồi tra cứu lại.',
      notSelected: 'Hãy chọn phòng ban.',
      notSelectedDescription: 'Thông tin và kho sản xuất của phòng ban đã chọn sẽ hiển thị.',
    },
    actionReasons: {
      parentNeedsOthers:
        'Phòng ban cấp trên không chỉ định được vì không có phòng ban khác để chọn. Đăng ký thêm một phòng ban thì có thể dùng ô này.',
    },
    validation: {
      required: 'Đây là mục bắt buộc.',
      departmentCodeBlank: 'Mã phòng ban không được chỉ gồm khoảng trắng.',
      departmentNameBlank: 'Tên phòng ban không được chỉ gồm khoảng trắng.',
      departmentCodeTooLong: 'Mã phòng ban không được vượt quá 50 ký tự.',
      departmentNameTooLong: 'Tên phòng ban không được vượt quá 200 ký tự.',
    },
  },
  worker: {
    readOnlyNotice:
      'Đây là dữ liệu nhận từ hệ thống ngoài nên không sửa được ở đây. Hãy thay đổi ở hệ thống gốc.',
    fields: {
      workerNo: 'Mã nhân viên',
      workerName: 'Họ tên',
      businessUnit: 'Đơn vị kinh doanh',
      plant: 'Nhà máy',
      department: 'Phòng ban',
      status: 'Trạng thái',
      appUser: 'Liên kết tài khoản',
      isActive: 'Trạng thái sử dụng',
    },
    values: {
      appUserLinked: 'Đã liên kết',
      appUserNotLinked: 'Chưa liên kết',
      status: {
        EMPLOYED: 'Đang làm việc',
        ON_LEAVE: 'Tạm nghỉ',
        RESIGNED: 'Đã nghỉ việc',
      } as Record<string, string>,
    },
    empty: {
      noneTitle: 'Chưa đăng ký công nhân',
      noneDescription: 'Công nhân được nhận về từ hệ thống ngoài. Hãy kiểm tra hệ thống gốc.',
      noMatchTitle: 'Không có công nhân khớp điều kiện',
      noMatchDescription: 'Hãy giảm bớt hoặc đặt lại điều kiện rồi tra cứu lại.',
      notSelected: 'Hãy chọn công nhân.',
      notSelectedDescription:
        'Thông tin và chứng chỉ · chứng nhận của công nhân đã chọn sẽ hiển thị.',
    },
  },
  qualification: {
    paneTitle: 'Chứng chỉ · chứng nhận',
    fields: {
      process: 'Công đoạn',
      certificateNo: 'Số chứng nhận',
      validPeriod: 'Thời hạn hiệu lực',
      validFrom: 'Hiệu lực từ',
      validTo: 'Hiệu lực đến',
      certifiedBy: 'Người chứng nhận',
      manage: 'Quản lý',
    },
    placeholders: {
      certificateNo: 'Hãy nhập số chứng nhận',
    },
    values: {
      allProcesses: '(Toàn bộ công đoạn)',
      certifierNone: 'Không chỉ định',
      period: (from: string, to: string): string => `${from} ~ ${to}`,
    },
    actions: {
      add: 'Thêm chứng chỉ',
      editRow: (label: string): string => `Sửa chứng chỉ ${label}`,
      removeRow: (label: string): string => `Xóa chứng chỉ ${label}`,
    },
    actionReasons: {
      certifierLookupLoading:
        'Trong lúc đang tải danh sách người chứng nhận thì không đổi được người chứng nhận.',
      certifierLookupFailed:
        'Không tải được danh sách người chứng nhận nên không chọn được người chứng nhận mới. Giá trị cũ vẫn được giữ.',
      certifierLookupEmpty: 'Không có người dùng đang hoạt động nào để chọn.',
    },
    dialog: {
      addTitle: 'Thêm chứng chỉ',
      editTitle: 'Sửa chứng chỉ',
      confirm: 'Xác nhận',
    },
    empty: {
      noneTitle: 'Chưa đăng ký chứng chỉ · chứng nhận',
      noneDescription: 'Hãy đăng ký chứng chỉ đầu tiên bằng «Thêm chứng chỉ».',
    },
    loading: {
      list: 'Đang tải chứng chỉ · chứng nhận',
    },
    validation: {
      required: 'Đây là mục bắt buộc.',
      certificateNoTooLong: 'Số chứng nhận không được vượt quá 100 ký tự.',
      validRangeReversed: 'Hiệu lực đến phải bằng hoặc sau hiệu lực từ.',
      duplicatePair: 'Đã có chứng chỉ cho công đoạn này. Hãy chọn công đoạn khác hoặc sửa dòng đó.',
    },
  },
  partner: {
    fields: {
      partnerCode: 'Mã đối tác',
      partnerName: 'Tên đối tác',
      country: 'Quốc gia',
      erpPartnerCode: 'Mã ERP',
      isActive: 'Trạng thái sử dụng',
    },
    empty: {
      noneTitle: 'Chưa đăng ký đối tác',
      noneDescription: 'Đối tác được nhận về từ hệ thống ngoài. Hãy kiểm tra hệ thống gốc.',
      noMatchTitle: 'Không có đối tác khớp điều kiện',
      noMatchDescription: 'Hãy giảm bớt hoặc đặt lại điều kiện rồi tra cứu lại.',
      notSelected: 'Hãy chọn đối tác.',
      notSelectedDescription: 'Thông tin và vai trò của đối tác đã chọn sẽ hiển thị.',
      notFoundTitle: 'Không tìm thấy đối tác đã chọn',
      notFoundDescription:
        'Đối tác này đã bị xóa ở hệ thống gốc hoặc số trên địa chỉ bị sai. Hãy chọn lại từ danh sách bên trái.',
    },
  },
  partnerRole: {
    names: {
      customer: 'Khách hàng',
      supplier: 'Nhà cung cấp',
      subcontractor: 'Nhà gia công ngoài',
      disposal: 'Đơn vị xử lý hủy',
      other: 'Khác',
    },
    descriptions: {
      customer:
        'Có thể chọn làm khách hàng ở Đăng ký nhập hàng trả lại·khiếu nại và Tra cứu lịch sử sản xuất LOT.',
      supplier: 'Có thể chọn làm nhà cung cấp ở Tra cứu lịch sử sản xuất LOT.',
      disposal:
        'Có thể chọn làm đơn vị xử lý hủy ở «Xuất hủy và xuất khác» và «Yêu cầu hủy sản phẩm».',
    },
    unknownBadge: 'Vai trò màn hình này không biết',
    unknownNote:
      'Vai trò mà màn hình này không biết sẽ bị gỡ khi lưu — vì giá trị ngoài năm vai trò do máy chủ quy định sẽ bị từ chối khi lưu. Đã gỡ rồi thì ở đây không gắn lại được.',
    saveTokenUnavailable:
      'Thông tin cần cho việc lưu vẫn chưa được máy chủ cung cấp nên bây giờ chưa lưu được. Bấm lại cũng cho kết quả như vậy. Nếu lặp lại thì hãy báo người phụ trách.',
    dialog: {
      title: 'Gỡ vai trò đối tác',
      question: 'Bạn có muốn gỡ các vai trò này và lưu không?',
      lead: 'Khi lưu, các vai trò dưới đây sẽ bị gỡ.',
      noneLeft: 'Khi lưu, đối tác này sẽ không còn vai trò nào.',
      confirm: 'Gỡ và lưu',
      keepEditing: 'Tiếp tục sửa',
    },
    empty: {
      noneTitle: 'Chưa chỉ định vai trò',
    },
  },
  codeValue: {
    paneTitle: 'Giá trị mã',
    listTitle: 'Danh sách giá trị mã',
    formPaneTitle: 'Thông tin giá trị mã',
    pageNavLabel: 'Chuyển trang giá trị mã',
    actions: {
      add: 'Thêm giá trị mã',
      edit: 'Sửa',
      editTitle: 'Sửa giá trị mã',
    },
    actionReasons: {
      addNeedsGroup: 'Thêm giá trị mã chỉ thực hiện được sau khi chọn nhóm mã ở bên trái.',
      deactivateAlreadyDone:
        'Ngừng sử dụng không thể thực hiện lại với giá trị mã vốn đã ngừng dùng.',
    },
    loading: {
      list: 'Đang tải danh sách giá trị mã',
      detail: 'Đang tải thông tin giá trị mã',
    },
    notices: {
      sortWithinPage: 'Sắp xếp chỉ áp dụng trong trang hiện tại.',
      duplicateDisplayOrder:
        'Có giá trị mã trùng thứ tự sắp xếp. Các giá trị trùng nhau hiển thị theo thứ tự mã.',
    },
    fields: {
      code: 'Mã',
      codeName: 'Tên mã',
      displayOrder: 'Thứ tự sắp xếp',
      effectivePeriod: 'Thời hạn hiệu lực',
      effectiveFrom: 'Hiệu lực từ',
      effectiveTo: 'Hiệu lực đến',
      manage: 'Quản lý',
    },
    placeholders: {
      code: 'Hãy nhập mã',
      codeName: 'Hãy nhập tên mã',
      displayOrder: 'Hãy nhập thứ tự sắp xếp',
    },
    empty: {
      groupNotSelected: 'Hãy chọn nhóm mã ở bên trái trước',
      noneTitle: 'Nhóm mã này chưa đăng ký giá trị mã',
      noneDescription: 'Hãy đăng ký giá trị mã đầu tiên bằng «Thêm giá trị mã».',
      noMatchTitle: 'Không có giá trị mã khớp điều kiện',
      noMatchDescription: 'Bật «Gồm cả mục ngừng dùng» thì giá trị mã ngừng dùng cũng hiện ra.',
      notSelected: 'Hãy chọn giá trị mã ở danh sách trên trước',
      beyondLastTitle: 'Trang này không có kết quả',
      beyondLastDescription: 'Hãy chuyển về trang đầu.',
    },
    values: {
      period: (from: string, to: string): string => `${from} ~ ${to}`,
      empty: '—',
    },
    validation: {
      required: 'Đây là mục bắt buộc.',
      codeBlank: 'Mã không được chỉ gồm khoảng trắng.',
      codeNameBlank: 'Tên mã không được chỉ gồm khoảng trắng.',
      codeTooLong: 'Mã không được vượt quá 50 ký tự.',
      codeNameTooLong: 'Tên mã không được vượt quá 200 ký tự.',
      displayOrderInvalid: 'Hãy nhập thứ tự sắp xếp bằng số nguyên.',
      effectiveRangeReversed: 'Hiệu lực đến phải bằng hoặc sau hiệu lực từ.',
    },
    dialog: {
      deactivateTitle: 'Ngừng sử dụng giá trị mã',
      deactivateQuestion: 'Bạn có muốn ngừng sử dụng giá trị mã này không?',
      deactivateDescription:
        'Khi ngừng sử dụng sẽ không thể chọn mới. Các bản ghi hiện có vẫn hiển thị giá trị mã này.',
    },
  },
};
