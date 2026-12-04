import type { ko } from '../ko';
import type { Translated } from './translated';

/** P-06-04 Nhãn LOT đổi số lượng (omf-all-around#408). */
export const popAdjustedLotLabel: Translated<typeof ko.popAdjustedLotLabel> = {
  title: 'Nhãn đổi số lượng',

  warehouse: {
    label: 'Kho',
    missingTitle: 'POP này chưa được gán kho.',
    missingBody:
      'Khi gán kho cho POP này ở mục quản lý thiết bị trên web, các LOT đổi số lượng sẽ hiện ở đây.',
  },
  tabs: {
    label: 'Chế độ xem',
    pending: 'Chờ in',
    done: 'Đã in',
  },
  search: {
    label: 'Số LOT',
    filtered: (query: string) => `Kết quả tìm theo 「${query}」.`,
    clearFilter: 'Xóa hết',
    notFound: 'Đây không phải LOT đã đổi số lượng trong kho này.',
    lookupFailed: 'Không tìm thấy LOT. Hãy kiểm tra kết nối rồi quét lại.',
  },
  lotType: {
    MATERIAL: 'Vật tư',
    PRODUCTION: 'Sản xuất',
    WIP: 'Bán thành phẩm',
  },
  table: {
    label: 'LOT đổi số lượng',
    select: 'Chọn',
    lotType: 'Loại',
    itemCode: 'Mã mặt hàng',
    lotNo: 'Số LOT',
    qty: 'Số lượng trên nhãn',
    location: 'Vị trí',
    reason: 'Lý do điều chỉnh',
    adjustedAt: 'Thời điểm thay đổi',
    lastIssuedAt: 'Lần in gần nhất',
    fromCount: 'Kiểm kê',
    previous: (value: string) => `Nhãn cũ ${value}`,
    choose: (lotNo: string) => `Chọn ${lotNo}`,
  },
  preview: {
    title: 'Xem trước nhãn',
    awaiting: 'Chọn LOT để xem nhãn sẽ in.',
    note: 'Số LOT và QR giữ nguyên, chỉ số lượng đổi theo tồn kho hiện tại.',
    unavailable: 'Thiết bị này không vẽ được bản xem trước.',
  },
  empty: {
    pendingTitle: 'Không có LOT nào cần in lại.',
    pendingBody:
      'Khi số lượng trong kho này thay đổi do điều chỉnh hoặc kiểm kê, LOT sẽ hiện ở đây.',
    doneTitle: 'Không có LOT nào đã in lại.',
    doneBody: 'In nhãn ở mục Chờ in thì LOT sẽ hiện ở đây.',
    searchTitle: (tab: string) => `Không có LOT cần tìm trong 「${tab}」.`,
    searchNone: 'Hãy kiểm tra lại số.',
    loadFailedTitle: 'Không tải được danh sách LOT đổi số lượng.',
    loadFailedBody: 'Hãy kiểm tra kết nối rồi tải lại. Ở trạng thái này không thể in nhãn.',
    retry: 'Tải lại',
  },
  reasons: {
    label: 'Lý do in lại',
    title: 'Chọn lý do in lại',
    need: 'Hãy chọn lý do',
  },
  bar: {
    label: 'Thao tác',
    selectAll: (count: number) => `Chọn tất cả (${String(count)})`,
    clearSelection: 'Bỏ chọn',
    print: (count: number) => `In nhãn (${String(count)})`,
    printNone: 'In nhãn',
    reprint: 'In lại',
    running: (done: number, total: number) => `Đang in nhãn ${String(done)} / ${String(total)}`,
  },
  result: {
    printed: (count: number) => `Đã in ${String(count)} nhãn. Hãy gỡ nhãn cũ và dán nhãn mới.`,
    reprinted: 'Đã in lại nhãn. Hãy gỡ nhãn cũ và dán nhãn mới.',
    partial: (total: number, printed: number, failed: number) =>
      `Trong ${String(total)} tờ: in được ${String(printed)}, in lỗi ${String(failed)}. Hãy kiểm tra kết nối máy in và giấy. LOT in lỗi vẫn ở mục 「Chờ in」, hãy in lại.`,
    notSent: (count: number) => ` ${String(count)} tờ chưa gửi vẫn còn nguyên.`,
    noStock: (count: number) => ` ${String(count)} LOT hết tồn kho nên không in.`,
    changed: (lotNo: string, qty: string) => ` ${lotNo} đã đổi số lượng nên in theo ${qty}.`,
    issueFailed: (count: number, reason: string) =>
      ` Không in được ${String(count)} tờ${reason === '' ? '' : ` (${reason})`}.`,
  },
};
