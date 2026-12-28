import type { ko } from '../ko';
import type { Translated } from './translated';

export const popDirectLotLabel: Translated<typeof ko.popDirectLotLabel> = {
  title: 'Nhãn LOT đăng ký trực tiếp',
  qtyChanged: 'Đã đổi số lượng',

  tabs: {
    label: 'Chế độ xem',
    unprinted: 'Chờ phát hành',
    printed: 'Phát hành lại',
  },
  search: {
    label: 'Quét số LOT, vị trí, số đăng ký',
    filtered: (query: string) => `Kết quả tìm theo «${query}».`,
    clearFilter: 'Xem tất cả',
    notDirect:
      'Không tìm thấy LOT đăng ký trực tiếp, vị trí hoặc số đăng ký. LOT tạo từ nhập hàng hoặc sản xuất hãy in ở màn hình gốc.',
    locationFiltered: (label: string) => `Chỉ hiện LOT ở vị trí «${label}» và các vị trí bên dưới.`,
    batchFiltered: (batchNo: string) => `Chỉ hiện LOT của số đăng ký «${batchNo}».`,
    lookupFailed: 'Không tìm được LOT. Hãy kiểm tra kết nối rồi quét lại.',
    recentOnly: (count: number) =>
      `Chỉ hiển thị ${String(count)} LOT in gần nhất. LOT cũ hơn, hãy quét nhãn.`,
    cutOff: (count: number) =>
      `Có quá nhiều LOT nên chỉ hiển thị ${count.toLocaleString('ko-KR')} LOT.`,
  },
  warehouse: {
    label: 'Kho',
    all: 'Tất cả kho',
  },
  order: {
    location: 'Theo vị trí',
  },
  lotType: {
    MATERIAL: 'Vật tư',
    PRODUCTION: 'Sản xuất',
    WIP: 'Bán thành phẩm',
  },
  table: {
    label: 'LOT đăng ký trực tiếp',
    select: 'Chọn',
    lotNo: 'Số LOT',
    item: 'Mặt hàng',
    lotType: 'Loại',
    qty: 'Số lượng',
    place: 'Vị trí',
    postedAt: 'Thời điểm phản ánh',
    lastIssuedAt: 'Lần phát hành gần nhất',
    issueCountValue: (count: number) => `${String(count)} lần`,
    choose: (lotNo: string) => `Chọn ${lotNo}`,
  },
  empty: {
    unprintedTitle: 'Không có LOT đăng ký trực tiếp nào cần in nhãn.',
    unprintedBody: 'Khi đăng ký tồn kho trực tiếp được phản ánh, LOT sẽ hiện ở đây.',
    printedTitle: 'Không có LOT đăng ký trực tiếp nào đã in nhãn.',
    printedBody: 'Phát hành nhãn ở mục Chờ phát hành thì LOT sẽ hiện ở đây.',
    searchTitle: (tab: string) => `Không có LOT cần tìm trong «${tab}».`,
    searchNone: 'Hãy kiểm tra lại số.',
    loadFailedTitle: 'Không tải được danh sách LOT đăng ký trực tiếp.',
    loadFailedBody: 'Hãy kiểm tra kết nối rồi tải lại. Ở trạng thái này không thể phát hành nhãn.',
    retry: 'Tải lại',
  },
  reasons: {
    label: 'Lý do in lại',
    title: 'Chọn lý do in lại',
    need: 'Hãy chọn lý do',
    needFailed: (count: number) => `Hãy chọn lý do in lại cho ${String(count)} LOT in lỗi`,
    confirm: (count: number) => `Phát hành ${String(count)} tờ`,
  },
  pc: {
    state: 'Trạng thái',
    unprinted: 'Chưa in',
    printed: 'Đã in',
    search: 'Số LOT, mã mặt hàng, vị trí, số đăng ký',
    selectAll: 'Chọn tất cả',
    sort: (column: string): string => `Sắp xếp theo ${column}`,
    batch: (batchNo: string): string => `Số đăng ký ${batchNo}`,
    placeName: 'Tên vị trí',
    labelQty: 'SL trên nhãn',
    registrationNo: 'Số đăng ký',
    postedAt: 'Đăng ký lúc',
    output: 'In',
    failed: 'Lỗi',
    lastIssuedAt: 'In gần nhất',
    issueCount: 'Số lần in',
    rows: (count: number): string => `${count.toLocaleString('ko-KR')} LOT`,
    picked: (count: number): string => `Đã chọn ${count.toLocaleString('ko-KR')} nhãn`,
  },

  bar: {
    awaiting: 'Hãy chọn LOT cần phát hành nhãn.',
    awaitingReprint: 'Hãy chọn LOT cần in lại nhãn.',
    picked: (itemName: string, others: number, count: number) =>
      `${itemName}${others === 0 ? '' : ` và ${String(others)} mặt hàng khác`}: đã chọn ${String(count)} nhãn`,
    label: 'Thao tác',
    selectAll: (count: number) => `Chọn tất cả (${String(count)})`,
    clearSelection: 'Bỏ chọn',
    print: (count: number) => `Phát hành ${String(count)} nhãn`,
    printNone: 'Phát hành nhãn',
    reprint: 'In lại',
    running: (done: number, total: number) => `Đang in nhãn ${String(done)} / ${String(total)}`,
  },
  result: {
    printed: (count: number) => `Đã phát hành ${String(count)} nhãn. Hãy dán lên hàng.`,
    reprinted: 'Đã in lại nhãn. Hãy gỡ nhãn cũ và dán nhãn mới.',
    partial: (total: number, printed: number, failed: number) =>
      `Trong ${String(total)} tờ: in được ${String(printed)}, in lỗi ${String(failed)}. Hãy kiểm tra kết nối máy in và giấy. LOT in lỗi vẫn ở mục «Chờ phát hành», hãy chọn lý do rồi phát hành lại.`,
    notSent: (count: number) => ` ${String(count)} tờ chưa gửi vẫn còn nguyên.`,
    forbidden: 'Thiết bị này không có quyền phát hành nhãn. Hãy báo quản trị viên.',
    issueFailed: (count: number, reason: string) =>
      `Không phát hành được ${String(count)} tờ${reason === '' ? '' : ` (${reason})`}.`,
  },
};
