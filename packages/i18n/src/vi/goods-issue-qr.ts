import type { ko } from '../ko';
import type { Translated } from './translated';

export const goodsIssueQr: Translated<typeof ko.goodsIssueQr> = {
  title: 'Nhãn xuất kho',

  kinds: {
    label: 'Loại nhãn',
    split: 'Nhãn gói nhỏ',
    bundle: 'Nhãn gộp',
  },
  bundle: {
    kind: 'Nhãn gộp',
    list: 'Nhãn gộp',
    unit: 'phiếu xuất',
    search: 'Số phiếu xuất, mã hàng hoặc số LOT',
    notFound: (code: string) => `Không có nhóm gộp nào ứng với ${code}. Hãy kiểm tra lại số.`,
    issue: (issueNo: string) => `Phiếu xuất ${issueNo}`,
    issuedAt: (time: string) => `Xuất ${time}`,
    destination: (place: string) => `Kho đến ${place}`,
    choose: (issueNo: string, itemCode: string, uomCode: string) =>
      `Chọn ${issueNo} ${itemCode} ${uomCode}`,
    lotCount: (count: number) => `${String(count)} LOT`,
    awaiting: 'Hãy chọn nhóm gộp cần phát hành nhãn.',
    awaitingReprint: 'Hãy chọn nhóm gộp cần in lại nhãn.',
    needFailed: (count: number) => `Hãy chọn lý do in lại cho ${String(count)} nhóm gộp in lỗi`,
    printed: (count: number) => `Đã phát hành ${String(count)} nhãn gộp. Hãy dán lên xe đẩy.`,
    attachTo: 'Xe cần dán',
    attachValue: (issueNo: string, destination: string) =>
      `Phiếu xuất ${issueNo}${destination === '' ? '' : `, kho đến ${destination}`}`,
    lots: 'LOT bên trong',
    unprintedEmpty: 'Không có nhóm gộp nào cần phát hành nhãn.',
    unprintedEmptyHint: 'Khi xuất kho gộp trên PDA, nhóm sẽ hiện ở đây.',
    printedEmpty: (period: string) => `Không có nhóm gộp nào đã in nhãn trong ${period}.`,
    searchTitle: (tab: string) => `Không có nhóm gộp cần tìm trong ${tab}.`,
    searchInPrinted: (issueNo: string) => `Nhóm gộp này đã in nhãn (${issueNo}).`,
    searchInUnprinted: (issueNo: string) => `Nhóm gộp này chưa in nhãn (${issueNo}).`,
    loadFailedTitle: 'Không tải được danh sách nhóm gộp.',
    helpTitle: 'Hướng dẫn nhãn gộp',
    helpIntro: 'Khi xuất gộp nhiều LOT trên một xe đẩy, mỗi mặt hàng được phát hành một nhãn.',
    helpItems: [
      'Dán lên xe đẩy đủ số nhãn theo số mặt hàng.',
      'Khi quét nhãn ở kho sản xuất, tất cả LOT của mặt hàng đó được xác nhận cùng lúc.',
    ],
  },

  cutOff: (count: number) =>
    `Có quá nhiều nhãn nên chỉ hiển thị ${count.toLocaleString('ko-KR')} nhãn gần nhất.`,
  tabs: {
    label: 'Chế độ xem',
    unprinted: 'Chờ phát hành',
    printed: 'Phát hành lại',
  },
  search: {
    label: 'Số LOT, số phiếu xuất hoặc mã hàng',
    filtered: (query: string) => `Kết quả tìm theo «${query}».`,
    clearFilter: 'Xem tất cả',
    notFound: (code: string) => `Không có gói nhỏ nào ứng với «${code}» — hãy kiểm tra lại số.`,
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
    title: 'Hướng dẫn nhãn gói nhỏ',
    intro:
      'Khi xuất kho tách vật tư, một LOT mới được tạo theo số lượng tách. Khi xuất kho toàn bộ thì dùng LOT hiện có.',
    items: [
      { term: 'In nhãn:', text: 'In nhãn và dán lên gói nhỏ.' },
      {
        term: 'Nhập kho:',
        text: 'Nhãn gói nhỏ dùng khi nhập kho sản xuất và khi đưa vật tư vào sản xuất.',
      },
      { term: 'Lưu ý:', text: 'Mã QR xuất kho cũ vẫn dùng được khi nhập kho sản xuất.' },
    ],
  },

  group: {
    unit: 'nhóm',
    parentLot: 'LOT gốc',
    issue: (issueNo: string, lineNo: string) => `Phiếu xuất ${issueNo} dòng ${lineNo}`,
    picking: (pickingNo: string, lineNo: string) => `Lệnh lấy hàng ${pickingNo} dòng ${lineNo}`,
    splitAt: (time: string) => `Tách ${time}`,
    productionLine: (lineCodes: string) => `Dòng sản xuất ${lineCodes}`,
    split: (order: number) => `Gói nhỏ ${String(order)}`,
    selectAll: (count: number) => `Chọn cả ${String(count)} nhãn`,
    toggleOf: (itemName: string, isOn: boolean, count: number) =>
      isOn ? `Bỏ chọn ${itemName}` : `Chọn cả ${String(count)} nhãn ${itemName}`,
  },
  table: {
    label: 'Nhãn gói nhỏ',
    choose: (lotNo: string) => `Chọn ${lotNo}`,
    kindSplit: 'Gói nhỏ',
    kindRemaining: 'Gốc còn lại',
    qtyChanged: 'Đã đổi số lượng',
  },
  status: {
    failed: (count: number) => `In lỗi lần ${String(count)}`,
    pending: (seq: number) => `In lần ${String(seq)} · chưa rõ kết quả`,
    printed: (seq: number) => `Đã in lần ${String(seq)}`,
  },
  empty: {
    unprintedTitle: 'Không có gói nhỏ nào cần phát hành nhãn.',
    unprintedBody: 'Khi xuất kho một phần, LOT sẽ hiện ở đây.',
    printedTitle: (period: string) => `Không có gói nhỏ nào đã in nhãn trong ${period}.`,
    printedBody: 'Hãy mở rộng khoảng ngày xuất kho.',
    searchTitle: (tab: string) => `Không có LOT cần tìm trong «${tab}».`,
    searchNone: 'Hãy kiểm tra lại số.',
    searchInPrinted: (lotNo: string) => `LOT này đã in nhãn (${lotNo}).`,
    searchInUnprinted: (lotNo: string) => `LOT này chưa in nhãn (${lotNo}).`,
    showInPrinted: 'Xem ở «Phát hành lại»',
    showInUnprinted: 'Xem ở «Chờ phát hành»',
    loadFailedTitle: 'Không tải được danh sách nhãn gói nhỏ.',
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
    awaiting: 'Hãy chọn LOT cần phát hành nhãn.',
    awaitingReprint: 'Hãy chọn LOT cần in lại nhãn.',
    picked: (itemName: string, others: number, count: number) =>
      `${itemName}${others === 0 ? '' : ` và ${String(others)} mặt hàng khác`}: đã chọn ${String(count)} nhãn`,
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
    kind: 'Nhãn gói nhỏ',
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
    workOrders: 'Lệnh sản xuất',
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
  pc: {
    kindOf: (name: string, count: number | null): string =>
      count === null ? name : `${name} ${count.toLocaleString('ko-KR')}`,
    state: 'Trạng thái',
    states: { UNPRINTED: 'Chưa in', PRINTED: 'Đã in' },
    picked: (count: number): string => `Đã chọn ${count.toLocaleString('ko-KR')} tờ`,
    pickAll: 'Chọn tất cả',
    sort: (column: string): string => `Đổi thứ tự ${column}`,
    issueNo: 'Số xuất kho',
    line: 'Chuyền',
    destination: 'Kho đến',
    destinationLocation: 'Vị trí đến',
    remaining: 'Còn lại',
    lotNo: 'Số LOT',
    qty: 'Số lượng',
    splitAt: 'Tách lúc',
    issuedAt: 'Xuất lúc',
    lastIssuedAt: 'In gần nhất',
    output: 'In nhãn',
    unprinted: 'Chưa in',
    failed: 'Lỗi',
    printedTimes: (count: number): string => `${count.toLocaleString('ko-KR')} lần`,
    preview: 'Xem trước nhãn',
    previewEmpty: 'Chọn nhãn trong danh sách để xem trước.',
    item: 'Vật tư',
    parentLot: 'LOT cũ',
    location: 'Vị trí',
    workOrder: 'Lệnh SX',
    searchNone: 'Không có kết quả.',
    elsewhere: (state: string): string => `Có trong danh sách ${state}.`,
    showIn: (state: string): string => `Xem danh sách ${state}`,
    partial: (total: number, printed: number, failed: number): string =>
      `Trong ${String(total)} tờ đã in ${String(printed)} tờ, lỗi ${String(failed)} tờ. Hãy kiểm tra kết nối máy in và giấy, rồi in lại trong danh sách Chưa in.`,
  },
};
