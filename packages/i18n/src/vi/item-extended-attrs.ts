import type { ko } from '../ko';
import type { Translated } from './translated';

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
  optionsTruncated:
    'Chỉ hiển thị một phần danh sách chọn. Không thấy giá trị cần tìm thì hãy báo người phụ trách.',
  optionsLoadFailed: 'Không tải được danh sách chọn. Chỉ hiển thị giá trị đang lưu.',
  empty: {
    beyondLastTitle: 'Trang này không có kết quả',
    beyondLastDescription: 'Hãy chuyển về trang đầu.',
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
    loading: 'Đang tải…',
    yes: 'Y',
    no: 'N',
  },
  origin: {
    fields: {
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      itemType: 'Loại mặt hàng',
      baseUom: 'Đơn vị cơ sở',
      spec: 'Quy cách',
      itemGroup: 'Nhóm mặt hàng',
    },
  },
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
      defaultPackageUom: 'Đơn vị gói nhỏ mặc định',
      defaultPackageCount: 'Số gói nhỏ mỗi LOT mặc định',
      boxNumbered: 'Đánh số từng thùng',
      cartLoadQty: 'Số lượng mỗi xe đẩy',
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
    units: {
      days: 'ngày',
      packages: 'kiện',
    },
    defaultPackageCountNote:
      'Số gói nhỏ trong một LOT quản lý vật tư. Kích thước LOT vật tư mặc định ÷ số gói nhỏ phải ra số có tối đa 1 chữ số thập phân. Để trống cả hai thì tạo không có gói nhỏ.',
    boxNumberedNote:
      'Áp dụng cho LOT nhập kho. Bật thì tạo LOT cho từng thùng, tắt thì ghi số thùng vào một LOT.',
    cartLoadQtyNote:
      'Số lượng xếp trên một xe đẩy. Nếu nhập, số lượng yêu cầu vật tư được làm tròn lên theo bội số của giá trị này. Nếu để trống, làm tròn theo đơn vị gói nhỏ. Kích thước LOT và nhãn không thay đổi.',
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
      shelfLifeDaysRequired: 'Bật quản lý hạn sử dụng thì phải nhập hạn sử dụng (ngày).',
      shelfLifeDaysInvalid: 'Hãy nhập hạn sử dụng (ngày) là số nguyên từ 0 trở lên.',
      openedShelfLifeHoursInvalid: 'Hãy nhập thời hạn sau khi mở (giờ) là số nguyên từ 1 trở lên.',
      defaultLotStorageUomInvalid: 'Hãy chọn lại đơn vị bảo quản LOT mặc định.',
      defaultProductionLotSizeInvalid: 'Hãy nhập kích thước LOT mặc định bằng số.',
      packagePair: 'Hãy nhập cùng lúc hoặc để trống cùng lúc đơn vị gói nhỏ và số gói nhỏ mỗi LOT',
      cartLoadQtyInvalid: 'Hãy nhập số lượng mỗi xe đẩy là số lớn hơn 0.',
      packageCountInvalid: 'Hãy nhập số gói nhỏ mỗi LOT là số nguyên từ 1 trở lên.',
      packageNotDivisible:
        'Số gói nhỏ không phù hợp. Hãy nhập giá trị chia hết kích thước LOT vật tư mặc định.',
    },
  },
  productionWarehouse: {
    label: 'Kho sản xuất',
    unassigned: 'Chưa chỉ định',
    unassignedHint: 'Kho sản xuất được chọn theo tồn kho.',
    assign: 'Chỉ định kho sản xuất',
    assignSaveFirst: 'Hãy lưu hoặc hủy thay đổi thuộc tính mở rộng rồi chỉ định.',
    picked: (count: number): string => `Đã chọn ${String(count)}`,
    pickAll: 'Chọn tất cả mặt hàng trong trang này',
    pickRow: (itemCode: string): string => `Chọn ${itemCode} để chỉ định kho sản xuất`,
    itemCount: (count: number): string => `${String(count)} mặt hàng`,
    itemCodes: (codes: string[], more: number): string =>
      more === 0 ? codes.join(', ') : `${codes.join(', ')} và ${String(more)} mã khác`,
    materialWarehouse: (code: string): string => `Nhận từ kho vật tư ${code}`,
    noMaterialWarehouse: 'Chưa liên kết kho vật tư',
    option: (code: string, materialCode: string | null): string =>
      materialCode === null ? code : `${code} (nhận từ ${materialCode})`,
    appliesToNew: 'Áp dụng từ các W/O phát hành mới.',
    loading: 'Đang tải kho sản xuất',
  },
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
      sameUom: 'Đơn vị trước quy đổi và đơn vị sau quy đổi phải khác nhau.',
      conversionRateInvalid: 'Hãy nhập tỷ lệ quy đổi là số lớn hơn 0.',
      validRangeReversed: 'Hiệu lực đến phải bằng hoặc sau hiệu lực từ.',
      duplicateKey: 'Đã có dòng trùng cả đơn vị trước quy đổi · đơn vị sau quy đổi · hiệu lực từ.',
      duplicateInList:
        'Có dòng trùng cả đơn vị trước quy đổi · đơn vị sau quy đổi · hiệu lực từ. Hãy dọn các dòng trùng.',
    },
  },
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
  bom: {
    paneTitle: 'Danh sách BOM',
    detailPaneTitle: 'Thông tin BOM',
    fields: {
      bomCode: 'Mã BOM',
      bomVersion: 'Rev',
      status: 'Trạng thái',
      isDefault: 'Mặc định',
      validPeriod: 'Thời hạn hiệu lực',
      baseQty: 'Số lượng cơ sở',
      setDefault: 'Đặt mặc định',
    },
    values: {
      period: (from: string, to: string): string => `${from} ~ ${to}`,
      isDefault: 'Mặc định',
      revision: (version: number): string => `Rev ${String(version)}`,
      name: (code: string, version: number): string => `${code} · Rev ${String(version)}`,
    },
    actions: {
      setDefaultRow: (name: string): string => `Đặt ${name} làm mặc định`,
    },
    actionReasons: {
      alreadyDefault:
        'Đặt mặc định hiện không thực hiện được vì BOM này đã là mặc định. Muốn chuyển mặc định thì hãy đặt ở dòng khác.',
    },
    loading: {
      list: 'Đang tải BOM',
    },
    empty: {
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
      setDefaultDescription: 'BOM mặc định hiện có của cùng mặt hàng sẽ tự động được bỏ.',
      setDefaultConfirm: 'Đặt làm mặc định',
    },
    actionsColumn: {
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
  component: {
    paneTitle: 'Thành phần',
    fields: {
      sequence: 'Thứ tự',
      componentItem: 'Thành phần',
      requiredQty: 'Lượng cần',
      scrapRate: 'Tỷ lệ hao hụt',
      isMandatory: 'Bắt buộc',
      process: 'Công đoạn đưa vào',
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
      quantity: (qty: string, uom: string): string => `${qty} ${uom}`,
      process: (registered: string, actual: string): string => `${registered} · ${actual}`,
      lotTraceRequired: 'Truy vết LOT',
      backflushAllowed: 'Backflush',
      unassigned: 'Không chỉ định',
      routingOperation: (version: number, position: number, name: string): string =>
        `Rev ${String(version)} · ${String(position)}. ${name}`,
    },
    actions: {
      editRow: (name: string): string => `Thiết lập đưa vào của ${name}`,
    },
    actionReasons: {
      routingOperationEmpty: 'Chưa có luồng công đoạn nên không chọn được.',
    },
    loading: {
      list: 'Đang tải thành phần',
      detail: 'Đang tải thông tin thành phần',
    },
    dialog: {
      title: 'Thiết lập đưa vào thành phần',
      originNotice:
        'Cột gốc do hệ thống ngoài sở hữu nên không đổi được ở đây. Chỉ bốn mục dưới đây được lưu.',
    },
    empty: {
      noneTitle: 'Chưa đăng ký thành phần',
      noneDescription:
        'Thành phần được nhận từ hệ thống ngoài. Hãy kiểm tra xem hệ thống gốc có dữ liệu hay không.',
    },
    itemNamesLoadFailed: 'Không tải được tên thành phần. Việc sửa không bị ảnh hưởng.',
  },
};
