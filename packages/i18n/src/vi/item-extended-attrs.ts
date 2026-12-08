import type { ko } from '../ko';
import type { Translated } from './translated';

/**
 * W-06-05 품목 확장속성. 문구가 원본(hệ thống ngoài 소유)과 확장(이쪽 소유)을 말로 갈라 놓는다 -
 * 옮긴 말에서도 그 경계가 살아 있어야 한다. 원본 안내·충돌·상태 잠금은 공통 문구를 그대로 쓴다.
 */
export const itemExtendedAttrs: Translated<typeof ko.itemExtendedAttrs> = {
  title: 'Thông tin mặt hàng · BOM',
  breadcrumbRoot: 'Dữ liệu gốc',
  tabs: {
    label: 'Khu vực chi tiết mặt hàng',
    attrs: 'Thuộc tính mở rộng',
    uomConversion: 'Quy đổi đơn vị',
    resourceMap: 'Thiết bị · khuôn',
  },
  splitter: 'Kéo để điều chỉnh độ rộng danh sách mặt hàng·chi tiết',
  listCollapse: 'Thu gọn danh sách mặt hàng',
  listExpand: 'Mở danh sách mặt hàng',
  pickItem: (itemCode: string): string => `Chọn ${itemCode}`,
  panes: {
    detail: 'Chi tiết mặt hàng',
    filter: 'Điều kiện tra cứu',
    item: 'Danh sách mặt hàng',
    itemOrigin: 'Thông tin gốc của mặt hàng',
    itemAttrs: 'Thuộc tính mở rộng',
  },
  actions: {
    prevPage: 'Trước',
    nextPage: 'Sau',
    goFirstPage: 'Về trang đầu',
  },
  pageNav: {
    label: 'Chuyển trang',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / Tổng ${String(total)}`,
    /** 이 쪽에 보일 것이 없을 때. 범위를 지어내지 않고 전체 건수만 밝힌다. */
    totalOnly: (total: number): string => `Tổng ${String(total)}`,
  },
  filters: {
    itemSearchLabel: 'Mã·tên mặt hàng',
    itemSearchPlaceholder: 'Nhập mã hoặc tên mặt hàng',
    itemTypeLabel: 'Loại mặt hàng',
    itemTypeAll: 'Tất cả',
    iqcLabel: 'Đối tượng IQC',
  },
  loading: {
    items: 'Đang tải danh sách mặt hàng',
    itemDetail: 'Đang tải thông tin mặt hàng',
  },
  /* 잘렸거나 못 받았다는 사실을 감추지 않는다 - 감추면 값이 사라진 줄로 읽는다. */
  optionsTruncated:
    'Chỉ hiển thị một phần danh sách chọn. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách chọn. Chỉ hiển thị giá trị đang lưu.',
  empty: {
    /* 결과는 있는데 이 쪽에만 없다 - 「등록된 것이 없다」로 내면 사실과 다른 안내가 된다. */
    beyondLastTitle: 'Trang này không có kết quả',
    beyondLastDescription: 'Hãy chuyển về trang đầu.',
    /* 여기서 만들 수 없는 자료라 「추가하세요」가 아니라 「원본 시스템을 보라」로 남긴다. */
    noneTitle: 'Không có mặt hàng để hiển thị',
    noneDescription:
      'Mặt hàng được nhận từ hệ thống ngoài. Hãy kiểm tra xem hệ thống gốc có dữ liệu hay không.',
    noMatchTitle: 'Không có mặt hàng khớp điều kiện',
    noMatchDescription: 'Hãy giảm bớt hoặc đặt lại điều kiện rồi tra cứu lại.',
    notSelected: 'Hãy chọn mặt hàng',
    notSelectedDescription: 'Chọn trong danh sách để xem thông tin chi tiết.',
  },
  values: {
    empty: '—',
    unknown: 'Không rõ',
    /** 「알 수 없음」과 가른다 - 둘을 같은 말로 내면 자료가 잘못 담긴 것으로 읽힌다. */
    loading: 'Đang tải…',
    yes: 'Y',
    no: 'N',
  },
  /* 원본 구획 - 외부 시스템이 소유하는 네 열. 안내는 공통 `editability.receivedFromErp`가 낸다. */
  origin: {
    fields: {
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      /** 이름은 코드 그룹 `ITEM_TYPE`이 준다 - 받기 전이거나 목록에 없으면 코드 그대로다. */
      itemType: 'Loại mặt hàng',
      baseUom: 'Đơn vị cơ sở',
      spec: 'Quy cách',
      itemGroup: 'Nhóm mặt hàng',
    },
  },
  /* 확장 구획 - 이쪽이 소유해 고치는 값. 원본 구획과 말이 갈려 있어야 한다. */
  attrs: {
    columns: {
      group: 'Nhóm',
      field: 'Mục',
      value: 'Giá trị',
    },
    groups: {
      lot: 'Mặc định LOT',
      shelfLife: 'Hạn sử dụng · thứ tự xuất',
      inventory: 'Kiểm tra · tồn kho',
    },
    fields: {
      nameKo: 'Tên mặt hàng (tiếng Hàn)',
      nameVi: 'Tên mặt hàng (tiếng Việt)',
      developmentItem: 'Hàng phát triển',
      lotControlled: 'Quản lý LOT',
      defaultLotStorageUom: 'Đơn vị bảo quản LOT mặc định',
      defaultProductionLotSize: 'Kích thước LOT sản xuất mặc định',
      defaultMaterialLotSize: 'Kích thước LOT vật tư mặc định',
      defaultPackageUom: 'Đơn vị đóng gói mặc định',
      defaultPackageCount: 'Số kiện đóng gói mỗi LOT mặc định',
      serialControlType: 'Loại quản lý serial',
      shelfLifeManaged: 'Quản lý hạn sử dụng',
      shelfLifeDays: 'Hạn sử dụng (ngày)',
      inspectionRequired: 'Đối tượng IQC',
      fifoPolicy: 'Chính sách thứ tự xuất',
      negativeStockAllowed: 'Cho phép tồn kho âm',
      storageCondition: 'Điều kiện bảo quản',
      openedShelfLifeHours: 'Thời hạn sau khi mở (giờ)',
      isActive: 'Trạng thái sử dụng',
      mesCategory: 'Phân loại MES',
    },
    /** 유효기한 관리 스위치 옆 일수 칸의 단위 — 칸 이름은 읽기 도구에만 있다. */
    units: {
      days: 'ngày',
      packages: 'kiện',
    },
    defaultPackageCountNote:
      'Số kiện đóng gói trong một LOT quản lý vật tư. Kích thước LOT vật tư mặc định ÷ số kiện đóng gói phải ra số có tối đa 1 chữ số thập phân. Để trống cả hai thì tạo không có đóng gói.',
    inspectionRequiredSyncNote:
      'Thay đổi cùng với ‘Bỏ qua mặc định’ IQC trong tiêu chuẩn kiểm tra. Nếu tiêu chuẩn IQC của mặt hàng này chưa có phiên bản đã xác nhận áp dụng hôm nay, khi nhập hàng sẽ bỏ qua kiểm tra.',
    iqcPlanMissing: 'Chưa có tiêu chuẩn IQC đã xác nhận nên khi nhập hàng sẽ bỏ qua kiểm tra.',
    openIqcPlan: 'Đăng ký tiêu chuẩn kiểm tra',
    openIqcPlanSaveFirst: 'Hãy lưu trước khi chuyển màn hình.',
    values: {
      unspecified: 'Không chỉ định',
    },
    validation: {
      required: 'Đây là mục bắt buộc.',
      codeTooLong: 'Mã không được vượt quá 50 ký tự.',
      /* 계약 A-2 - 「유효기한 관리」가 켜져 있을 때만 필수다. */
      shelfLifeDaysRequired: 'Bật quản lý hạn sử dụng thì phải nhập hạn sử dụng (ngày).',
      /* 계약 minimum: 0 - 0은 허용값이다. */
      shelfLifeDaysInvalid: 'Hãy nhập hạn sử dụng (ngày) là số nguyên từ 0 trở lên.',
      /* 계약 exclusiveMinimum: 0 - 유효기한(일)과 규칙이 다르다. */
      openedShelfLifeHoursInvalid: 'Hãy nhập thời hạn sau khi mở (giờ) là số nguyên từ 1 trở lên.',
      defaultLotStorageUomInvalid: 'Hãy chọn lại đơn vị bảo quản LOT mặc định.',
      defaultProductionLotSizeInvalid: 'Hãy nhập kích thước LOT mặc định bằng số.',
      packagePair:
        'Hãy nhập cùng lúc hoặc để trống cùng lúc đơn vị đóng gói và số kiện đóng gói mỗi LOT',
      packageCountInvalid: 'Hãy nhập số kiện đóng gói mỗi LOT là số nguyên từ 1 trở lên.',
      packageNotDivisible:
        'Số kiện đóng gói không phù hợp. Hãy nhập giá trị chia hết kích thước LOT vật tư mặc định.',
    },
  },
  /* 부속 하위 탭① - 단위 환산. 유일 제약이 있어 저장을 막는 사유 문구가 함께 있다. */
  uomConversion: {
    paneTitle: 'Quy đổi đơn vị',
    fields: {
      fromUom: 'Đơn vị trước quy đổi',
      toUom: 'Đơn vị sau quy đổi',
      conversionRate: 'Tỷ lệ quy đổi',
      validPeriod: 'Thời hạn hiệu lực',
      effectiveFrom: 'Hiệu lực từ',
      effectiveTo: 'Hiệu lực đến',
      edit: 'Sửa',
    },
    placeholders: {
      fromUom: 'Hãy chọn đơn vị trước quy đổi',
      toUom: 'Hãy chọn đơn vị sau quy đổi',
      conversionRate: 'Hãy nhập tỷ lệ quy đổi',
    },
    values: {
      period: (from: string, to: string): string => `${from} ~ ${to}`,
    },
    actions: {
      add: 'Thêm quy đổi',
      editRow: (name: string): string => `Sửa quy đổi ${name}`,
      removeRow: (name: string): string => `Xóa quy đổi ${name}`,
    },
    /* 「무엇이 막혔는지 + 어떻게 푸는지」를 담고 그 컨트롤의 이름으로 시작한다. */
    actionReasons: {
      saveBlockedByDuplicate:
        'Không lưu được. Có từ hai dòng trở lên trùng cả đơn vị trước quy đổi · đơn vị sau quy đổi · hiệu lực từ. Hãy sửa hoặc xóa dòng trùng rồi lưu.',
    },
    loading: {
      list: 'Đang tải quy đổi đơn vị',
    },
    empty: {
      noneTitle: 'Chưa đăng ký quy đổi đơn vị',
      noneDescription: 'Hãy tạo dòng bằng «Thêm quy đổi» rồi lưu.',
    },
    dialog: {
      addTitle: 'Thêm quy đổi đơn vị',
      editTitle: 'Sửa quy đổi đơn vị',
      confirm: 'Xác nhận',
      notSavedNotice: 'Bấm xác nhận thì vẫn chưa lưu. Hãy kiểm tra bảng rồi lưu.',
    },
    validation: {
      required: 'Đây là mục bắt buộc.',
      /* 계약 ck_item_uom_distinct */
      sameUom: 'Đơn vị trước quy đổi và đơn vị sau quy đổi phải khác nhau.',
      /* 계약 exclusiveMinimum: 0 - 0은 허용값이 아니다. */
      conversionRateInvalid: 'Hãy nhập tỷ lệ quy đổi là số lớn hơn 0.',
      /* 계약 ck_item_uom_dates - 짝 제약이라 두 칸에 함께 낸다. */
      validRangeReversed: 'Hiệu lực đến phải bằng hoặc sau hiệu lực từ.',
      /* 계약 uq_item_uom_conversion - 유효 종료·환산 비율은 이 키에 들어가지 않는다. */
      duplicateKey: 'Đã có dòng trùng cả đơn vị trước quy đổi · đơn vị sau quy đổi · hiệu lực từ.',
      /* 표 위에 낸다 - 어느 줄이 문제인지 저장을 눌러야 알게 하지 않는다. */
      duplicateInList:
        'Có dòng trùng cả đơn vị trước quy đổi · đơn vị sau quy đổi · hiệu lực từ. Hãy dọn các dòng trùng.',
    },
  },
  /* 부속 하위 탭② - 설비·금형 매핑. 다른 부속 하위 탭과 달리 줄마다 바로 저장한다. */
  itemResourceMap: {
    paneTitle: 'Thiết bị · khuôn',
    fields: {
      plant: 'Nhà máy',
      isDefault: 'Tự động phân bổ',
      process: 'Công đoạn',
      equipment: 'Thiết bị',
      mold: 'Khuôn',
      priorityNo: 'Thứ tự gợi ý',
      isActive: 'Trạng thái sử dụng',
      remarks: 'Ghi chú',
      actions: 'Thao tác',
      moldChangeMinutes: 'Thời gian thay khuôn (phút)',
      purgeMinutes: 'Thời gian purge (phút)',
      moldChange: 'Thay khuôn',
      purge: 'Purge',
      cavity: 'Cavity',
    },
    placeholders: {
      priorityNo: 'Hãy nhập thứ tự gợi ý',
      remarks: 'Hãy nhập ghi chú',
      minutes: 'Nhập theo phút',
    },
    values: {
      allProcesses: 'Mọi công đoạn',
      isDefault: '★',
      minutes: (minutes: number): string => `${minutes} phút`,
      cavityOf: (count: number, active: number): string => `${active}/${count}`,
    },
    actions: {
      add: 'Thêm',
      setDefault: 'Đặt tự động phân bổ',
      deactivate: 'Ngừng dùng',
      reactivate: 'Dùng lại',
      editRow: (name: string): string => `Sửa ${name}`,
      setDefaultRow: (name: string): string => `Đặt tự động phân bổ cho ${name}`,
      deactivateRow: (name: string): string => `Ngừng dùng ${name}`,
      reactivateRow: (name: string): string => `Dùng lại ${name}`,
    },
    loading: {
      list: 'Đang tải thiết bị · khuôn',
    },
    empty: {
      noneTitle: 'Chưa đăng ký thiết bị · khuôn',
      noPlant: 'Hãy chọn nhà máy',
    },
    dialog: {
      addTitle: (plant: string): string => `Thêm thiết bị · khuôn · ${plant}`,
      editTitle: (plant: string): string => `Sửa thiết bị · khuôn · ${plant}`,
    },
    validation: {
      required: 'Đây là mục bắt buộc.',
      equipmentOrMold: 'Phải chọn thiết bị hoặc khuôn.',
      priorityNoInvalid: 'Hãy nhập số nguyên từ 0 trở lên.',
      minutesInvalid: 'Hãy nhập số nguyên (phút) từ 0 đến 1440.',
      duplicate: 'Đã có dòng trùng công đoạn · thiết bị · khuôn.',
    },
  },
  /*
   * 탭③ - BOM. 헤더는 전부 원본이고 바꿀 수 있는 것은 둘뿐이다(기본 지정·구성품 확장 열 넷).
   * 상태 이름은 코드 그룹 `MASTER_VERSION_STATUS`가 준다 - 받기 전이거나 목록에 없으면 코드 그대로다.
   */
  bom: {
    paneTitle: 'Danh sách BOM',
    detailPaneTitle: 'Thông tin BOM',
    fields: {
      bomCode: 'Mã BOM',
      bomVersion: 'Rev',
      status: 'Trạng thái',
      isDefault: 'Mặc định',
      validPeriod: 'Thời hạn hiệu lực',
      /* 수량과 단위를 한 칸에 담으므로 단위 라벨을 따로 두지 않는다. */
      baseQty: 'Số lượng cơ sở',
      setDefault: 'Đặt mặc định',
    },
    values: {
      period: (from: string, to: string): string => `${from} ~ ${to}`,
      /** 기본인 줄에 붙이는 표식. 아닌 줄은 값 없음 표기(`values.empty`)를 쓴다 */
      isDefault: 'Mặc định',
      /** 「Rev 3」처럼 사람이 읽는 형태. 표의 숫자 열과 액션 이름이 함께 쓴다 */
      revision: (version: number): string => `Rev ${String(version)}`,
      /** BOM 하나를 한 줄로. 액션 이름과 확인 창이 같은 형태를 쓴다 */
      name: (code: string, version: number): string => `${code} · Rev ${String(version)}`,
    },
    actions: {
      setDefaultRow: (name: string): string => `Đặt ${name} làm mặc định`,
    },
    actionReasons: {
      /* 「무엇이 막혔는지 + 어떻게 푸는지」 - 이 컨트롤의 이름으로 시작한다. */
      alreadyDefault:
        'Đặt mặc định hiện không thực hiện được vì BOM này đã là mặc định. Muốn chuyển mặc định thì hãy đặt ở dòng khác.',
    },
    loading: {
      list: 'Đang tải BOM',
    },
    empty: {
      /* 여기서 만들 수 없는 자료다 - BOM 도 외부 정본이다. */
      noneTitle: 'Chưa đăng ký BOM',
      noneDescription:
        'BOM được nhận từ hệ thống ngoài. Hãy kiểm tra xem hệ thống gốc có dữ liệu hay không.',
      notSelected: 'Chọn BOM ở trên thì nội dung và thành phần của BOM đó hiện ở đây',
      noMatchTitle: 'Không có BOM phù hợp với điều kiện',
      noMatchDescription: 'Hãy bỏ hoặc đổi điều kiện rồi tra cứu lại.',
    },
    filters: {
      codeSearchLabel: 'Tìm mã BOM',
      codeSearchPlaceholder: 'Mã BOM',
      chipCode: (value: string): string => `Mã BOM: ${value}`,
      chipRemoveCode: 'Bỏ điều kiện mã BOM',
    },
    dialog: {
      setDefaultTitle: 'Đặt BOM mặc định',
      /* 고르지 않은 다른 줄이 함께 바뀐다 - 먼저 밝히지 않으면 어느 줄이 왜 내려갔는지 알 수 없다. */
      setDefaultDescription: 'BOM mặc định hiện có của cùng mặt hàng sẽ tự động được bỏ.',
      setDefaultConfirm: 'Đặt làm mặc định',
    },
    actionsColumn: {
      /** 헤더 목록에서 이 BOM 의 내용·구성품을 연다 */
      open: (name: string): string => `Xem thành phần của ${name}`,
    },
  },
  bomTab: {
    splitter: 'Kéo để điều chỉnh độ rộng danh sách mặt hàng cha·BOM',
    listCollapse: 'Thu gọn danh sách mặt hàng cha',
    listExpand: 'Mở danh sách mặt hàng cha',
    parentFacts: 'Chi tiết mặt hàng cha',
    panes: {
      parents: 'Danh sách mặt hàng cha',
    },
    fields: {
      itemType: 'Loại',
      hasBom: 'Chỉ mặt hàng có BOM',
      q: 'Mã·tên mặt hàng',
      bom: 'BOM',
    },
    columns: {
      item: 'Mặt hàng',
      requiredQty: 'Định mức',
      scrapRate: 'Tỷ lệ hao hụt',
      isMandatory: 'Bắt buộc',
    },
    tree: {
      depthLimit: 'Không mở thêm các cấp sâu hơn',
      retry: (label: string): string => `Tải lại cấu trúc con của ${label}`,
      expand: (label: string): string => `Mở ${label}`,
      collapse: (label: string): string => `Thu gọn ${label}`,
      loading: 'Đang tải',
      failed: 'Không tải được cấu trúc con',
      cycle: 'Trùng mặt hàng ở cấp trên',
    },
    values: {
      yes: 'Có',
      no: 'Không',
      loadingName: 'Đang tải',
      failedName: 'Không tải được',
      unknown: 'Không xác định',
      defaultBom: (name: string): string => `${name} (mặc định)`,
    },
    loading: {
      parents: 'Đang tải danh sách mặt hàng cha',
      boms: 'Đang tải BOM',
    },
    empty: {
      parentsBeyondLast: 'Trang này không có mặt hàng cha',
      noParentsTitle: 'Không có mặt hàng cha phù hợp',
      noParentTitle: 'Hãy chọn mặt hàng cha',
      noBomTitle: 'Mặt hàng này không có BOM',
    },
  },
  /*
   * 구성품 - 한 행에 원본 열 여섯과 확장 열 넷이 섞여 있다. 편집 창에 들어가는 라벨은 확장 열 넷뿐이다.
   * 스크랩률에 퍼센트 기호를 쓰지 않는다 - 계약이 0~1 비율이라 못 박았다(A-8).
   */
  component: {
    paneTitle: 'Thành phần',
    fields: {
      sequence: 'Thứ tự',
      componentItem: 'Thành phần',
      /** 수량과 단위를 한 칸에 담는다 - 둘은 따로 읽히지 않는다 */
      requiredQty: 'Lượng cần',
      scrapRate: 'Tỷ lệ hao hụt',
      isMandatory: 'Bắt buộc',
      /** 「등록 공정 · 실사용 공정」을 한 칸에. 나란히 놓아야 비교된다 */
      process: 'Công đoạn đưa vào',
      /** 켜진 확장 표시만 칩으로 */
      extensions: 'Chỉ báo mở rộng',
      edit: 'Sửa',
      routingOperation: 'Công đoạn đưa vào',
      actualUseProcess: 'Công đoạn dùng thực tế',
      lotTraceRequired: 'Bắt buộc truy vết LOT',
      backflushAllowed: 'Cho phép backflush',
    },
    values: {
      mandatory: 'Bắt buộc',
      optional: 'Tùy chọn',
      /** 소요량 한 칸 - 「수량 단위」 */
      quantity: (qty: string, uom: string): string => `${qty} ${uom}`,
      /** 공정 한 칸 - 「등록 · 실사용」 */
      process: (registered: string, actual: string): string => `${registered} · ${actual}`,
      lotTraceRequired: 'Truy vết LOT',
      backflushAllowed: 'Backflush',
      /* 계약이 널을 허용한다 - 비우는 것이 정상 값이라 선택지로 둔다. */
      unassigned: 'Không chỉ định',
      /** 등록 공정 선택지 라벨. 순서는 **목록 내 위치**이며 서버 채번 값이 아니다 */
      routingOperation: (version: number, position: number, name: string): string =>
        `Rev ${String(version)} · ${String(position)}. ${name}`,
    },
    actions: {
      editRow: (name: string): string => `Thiết lập đưa vào của ${name}`,
    },
    actionReasons: {
      /* 「무엇이 막혔는지 + 어떻게 푸는지」 - 이 컨트롤의 이름으로 시작한다. */
      routingOperationEmpty: 'Chưa có luồng công đoạn nên không chọn được.',
    },
    loading: {
      list: 'Đang tải thành phần',
      /* 행 상세를 받는 동안. 이 조회가 끝나야 저장을 열 수 있다(§5.3 6행). */
      detail: 'Đang tải thông tin thành phần',
    },
    dialog: {
      title: 'Thiết lập đưa vào thành phần',
      /* 창에 원본 열이 없다는 사실을 밝힌다 - 서버가 막지 않으므로 화면이 지키는 자리다. */
      originNotice:
        'Cột gốc do hệ thống ngoài sở hữu nên không đổi được ở đây. Chỉ bốn mục dưới đây được lưu.',
    },
    empty: {
      /* 여기서 만들 수 없는 자료다 - 계약에 구성품 추가·삭제 경로가 없다. */
      noneTitle: 'Chưa đăng ký thành phần',
      noneDescription:
        'Thành phần được nhận từ hệ thống ngoài. Hãy kiểm tra xem hệ thống gốc có dữ liệu hay không.',
    },
    /* 이름을 못 받은 것은 편집을 막지 않는다 - 표시만의 문제다. */
    itemNamesLoadFailed: 'Không tải được tên thành phần. Việc sửa không bị ảnh hưởng.',
  },
};
