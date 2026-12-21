import type { ko } from '../ko';
import type { Translated } from './translated';

export const goodsIssueQr: Translated<typeof ko.goodsIssueQr> = {
  title: 'Nhãn LOT tách',

  tabs: {
    label: 'Chế độ xem',
    unprinted: 'Chờ phát hành',
    printed: 'Phát hành lại',
  },
  search: {
    label: 'Số LOT, số phiếu xuất hoặc mã hàng',
    filtered: (query: string) => `Kết quả tìm theo «${query}».`,
    clearFilter: 'Xem tất cả',
    notFound: (code: string) => `Không có LOT tách nào ứng với «${code}» — hãy kiểm tra lại số.`,
  },
  periods: {
    label: 'Ngày xuất kho',
    today: 'Hôm nay',
    week: '7 ngày gần đây',
    month: '30 ngày gần đây',
  },
  order: {
    label: 'Sắp xếp',
    newest: 'Mới nhất',
    oldest: 'Cũ nhất',
  },
  help: {
    title: 'Hướng dẫn nhãn LOT tách',
    intro:
      'Khi xuất kho tách vật tư, một LOT mới được tạo theo số lượng tách. Khi xuất kho toàn bộ thì dùng LOT hiện có.',
    items: [
      { term: 'In nhãn:', text: 'In nhãn LOT tách và dán lên vật tư.' },
      {
        term: 'Nhập kho:',
        text: 'Nhãn LOT tách dùng khi nhập kho sản xuất và khi đưa vật tư vào sản xuất.',
      },
      { term: 'Lưu ý:', text: 'Mã QR xuất kho cũ vẫn dùng được khi nhập kho sản xuất.' },
    ],
  },

  table: {
    label: 'LOT tách',
    select: 'Chọn',
    lotNo: 'Số LOT',
    parentLot: 'Số LOT gốc',
    item: 'Mặt hàng',
    qty: 'SL trên nhãn',
    issue: 'Số phiếu xuất/lấy hàng',
    destination: 'Kho đến',
    splitAt: 'Thời điểm tách',
    labelColumn: 'Trạng thái in',
    issueLine: (issueNo: string, lineNo: number) => `${issueNo} · dòng ${String(lineNo)}`,
    pickingLine: (pickingNo: string, lineNo: number) =>
      `lấy hàng ${pickingNo} dòng ${String(lineNo)}`,
    choose: (lotNo: string) => `Chọn ${lotNo}`,
    kindSplit: 'Tách',
    kindRemaining: 'Gốc còn lại',
    qtyChanged: 'Đã đổi số lượng',
  },
  status: {
    unissued: 'Chờ in',
    failed: (count: number) => `In lỗi lần ${String(count)}`,
    pending: (seq: number) => `In lần ${String(seq)} · chưa rõ kết quả`,
    printed: (seq: number) => `Đã in lần ${String(seq)}`,
  },
  empty: {
    unprintedTitle: 'Không có LOT tách nào cần phát hành nhãn.',
    unprintedBody: 'Khi xuất kho một phần, LOT sẽ hiện ở đây.',
    printedTitle: (period: string) => `Không có LOT tách nào đã in nhãn trong ${period}.`,
    printedBody: 'Hãy mở rộng khoảng ngày xuất kho.',
    searchTitle: (tab: string) => `Không có LOT cần tìm trong «${tab}».`,
    searchNone: 'Hãy kiểm tra lại số.',
    searchInPrinted: (lotNo: string) => `LOT này đã in nhãn (${lotNo}).`,
    searchInUnprinted: (lotNo: string) => `LOT này chưa in nhãn (${lotNo}).`,
    showInPrinted: 'Xem ở «Phát hành lại»',
    showInUnprinted: 'Xem ở «Chờ phát hành»',
    loadFailedTitle: 'Không tải được danh sách LOT tách.',
    loadFailedBody: 'Hãy kiểm tra kết nối rồi tải lại. Ở trạng thái này không phát hành nhãn được.',
    retry: 'Tải lại',
  },
  reasons: {
    label: 'Lý do in lại',
    needFailed: (count: number) => `Hãy chọn lý do in lại cho ${String(count)} LOT in lỗi`,
    need: 'Hãy chọn lý do',
    title: 'Chọn lý do in lại',
    confirm: (count: number) => `Phát hành ${String(count)} nhãn`,
  },
  bar: {
    label: 'Thao tác',
    selectAll: (count: number) => `Chọn tất cả (${String(count)})`,
    clearSelection: 'Bỏ chọn',
    print: (count: number) => `Phát hành ${String(count)} nhãn`,
    printNone: 'Phát hành nhãn',
    reprint: (count: number) => `In lại ${String(count)} nhãn`,
    reprintNone: 'In lại',
    running: (done: number, total: number) => `Đang in nhãn ${String(done)} / ${String(total)}`,
  },
  preview: {
    title: 'Xem trước nhãn',
    reprintTitle: 'Xem trước in lại',
    kind: 'LOT tách',
    kindRemaining: 'LOT gốc còn lại',
    reissue: (seq: number) => `In lại lượt ${String(seq)}`,
    close: 'Đóng',
    bag: 'Gói nhỏ cần dán',
    source: {
      issue: (issueNo: string, lineNo: number) => `phiếu xuất ${issueNo} dòng ${String(lineNo)}`,
      picking: (pickingNo: string, lineNo: number) =>
        `phiếu lấy hàng ${pickingNo} dòng ${String(lineNo)}`,
    },
    bagValue: (qty: string, source: string, destination: string) =>
      `${qty}${source === '' ? '' : ` · ${source}`}${destination === '' ? '' : ` · nơi đến ${destination}`}`,
    parent: 'LOT gốc',
    remainBag: 'Nơi dán',
    remainValue: (qty: string, source: string, location: string) =>
      `LOT gốc còn lại ${location === '' ? 'trong kho' : `tại vị trí ${location}`} ${qty}${source === '' ? '' : ` (đã tách một phần theo ${source})`}`,
    lotSplitReason: 'Lý do: tách LOT',
    prev: '◀ Trước',
    next: 'Sau ▶',
    page: (index: number, total: number) => `${String(index)} / ${String(total)} nhãn`,
    print: (count: number) => `In ${String(count)} nhãn`,
    reprint: (count: number) => `In lại ${String(count)} nhãn`,
  },
  result: {
    printed: (count: number) => `Đã phát hành ${String(count)} nhãn. Hãy dán lên gói nhỏ.`,
    reprinted: (count: number) =>
      `Đã in lại ${String(count)} nhãn. Hãy bóc nhãn cũ và dán nhãn mới.`,
    partial: (total: number, printed: number, failed: number) =>
      `Đã in ${String(printed)}/${String(total)} nhãn · ${String(failed)} nhãn in lỗi — hãy kiểm tra kết nối máy in và giấy. LOT in lỗi vẫn ở «Chờ phát hành», hãy chọn lý do rồi in lại.`,
    notSent: (count: number) => ` ${String(count)} nhãn chưa gửi vẫn còn nguyên.`,
    forbidden: 'Máy trạm này không có quyền phát hành nhãn. Hãy báo cho quản trị viên.',
    issueFailed: (count: number, reason: string) =>
      `Không phát hành được ${String(count)} nhãn${reason === '' ? '' : ` — ${reason}`}.`,
    showPrinted: 'Xem phát hành lại',
    remainingHint: (count: number) =>
      ` ${String(count)} nhãn LOT gốc còn lại: hãy bóc nhãn cũ và dán nhãn mới.`,
    remainingBesideHint: (count: number) =>
      ` ${String(count)} nhãn LOT gốc còn lại: hãy dán bên cạnh nhãn LOT. Nếu đã có nhãn số lượng còn lại cũ thì dán đè lên.`,
  },
};
