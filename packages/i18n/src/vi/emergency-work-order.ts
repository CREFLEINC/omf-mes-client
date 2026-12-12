import type { ko } from '../ko';
import type { Translated } from './translated';

export const emergencyWorkOrder: Translated<typeof ko.emergencyWorkOrder> = {
  title: 'Phát hành W/O khẩn',
  breadcrumbRoot: 'Thực thi sản xuất',

  fixedTerms: {
    title: 'Điều kiện phát hành khẩn',

    type: {
      label: 'Loại',
      value: 'Khẩn',
    },
    approval: {
      label: 'Phê duyệt',
      value: 'Không có',
    },
    materialRequest: {
      label: 'Yêu cầu xuất kho',
      value: 'Không tự phát hành',
      note: 'Vật tư cần thiết hãy yêu cầu ở «Xuất kho sản xuất».',
    },
    resource: {
      label: 'Phân bổ nguồn lực',
      value: 'Không có',
      note: 'Nguồn lực do hiện trường phân bổ.',
    },

    materialRequestLink: 'Đi tới màn hình xuất kho sản xuất',

    internalOrder: 'W/O khẩn không gắn với P/O của ERP và được phát hành bằng số quản lý riêng.',
  },

  form: {
    title: 'Thông tin phát hành',
    item: 'Mặt hàng',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    orderQty: 'Số lượng',
    plannedEnd: 'Ngày giao',
    reason: 'Lý do phát hành',

    itemRequired: 'Hãy chọn mặt hàng trước.',
    qtyRequired: 'Hãy nhập số lượng.',
    qtyNotNumber: 'Số lượng phải nhập bằng số.',
    qtyTooLong: 'Số lượng chỉ nhập được tối đa 12 chữ số phần nguyên và 6 chữ số thập phân.',
    qtyNotPositive: 'Số lượng phải lớn hơn 0.',
    dueInvalid: 'Ngày này không có trên lịch. Hãy chọn lại.',

    reasonRequired: 'Hãy nhập lý do phát hành.',
    reasonPlaceholder: 'Hãy nhập lý do phát hành khẩn',

    optional: 'tùy chọn',
  },

  uomUnknown: 'Đang xác nhận đơn vị',

  action: 'Phát hành · phát đi',
  actionTitle: 'Chuẩn bị phát hành',

  expansion: {
    title: 'Triển khai tự động',
    bom: 'BOM',
    routing: 'Routing',
    revision: 'Bản sửa đổi',
    revisionLabel: 'Hãy chọn phát hành theo bản sửa đổi Routing nào',
    operations: 'Công đoạn',

    columns: {
      seq: 'Thứ tự',
      operation: 'Công đoạn',
      qty: 'Số lượng',
    },

    selectItem: 'Chọn mặt hàng thì hệ thống sẽ tải thông tin BOM và Routing.',
    loading: 'Đang nhận phần triển khai.',
    loadError: 'Chưa nhận được phần triển khai. Hãy thử lại sau giây lát.',

    revisionStatus: (statusCode: string) => `Trạng thái ${statusCode}`,

    revisionChoiceReason:
      'Bảng vật tư có bản được chỉ định mặc định nên đã tự chọn. Thứ tự công đoạn không có chỉ định mặc định nên bạn phải tự chọn.',

    revisionMultiple: (count: number) =>
      `Hiện có ${String(count)} bản sửa đổi dùng được. Hãy tự chọn phát hành theo bản nào — màn hình không chọn thay bạn.`,

    lotNotice: 'Phát toàn bộ số lượng lệnh thành 1 LOT.',
  },

  handover: {
    title: 'W/O khẩn chưa được phát đi',

    tableCaption: 'Danh sách lệnh cần tiếp nhận',

    lead: 'Đây là những lệnh đã được tạo nhưng chưa phát đi xong. Phát hành và phát đi là hai bước nên có thể dừng ở giữa. Đừng phát hành mới, chỉ cần phát đi lại — phát hành mới sẽ thành hai lệnh giống nhau.',

    columns: {
      workOrderNo: 'Số W/O',
      orderQty: 'Số lượng lệnh',
      reason: 'Lý do',
    },

    reasonEmpty: '—',

    itemNotShown: 'Tên mặt hàng không hiện trong danh sách này. Hãy xác nhận bằng số W/O và lý do.',

    retry: 'Phát đi lại',
    retrying: 'Đang phát đi.',

    truncated: (shown: number, total: number) =>
      `Chỉ thấy ${String(shown)} mục đầu trong ${String(total)} mục. Xử lý xong rồi mở lại thì phần còn lại sẽ hiện tiếp.`,

    loadError:
      'Chưa xác nhận được có lệnh nào chưa phát đi hay không. Hãy mở lại sau giây lát để xem.',

    released: (workOrderNo: string) => `Đã phát đi ${workOrderNo}.`,

    notSent: (workOrderNo: string) => `Chưa phát đi được ${workOrderNo}. Hãy thử lại.`,

    releaseUnknown: (workOrderNo: string) =>
      `Chưa xác nhận được ${workOrderNo} đã phát đi hay chưa. Thử lại cũng không bị phát đi hai lần.`,
  },

  itemPicker: {
    title: 'Chọn mặt hàng',
    label: 'Tìm mặt hàng',
    placeholder: 'Hãy chọn mặt hàng',
    clear: 'Xóa mặt hàng đã chọn',
    empty: 'Không tìm thấy mặt hàng nào. Chỉ hiển thị mặt hàng có thể sản xuất (có Routing).',
    confirm: 'Chọn',
  },

  outcome: {
    released: (workOrderNo: string) => `Đã phát hành và phát đi ${workOrderNo}.`,

    notSent: (workOrderNo: string) => `${workOrderNo} đã được tạo nhưng chưa được phát đi.`,
    releaseUnknown: (workOrderNo: string) =>
      `${workOrderNo} đã được tạo. Chưa xác nhận được đã phát đi hay chưa.`,
    retryRelease: 'Phát đi lại',
  },

  lock: {
    issuing: 'Đang gửi.',

    notSent: (workOrderNo: string) =>
      `${workOrderNo} đã được tạo nhưng chưa được phát đi. Hãy thử phát đi lại. Phát hành mới sẽ thành hai lệnh giống nhau.`,
    releaseUnknown: (workOrderNo: string) =>
      `${workOrderNo} đã được tạo. Chưa xác nhận được đã phát đi hay chưa. Thử lại cũng không bị phát đi hai lần.`,

    uncertain:
      'Đã gửi nhưng chưa xác nhận được đã xử lý hay chưa. Hãy kiểm tra kết quả rồi thử lại.',

    forbidden: 'Tài khoản này không có quyền phát hành khẩn. Hãy đề nghị người phụ trách quyền.',

    typeCodeUnknown:
      'Giá trị loại khẩn chưa được đặt trên màn hình nên không phát hành được. Gửi như vậy sẽ tạo ra lệnh sản xuất hàng loạt. Hãy báo cho người phụ trách.',

    notOpenYet:
      'Phát hành khẩn hiện chưa dùng được. Khi chuẩn bị xong sẽ có thông báo. Lệnh gấp xin tạo ở màn hình «Triển khai · lập W/O».',

    itemNotChosen: 'Hãy chọn mặt hàng trước.',
    expansionLoading: 'Đang nhận BOM · Routing.',
    expansionError: 'Chưa nhận được BOM · Routing. Hãy thử lại.',
    revisionNotChosen: 'Hãy chọn phát hành theo bản sửa đổi Routing nào.',
    inputIncomplete: 'Hãy điền mặt hàng · số lượng · lý do.',

    blocked: {
      bomMissing:
        'Mặt hàng này hiện không có BOM nào dùng được. Dù đã đăng ký nhưng nếu bị hủy hoặc chưa chốt thì cũng không dùng được — hãy xem ở dữ liệu gốc.',
      routingMissing:
        'Mặt hàng này hiện không có bản sửa đổi Routing nào dùng được. Dù đã đăng ký nhưng nếu bị hủy hoặc chưa chốt thì cũng không dùng được — hãy xem ở dữ liệu gốc.',
      bothMissing:
        'Mặt hàng này hiện không có cả BOM lẫn bản sửa đổi Routing nào dùng được. Dù đã đăng ký nhưng nếu bị hủy hoặc chưa chốt thì cũng không dùng được — hãy xem ở dữ liệu gốc.',
      operationsMissing:
        'Bản sửa đổi Routing đã chọn không có công đoạn nào. Hãy chọn bản sửa đổi có công đoạn hoặc đăng ký công đoạn ở dữ liệu gốc.',
    },
  },
};
