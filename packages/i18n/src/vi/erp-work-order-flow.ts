import type { ko } from '../ko';
import type { ReasonDetail } from '../ko/erp-work-order-flow';
import type { Translated } from './translated';

const SCREEN_NAME = 'Kế hoạch sản xuất';

const status = {
  BEFORE_PLAN: 'Chưa lập kế hoạch',
  ACTION_REQUIRED: 'Cần xử lý',
  RELEASE_PENDING: 'Chờ phát hành',
  RELEASED: 'Đã phát hành',
  CANCELLED: 'Đã hủy',
};

const steps = {
  master: 'BOM và Routing',
  plan: 'Kế hoạch sản xuất',
  assign: 'Phân bổ 4M',
  release: 'Xác nhận phát hành',
};

const planButtons = {
  add: 'Phân bổ thủ công',
  confirm: 'Hoàn tất lập rồi phân bổ 4M',
};

const reasons = {
  BOM_MISSING: 'Cần chỉ định BOM mặc định',
  ROUTING_MISSING: 'Cần đăng ký công đoạn (Routing)',
  ROUTING_AMBIGUOUS: 'Cần chỉ định công đoạn (Routing) mặc định',
  LINE_UNKNOWN: 'Cần chỉ định dòng sản xuất',
  PLAN_NOT_CONFIRMED: 'Cần hoàn tất lập kế hoạch sản xuất',
  QTY_REMAINING: 'Cần lập kế hoạch cho số lượng còn lại',
  AUTO_PLAN_RERUN_NEEDED: 'Cần chạy lại triển khai kế hoạch sản xuất tự động',
  DRAFT_PLAN_PENDING: 'Cần hoàn tất lập kế hoạch sản xuất',
  PLAN_QTY_REMAINING: 'Cần lập kế hoạch cho số lượng còn lại',
  NO_LIVE_WORK_ORDER: 'Cần thêm kế hoạch',
  WORK_ORDER_LINE_MISSING: 'Cần chỉ định dòng sản xuất cho W/O',
  WORK_ORDER_LOCATION_MISSING: 'Cần chỉ định vị trí nhập kho thành phẩm',
  LINE_PLANT_MISMATCH: 'Cần đổi dòng sản xuất của W/O',
};

const pendingWorkOrders = (count: number | undefined): string =>
  count === undefined ? 'Một số W/O chưa phát hành' : `${String(count)} W/O chưa phát hành`;

const qtyRemainingHelp = ({ orderQty, plannedQty, uom = '' }: ReasonDetail): string =>
  orderQty !== undefined && plannedQty !== undefined
    ? `Trong số lượng đặt ${`${orderQty} ${uom}`.trim()}, mới lập kế hoạch ${`${plannedQty} ${uom}`.trim()}. Phải lập kế hoạch cho số lượng còn lại ở bước ${steps.plan}.`
    : `Số lượng đã lập xong ít hơn số lượng đặt. Phải lập kế hoạch cho số lượng còn lại ở bước ${steps.plan}.`;

export const erpWorkOrderFlow: Translated<typeof ko.erpWorkOrderFlow> = {
  title: SCREEN_NAME,
  breadcrumbRoot: 'Sản xuất',

  access: {
    forbiddenTitle: `Không có quyền ${SCREEN_NAME}`,
    forbidden: (menuPath: string): string =>
      `Cần quyền «${SCREEN_NAME}» để xem màn hình này. Quản trị viên có thể cấp quyền này cho vai trò ở menu «${menuPath}», hãy đề nghị quản trị viên.`,
    forbiddenNoMenu: `Cần quyền «${SCREEN_NAME}» để xem màn hình này. Hãy đề nghị quản trị viên cấp quyền.`,
  },

  counts: {
    allName: 'Tất cả',
  },

  status,
  reasons: {
    ...reasons,
    more: (count: number): string => `và ${String(count)} mục khác`,
    unknown: (code: string): string => `${status.ACTION_REQUIRED}(${code})`,
  },
  reasonHelp: {
    BOM_MISSING: (): string =>
      'Mặt hàng này không có BOM mặc định hoặc có từ hai trở lên. Phải chỉ định một BOM mặc định ở Thông tin mặt hàng · BOM.',
    ROUTING_MISSING: (): string =>
      'Mặt hàng này không có công đoạn (Routing) dùng được. Phải đăng ký ở màn hình công đoạn (Routing).',
    ROUTING_AMBIGUOUS: (): string =>
      `Mặt hàng này có nhiều công đoạn (Routing) dùng được nhưng không có mặc định hoặc có từ hai mặc định trở lên. Phải chỉ định một mặc định ở màn hình công đoạn (Routing) hoặc chọn ở bước ${steps.master}.`,
    LINE_UNKNOWN: (): string =>
      `Kế hoạch sản xuất chưa có dòng sản xuất. Hãy chọn dòng sản xuất ở bước ${steps.plan}, hoặc ở Dữ liệu gốc › Thông tin mặt hàng · BOM › tab Thiết bị · khuôn, chỉ định gán tự động (★) cho thiết bị thuộc dòng rồi chạy lại triển khai kế hoạch sản xuất tự động.`,
    PLAN_NOT_CONFIRMED: (): string =>
      `Có kế hoạch sản xuất đang soạn. Phải hoàn tất lập ở bước ${steps.plan}.`,
    QTY_REMAINING: (detail: ReasonDetail): string => qtyRemainingHelp(detail),
    AUTO_PLAN_RERUN_NEEDED: (): string =>
      'Dữ liệu gốc đã đủ hoặc triển khai kế hoạch sản xuất tự động đã thất bại. Phải nhấn [Chạy lại triển khai kế hoạch sản xuất tự động] ở góc trên bên phải màn hình xử lý.',
    DRAFT_PLAN_PENDING: (): string =>
      `Có kế hoạch sản xuất đang soạn. Phải hoàn tất lập ở bước ${steps.plan}.`,
    PLAN_QTY_REMAINING: (detail: ReasonDetail): string => qtyRemainingHelp(detail),
    NO_LIVE_WORK_ORDER: (): string =>
      `Kế hoạch đã lập xong không có W/O hoặc tất cả đã bị hủy. Ở bước ${steps.plan}, hãy lập lại số lượng cần bằng [${planButtons.add}] rồi nhấn [${planButtons.confirm}].`,
    WORK_ORDER_LINE_MISSING: ({ workOrderCount }: ReasonDetail): string =>
      `${pendingWorkOrders(workOrderCount)} không có dòng sản xuất. Phải chỉ định dòng sản xuất ở bước ${steps.assign}.`,
    WORK_ORDER_LOCATION_MISSING: ({ workOrderCount }: ReasonDetail): string =>
      `${pendingWorkOrders(workOrderCount)} chưa được chỉ định vị trí nhập kho thành phẩm. Hãy kiểm tra vị trí nhập kho ở bước ${steps.assign}.`,
    LINE_PLANT_MISMATCH: ({ workOrderCount }: ReasonDetail): string =>
      `Dòng sản xuất của ${pendingWorkOrders(workOrderCount)} thuộc nhà máy khác với ERP W/O này. Phải đổi sang dòng sản xuất của nhà máy này ở bước ${steps.assign}.`,
    unknown: (): string => 'Phải mở màn hình xử lý để xem việc còn lại.',
  },

  filters: {
    pane: 'Điều kiện tra cứu',
    state: 'Trạng thái xử lý',
    q: 'Tìm theo số',
    qPlaceholder: 'Nhập số ERP W/O',
    plannedFrom: 'Ngày bắt đầu kế hoạch (từ)',
    plannedTo: 'Ngày bắt đầu kế hoạch (đến)',
    datePlaceholder: 'Chọn ngày',
    plant: 'Nhà máy',
    allPlants: 'Tất cả',
    plantChip: (name: string): string => `Nhà máy: ${name}`,
    item: 'Mặt hàng',
    allItems: 'Tất cả',
  },

  list: {
    pane: 'Danh sách ERP W/O',
    caption: SCREEN_NAME,
    columns: {
      orderNo: 'Số ERP W/O',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      itemType: 'Loại mặt hàng',
      uom: 'Đơn vị',
      orderQty: 'Số lượng ERP W/O',
      plannedStartDate: 'Ngày bắt đầu kế hoạch',
      dueDate: 'Ngày giao',
      planQty: 'Số lượng đã lập',
      confirmedPlanQty: 'Số lượng lập xong',
      draftPlanQty: 'Số lượng đang lập',
      remainingQty: 'Số lượng còn lại',
      pendingWorkOrders: 'W/O chưa phát hành',
      status: 'Trạng thái xử lý',
      open: 'Mở',
    },
    pendingWorkOrders: (pending: number, total: number): string =>
      `${String(pending)} / ${String(total)}`,
    openRow: (orderNo: string): string => `Mở màn hình xử lý ${orderNo}`,
    checkRow: (orderNo: string): string => `Chọn ${orderNo}`,
    checkAll: 'Chọn tất cả',
    loading: `Đang tải ${SCREEN_NAME}`,
    loadFailed: `Không tải được ${SCREEN_NAME}`,
    loadFailedDescription: 'Hãy tra cứu lại sau giây lát.',
    emptyTitle: 'Không có ERP W/O khớp điều kiện',
    emptyDescription: 'Hãy đổi điều kiện tra cứu rồi tra cứu lại.',
    emptyActionRequiredTitle: 'Không có ERP W/O cần xử lý',
    emptyActionRequiredDescription: `Mục «${status.RELEASE_PENDING}» hãy chọn ở điều kiện đó rồi phát hành hàng loạt.`,
  },

  bulk: {
    plan: 'Lập kế hoạch sản xuất',
    planHelp: 'Tự chỉ định ngày, dòng, số lượng',
    autoPlanShortHelp: 'Tra cứu đề xuất rồi xem lại · bổ sung',
    releaseShortHelp: 'Chuyển W/O đã phân bổ xong',
    release: 'Phát hành W/O hàng loạt',
    autoPlan: 'Triển khai kế hoạch sản xuất tự động',
    selectionActions: 'Xử lý ERP W/O đã chọn',
    selected: (count: number): string => `${count} ERP W/O đã chọn`,
    selectionHelp: 'Xử lý các ERP W/O đã chọn.',
    releaseHelp: 'Phát hành ra hiện trường các W/O đã phân bổ 4M xong.',
    itemName: 'W/O',
    reasons: {
      noneChecked: 'Hãy chọn ERP W/O cần xử lý trong danh sách bên dưới.',
      running: 'Đang thực hiện thao tác hàng loạt',
    },
    releaseDialog: {
      title: 'Phát hành W/O hàng loạt',
      target: (count: number): string => `Đối tượng: ${String(count)} ERP W/O`,
      task: 'phát hành',
      effects: [
        'Đổi trạng thái W/O: phát hành',
        'Phát trước LOT sản xuất',
        'Phát hành yêu cầu xuất kho',
        'Lệnh lấy hàng (khi có vật tư đưa vào)',
        'Yêu cầu kiểm tra công đoạn (PQC) (khi là công đoạn kiểm tra)',
      ],
      skipTitle: 'Điều kiện không xử lý',
      skipConditions: [
        'W/O chưa có dòng sản xuất hoặc vị trí mặc định',
        'W/O chưa đăng ký cỡ LOT mặc định của mặt hàng',
        'ERP W/O không có W/O để phát hành',
      ],
      forecastTitle: 'Dự báo kết quả',
      forecast: (processed: number, partial: number, skipped: number, workOrders: number): string =>
        `Xử lý ${String(processed)} mục, xử lý một phần ${String(partial)} mục, chưa xử lý ${String(skipped)} mục (dự kiến phát hành ${String(workOrders)} W/O)`,
      forecasting: 'Đang kiểm tra W/O để phát hành',
      nothing:
        'Không có đối tượng nào được xử lý. Hãy phân bổ 4M xong ở màn hình xử lý rồi phát hành',
      irreversible: 'Sau khi phát hành thì không sửa được.',
      confirm: 'Phát hành',
    },
    autoPlanDialog: {
      title: 'Triển khai kế hoạch sản xuất tự động',
      target: (count: number): string => `Đối tượng: ${String(count)} ERP W/O`,
      task: 'triển khai kế hoạch sản xuất tự động',
      effects: [
        'Soạn và chốt kế hoạch sản xuất',
        'Triển khai W/O',
        'Tự động gán thiết bị và khuôn đã chỉ định ★ cho mặt hàng',
      ],
      skipTitle: 'Điều kiện không xử lý',
      skipConditions: [
        'ERP W/O không có BOM hoặc Routing mặc định, hoặc chưa xác định được một',
        'ERP W/O có số lượng kế hoạch đã chốt ít hơn số lượng đặt và không có kế hoạch đang soạn (số lượng còn lại lập ở bước kế hoạch sản xuất)',
      ],
      draftNote:
        'Nếu không xác định được dòng sản xuất thì chỉ tạo kế hoạch đang soạn, không chốt.',
      confirm: 'Thực hiện',
    },
    resultTitle: {
      release: 'Kết quả phát hành W/O hàng loạt',
      autoPlan: 'Kết quả triển khai kế hoạch sản xuất tự động',
    },
    outcomeReasons: {
      noWorkOrders: 'Không có W/O để phát hành',
      setupMissing: 'Chưa có dòng hoặc vị trí mặc định',
      noLotSize: 'Mặt hàng chưa có cỡ LOT mặc định',
      draft: reasons.PLAN_NOT_CONFIRMED,
      failed: 'Không thực hiện được',
    },
  },

  process: {
    title: 'Lập kế hoạch sản xuất',
    orderNumber: 'Số ERP W/O',
    back: 'Về danh sách kế hoạch sản xuất',
    loading: 'Đang tải ERP W/O',
    notFound: 'Không tìm thấy ERP W/O có số này',
    notFoundDescription: 'Hãy chọn lại trong danh sách công việc.',
    loadFailed: 'Không tải được ERP W/O',
    retry: 'Thử lại',
    allocation: {
      clear: 'Không trùng',
      checkPlanTime: 'Cần kiểm tra thời gian kế hoạch',
      overlap: (count: number): string => `Trùng thời gian phân bổ ${String(count)}`,
      unregistered: (count: number): string => `Chưa đăng ký thời gian phân bổ ${String(count)}`,
    },
    stockStatus: {
      ENOUGH: 'Đủ',
      SHORT: 'Thiếu',
      NOT_COMPARABLE: 'Không xác định được tồn kho',
    },
    summary: {
      item: 'Mặt hàng',
      orderQty: 'Số lượng ERP W/O',
      dueDate: 'Ngày giao',
      erpNo: 'Số gốc ERP',
    },
    placeholders: {
      splitCount: 'Nhập số kế hoạch sau khi chia',
      perPlanQty: 'Nhập lượng sản xuất mỗi kế hoạch',
      plannedQty: 'Nhập lượng sản xuất',
      distributionQty: 'Nhập số lượng phân bổ',
      dailyQty: 'Nhập số lượng',
      equipmentKeyword: 'Nhập mã thiết bị · tên thiết bị',
    },
    autoPlanResult: {
      CONFIRMED: 'Đã chốt kế hoạch bằng triển khai kế hoạch sản xuất tự động',
      DRAFT: 'Kế hoạch chưa chốt. Hãy bổ sung ở kế hoạch sản xuất',
      NOT_PLANNED: 'Chưa triển khai tự động. Hãy kiểm tra kế hoạch sản xuất và dữ liệu gốc',
      running: 'Triển khai kế hoạch sản xuất tự động đang chạy. Hãy chạy lại sau giây lát',
    },
    steps,
    pastSummary: {
      bom: 'BOM',
      routing: 'Routing',
      revision: (code: string, version: number): string => `${code} (Rev ${String(version)})`,
      confirmedQty: 'Số lượng đã chốt',
      line: 'Dòng sản xuất',
      assigned: 'Đã phân bổ xong',
      workOrders: (count: number): string => `${String(count)} W/O`,
      unset: 'Chưa chỉ định',
    },
    remaining: {
      pastPlanDate: 'Ngày kế hoạch đã qua. Hãy sửa sang ngày từ hôm nay trở đi.',
      bomMissing: 'Phải xác định một BOM mặc định ERP mới tiếp tục được',
      routingMissing: 'Phải đăng ký Routing mới tiếp tục được',
      loadFailed: 'Không tải được dữ liệu gốc. Hãy thử lại',
      select: (targetWithJosa: string): string => `Hãy chọn ${targetWithJosa}`,
      addPlan: 'Hãy thêm kế hoạch sản xuất',
      enter: (plan: string, fieldWithJosa: string): string =>
        `Hãy nhập ${fieldWithJosa} của ${plan}`,
      chooseLine: (plan: string): string => `Hãy chọn dòng của ${plan}`,
      slotTaken: (plan: string, where: string, holder: string): string =>
        `${plan}: ${where} đã có ${holder}. Hãy đổi ngày, dòng sản xuất hoặc ca`,
      slotChecking: 'Đang kiểm tra kế hoạch khác cùng dòng và ca',
      slotCheckFailed: 'Không kiểm tra được kế hoạch khác cùng dòng và ca. Hãy tải lại',
      planBomMissing: (plan: string): string =>
        `Chưa xác định được một BOM mặc định ERP dùng cho ${plan} nên không lưu được. Hãy đề nghị người phụ trách ERP kiểm tra`,
      planRoutingMissing: (plan: string): string =>
        `Chưa xác định Routing dùng cho ${plan} nên không lưu được. Hãy kiểm tra bước BOM và Routing`,
      saveFailed: 'Không lưu được kế hoạch. Hãy kiểm tra lỗi',
      qtyShort: (qty: string): string => `Còn lại ${qty}. Hãy thêm kế hoạch`,
      qtyOver: (qty: string): string => `Nhiều hơn số lượng mục tiêu ${qty}. Hãy giảm số lượng`,
      canProceed: (stepWithJosa: string): string => `Có thể tiếp tục ${stepWithJosa}`,
      checking: 'Đang kiểm tra có phát hành được không',
      saveChanges: (workOrderNo: string): string => `Hãy lưu thay đổi của ${workOrderNo}`,
      noWorkOrders: 'Kế hoạch đã lập xong không có W/O. Hãy kiểm tra kế hoạch sản xuất',
      unassigned: (count: number): string => `${String(count)} W/O chưa phân bổ.`,
      pickUnassigned: 'Hãy chọn W/O chưa phân bổ xong trong danh sách',
      choose: (operation: string, fieldWithJosa: string): string =>
        `Hãy chọn ${fieldWithJosa} của công đoạn ${operation}`,
      resolve: (findingWithJosa: string): string => `Hãy giải quyết ${findingWithJosa}`,
      releaseFinal: 'Sau khi phát hành thì không sửa được',
      enterLot: (itemCode: string): string =>
        itemCode
          ? `Mặt hàng ${itemCode} chưa có cỡ LOT mặc định`
          : 'Mặt hàng chưa có cỡ LOT mặc định',
      remainingOrders: (count: number): string => `Còn ${String(count)} ERP W/O`,
    },
    links: {
      bom: 'Mở tra cứu BOM',
      routing: 'Mở màn hình Routing',
      item: 'Mở thông tin mặt hàng',
    },
    master: {
      orderNo: 'ERP W/O',
      item: 'Mặt hàng',
      checked: 'Đã chọn bản sửa đổi',
      needsCheck: 'Cần chọn bản sửa đổi',
      heading: 'BOM · Routing',
      bom: 'BOM',
      routing: 'Routing',
      placeholder: 'Hãy chọn bản sửa đổi',
      selectPrompt: 'Hãy chọn ERP W/O.',
      revision: (code: string, version: number, _status?: string): string =>
        `${code} Rev ${String(version)}`,
      effective: (from: string, to: string): string => `Hiệu lực ${from} ~ ${to}`,
      periodOpen: 'Không có ngày kết thúc',
      autoSelected: 'Bản sửa đổi mặc định',
    },
    plan: {
      heading: 'Lập kế hoạch sản xuất',
      add: planButtons.add,
      confirm: planButtons.confirm,
      saveDraft: 'Lưu kế hoạch',
      workspace: {
        views: 'Xem kế hoạch sản xuất',
        grid: 'Danh sách',
        week: 'Lịch',
        weekHeading: 'Lập theo dòng sản xuất',
        boardUnits: 'Đơn vị xem',
        unitWeek: 'Tuần',
        unitMonth: 'Tháng',
        today: 'Hôm nay',
        gridHeading: 'Danh sách kế hoạch',
        editor: 'Sửa kế hoạch đã chọn',
        orderQty: 'Số lượng mục tiêu',
        confirmedQty: 'Số lượng đã lập',
        draftQty: 'Số lượng đã lập',
        plannedQty: 'Số lượng đã lập',
        remainingQty: 'Số lượng còn lại',
        excessQty: 'Số lượng vượt',
        unconfirmed: 'Đang lập',
        readinessDone: 'Hoàn tất',
        readinessRequired: 'Cần',
        confirmedState: 'Lập xong',
        unassigned: 'Chưa chỉ định dòng sản xuất',
        selectPrompt: 'Hãy chọn kế hoạch trong bảng lập',
        unsavedSummary:
          'Bao gồm số lượng đang sửa. Hãy lưu kế hoạch hoặc hoàn tất lập ở thanh bên dưới.',
        previousWeek: 'Tuần trước',
        nextWeek: 'Tuần sau',
        previousMonth: 'Tháng trước',
        nextMonth: 'Tháng sau',
        weekdays: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
        outsideWeek: 'Kế hoạch của tuần khác',
        outsideMonth: 'Kế hoạch của tháng khác',
        weekTotal: 'Tổng tuần',
        selectPlan: (name: string): string => `Chọn ${name}`,
      },
      newRow: (displayNo: number): string => `Kế hoạch mới ${String(displayNo)}`,
      newStatus: 'Mới',
      columns: {
        planNo: 'Số kế hoạch',
        planDate: 'Ngày kế hoạch',
        plannedQty: 'Lượng sản xuất',
        line: 'Dòng sản xuất',
        shift: 'Ca',
        status: 'Trạng thái',
        remarks: 'Ghi chú',
        actions: 'Thao tác dòng',
      },
      fieldLabel: (rowName: string, field: string): string => `${rowName} ${field}`,
      errors: {
        REQUIRED: 'Giá trị bắt buộc.',
        INVALID_DATE: 'Hãy chọn ngày hợp lệ.',
        INVALID_QUANTITY: 'Hãy nhập số lượng lớn hơn 0.',
        INVALID_SELECTION: 'Hãy chọn lại trong danh sách.',
      },
      remove: (rowName: string): string => `Xóa ${rowName}`,
      removeShort: 'Xóa',
      failedTitle: 'Không lưu được kế hoạch',
      empty: 'Chưa có kế hoạch sản xuất nào được đăng ký',
      total: (planned: string, ordered: string, uom: string): string =>
        `Tổng số lượng đã lập ${planned} / ${ordered} ${uom}`,
    },
    pickers: {
      line: 'Chọn dòng sản xuất',
      equipment: 'Chọn thiết bị',
      mold: 'Chọn khuôn',
      worker: 'Chọn công nhân',
      location: 'Chọn vị trí',
      columns: {
        lineCode: 'Mã dòng',
        lineName: 'Tên dòng',
        equipmentCode: 'Mã thiết bị',
        equipmentName: 'Tên thiết bị',
        moldCode: 'Mã khuôn',
        moldName: 'Tên khuôn',
        workerNo: 'Mã nhân viên',
        workerName: 'Họ tên',
        locationCode: 'Mã vị trí',
        locationName: 'Tên vị trí',
        warehouse: 'Kho',
      },
    },
    assign: {
      listHeading: 'Danh sách W/O',
      gridHeading: 'Phân bổ 4M cho W/O',
      gridCount: (total: number, pending: number): string =>
        pending > 0
          ? `${String(total)} mục, cần phân bổ ${String(pending)} mục`
          : `${String(total)} mục`,
      columns: {
        workOrderNo: 'Số W/O',
        operation: 'Công đoạn',
        status: 'Phân bổ',
        planDate: 'Ngày kế hoạch',
        quantity: 'Số lượng',
        fgWarehouse: 'Kho nhập',
        check: 'Kiểm tra',
        workOrderStatus: 'Trạng thái',
      },
      done: 'Đã phân bổ xong',
      pending: 'Cần phân bổ',
      empty: 'Không có W/O để phát hành',
      selectPrompt: 'Hãy chọn W/O trong danh sách bên trái',
      editorHeading: 'Phân bổ 4M',
      editorLabel: (workOrderNo: string): string => `Phân bổ 4M cho ${workOrderNo}`,
      editorTitle: (workOrderNo: string, operation: string): string =>
        `${workOrderNo} ${operation}`,
      groups: {
        equipmentAndMold: 'Thiết bị và khuôn',
        workerAndShift: 'Công nhân và ca',
        plan: 'Thời gian kế hoạch',
        location: 'Thiết lập vị trí',
      },
      shiftOption: (name: string, start: string, end: string): string =>
        `${name} ${start} ~ ${end}`,
      fields: {
        productionLineId: 'Dòng sản xuất',
        plannedEquipmentId: 'Thiết bị',
        plannedMoldId: 'Khuôn',
        responsibleWorkerId: 'Công nhân',
        plannedShiftId: 'Ca',
        defaultFgLocationId: 'Kho nhập thành phẩm',
        defaultScrapLocationId: 'Vị trí phế liệu',
        plannedStartAtLocal: 'Bắt đầu kế hoạch',
        plannedEndAtLocal: 'Kết thúc kế hoạch',
        priorityNo: 'Độ ưu tiên',
      },
      fold: {
        change: 'Đổi',
        changeLabel: (name: string): string => `Đổi ${name}`,
        lineLocations: 'Vị trí mặc định của dòng',
        locations: 'Vị trí mặc định',
        shiftPlan: 'Kế hoạch theo ca',
        plan: 'Kế hoạch',
        wip: 'WIP',
        fg: 'Kho nhập thành phẩm',
        scrap: 'Phế liệu',
        start: 'Bắt đầu',
        end: 'Kết thúc',
        priority: 'Độ ưu tiên',
        unset: 'Chưa chỉ định',
        afterLine: 'Sẽ điền khi chọn dòng sản xuất',
      },
      lineHint: 'Khi chọn dòng sản xuất, sẽ điền vị trí mặc định của dòng đó.',
      lineHintLabel: 'Trợ giúp dòng sản xuất',
      shiftPlaceholder: 'Hãy chọn ca',
      shiftNone: 'Không phân bổ',
      recommend: {
        group: (label: string): string => `Gợi ý ${label}`,
        apply: (label: string, name: string): string => `Áp dụng gợi ý ${label}: ${name}`,
        chip: (code: string): string => `Gợi ý ${code}`,
      },
      check: {
        loading: 'Đang kiểm tra',
        blocked: 'Kiểm tra: chặn',
        warning: 'Kiểm tra: cảnh báo',
        passed: 'Kiểm tra: đạt',
      },
      actions: {
        check: 'Chạy lại kiểm tra',
        reset: 'Hủy thay đổi',
        save: 'Lưu phân bổ',
        noChanges: 'Không có nội dung phân bổ đã thay đổi.',
      },
      loadFailed: 'Không tải được W/O',
    },
    release: {
      selectPrompt: 'Hãy chọn W/O.',
      orderNo: 'ERP W/O',
      item: 'Mặt hàng',
      itemCode: 'Mã mặt hàng',
      itemName: 'Tên mặt hàng',
      planDate: 'Ngày kế hoạch',
      line: 'Dòng sản xuất',
      empty: 'Không có W/O để phát hành.',
      count: (count: number): string => `${String(count)} mục`,
      needsCheck: (count: number): string => `Cần kiểm tra ${String(count)} mục`,
      heading: 'Xác nhận phát hành',
      columns: {
        workOrderNo: 'Số W/O',
        operation: 'Công đoạn',
        orderQty: 'Số lượng W/O',
        lotSize: 'Số lượng mỗi LOT',
        lotCount: 'Số LOT dự kiến tạo',
      },
      lotSizeLabel: (workOrderNo: string): string => `Số lượng mỗi LOT của ${workOrderNo}`,
      task: 'phát hành',
      effects: {
        status: 'Trạng thái W/O',
        statusValue: (count: number): string => `Phát hành ${String(count)} mục`,
        lots: 'LOT sản xuất',
        lotsValue: (count: number): string => `Phát trước ${String(count)} LOT`,
        lotsPending: 'Kiểm tra sau khi thiết lập cỡ LOT mặc định của mặt hàng',
        materials: 'Yêu cầu xuất kho',
        materialsValue: 'Phát hành',
        picking: 'Lệnh lấy hàng',
        pickingValue: 'Khi có vật tư đưa vào',
        pqc: 'Yêu cầu kiểm tra công đoạn (PQC)',
        pqcValue: 'Khi là công đoạn kiểm tra',
      },
      checks: {
        plan: 'Kế hoạch sản xuất',
        assign: 'Phân bổ 4M',
        material: 'Lượng cần vật tư',
        terminal: 'Máy quét đã kết nối',
        columns: { plan: 'Kế hoạch', assign: '4M', material: 'Vật tư', terminal: 'Máy quét' },
        ok: 'Không có vấn đề',
        warn: 'Cần kiểm tra',
        none: 'Không có đối tượng',
        pending: 'Đang tra cứu',
        failed: 'Tra cứu thất bại',
        planPast: 'Đã qua ngày kế hoạch',
        erpWarehouseDiffers: 'Khác kho nhập ERP',
        materialKinds: (count: number): string => `${String(count)} loại`,
        materialShort: (count: number): string => `Thiếu ${String(count)} loại`,
        materialRate: (count: number): string => `Nhập tỷ lệ quy đổi ${String(count)} loại`,
        materialNone: 'Không có vật tư cần yêu cầu xuất kho',
        terminalCount: (count: number): string => `${String(count)} máy`,
        terminalNone: 'Không có máy quét đã kết nối',
        terminalUnknown: 'Cần kiểm tra thông tin kết nối công đoạn',
        openTerminals: 'Mở quản lý máy quét',
        lotCount: (count: number): string => `${String(count)} LOT`,
        schedule: (start: string, end: string): string => `${start} ~ ${end}`,
      },
      release: 'Phát hành',
      failed: (workOrderNo: string, reason: string): string => `${workOrderNo}: ${reason}`,
      productionWarehouse: {
        productionDate: 'Ngày sản xuất',
        issueWorkDate: 'Ngày xuất vật tư',
        dates: (first: string, more: number): string =>
          more > 0 ? `${first} và ${String(more)} ngày khác` : first,
        materialsLine: (dates: string): string =>
          `Chờ yêu cầu xuất kho, ngày xuất vật tư ${dates}. Chia theo kho sản xuất. Số phiếu xem ở kết quả phát hành.`,
        decidedAtRelease: 'Quyết định khi phát hành',
        materialsUndetermined:
          'Chờ yêu cầu xuất kho, ngày xuất vật tư được quyết định khi phát hành. Chia theo kho sản xuất. Số phiếu xem ở kết quả phát hành.',
        pickingLine:
          'Lệnh lấy hàng và thông báo bàn giao được gửi lúc 00:00 ngày xuất vật tư. Nếu thiếu tồn kho thì vẫn phát hành và phần thiếu hiện ở tình trạng yêu cầu xuất kho.',
        materialsNow: (date: string): string =>
          `Xuất ngay yêu cầu xuất kho (đã qua ngày xuất vật tư ${date})`,
        pickingNow: 'Lệnh lấy hàng và thông báo bàn giao (ngay)',
        cells: {
          picking: 'Lệnh lấy hàng và thông báo bàn giao',
          materialsAt: (dates: string): string => `Ngày xuất vật tư ${dates}`,
          materialsNow: 'Xuất ngay',
          materialsUndetermined: 'Ngày xuất vật tư quyết định khi phát hành',
          pickingAt: '00:00 ngày xuất vật tư',
          pickingNow: 'Ngay',
        },
        blockedTitle: 'Không phát hành được. Thiếu dữ liệu gốc cần cho yêu cầu xuất kho',
        blocks: {
          PRODUCTION_WAREHOUSE_MISSING: 'Nhà máy này không có kho loại kho sản xuất đang dùng.',
          PRODUCTION_FLOOR_LOCATION_MISSING: 'Dòng sản xuất không có vị trí hiện trường sản xuất.',
        } as Record<string, string>,
        blockLinks: {
          PRODUCTION_WAREHOUSE_MISSING: 'Chỉ định loại kho ở Kho · vị trí',
          PRODUCTION_FLOOR_LOCATION_MISSING: 'Thiết lập ở phân bổ tài nguyên 4M',
        } as Record<string, string>,
        readiness: {
          title: 'Đã phát hành / Tình trạng chuẩn bị vật tư',
          summary: {
            toReplenish: (count: number): string =>
              `${String(count)} loại vật tư cần bổ sung vào kho sản xuất. Bổ sung tự động sẽ yêu cầu kho vật tư từ 3 ngày làm việc trước ngày sản xuất.`,
            unavailable: (count: number): string =>
              `${String(count)} loại vật tư kho vật tư cũng không có. Cần nhập kho.`,
            semiFinishedPending: (count: number): string =>
              `${String(count)} loại bán thành phẩm chưa sản xuất. Khi công đoạn trước làm xong sẽ nhận bằng quét đầu vào.`,
          },
          passed: (count: number): string =>
            `${String(count)} W/O đã quá hạn chuẩn bị vật tư (2 ngày làm việc trước ngày sản xuất). Hãy bấm [Chạy ngay] ở Cài đặt bổ sung tự động.`,
          showDetail: 'Chi tiết',
          hideDetail: 'Thu gọn',
          tableLabel: 'Chi tiết tình trạng chuẩn bị vật tư',
          columns: {
            workOrder: 'W/O',
            kind: 'Phân loại',
            itemCode: 'Mã mặt hàng',
            itemName: 'Tên mặt hàng',
            qty: 'Số lượng',
            readyBy: 'Hạn chuẩn bị',
          },
          kinds: {
            toReplenish: 'Vật tư cần bổ sung',
            unavailable: 'Kho vật tư cũng không có',
            semiFinishedPending: 'Bán thành phẩm chưa sản xuất',
          },
          passedChip: (day: string): string => `Quá hạn ${day}`,
          openShortage: 'Xem yêu cầu xuất kho bị thiếu',
        },
      },
    },
    done: {
      heading: 'Kết quả xử lý',
      success: (orderNo: string, count: number): string =>
        `Đã phát hành ${String(count)} W/O của ${orderNo}`,
      statusLine: (workOrderNo: string, operation: string, status: string): string =>
        `${workOrderNo} ${operation}: ${status}`,
      toWorklist: 'Danh sách kế hoạch sản xuất',
      nextOrder: 'ERP W/O tiếp theo',
      alreadyReleased: 'Tất cả W/O của ERP W/O này đã được phát hành',
    },
  },
};
