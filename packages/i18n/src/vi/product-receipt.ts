import type { ko } from '../ko';
import type { Translated } from './translated';

/** M-04-04 제품 입고·적치. 입고와 적치가 갈려 되돌아올 수 있어 둘을 나눠 말한다. */
export const productReceipt: Translated<typeof ko.productReceipt> = {
  title: 'Nhập kho và cất hàng thành phẩm',
  record: {
    received: 'Nhập kho thành phẩm',
    putaway: 'Cất hàng thành phẩm',
  },
  warehouse: {
    legend: 'Chọn kho thành phẩm',
    loading: 'Đang tìm kho',
    loadFailed: 'Không tải được kho. Hãy kiểm tra kết nối.',
    pick: 'Kho nhập vào',
    pickPlaceholder: 'Hãy chọn kho',
    hint: 'Đây là kho hàng sẽ vào.',
  },
  unit: {
    legend: 'Quét nhãn LOT',
    scanLabel: 'Quét nhãn LOT sản xuất',
    scanPlaceholder: 'Hãy quét mã QR của nhãn LOT sản xuất',
    manualLabel: 'Nhập tay LOT',
    manualSubmit: 'Đưa LOT vào',
    loading: 'Đang tìm LOT',
    lotLoadFailed: 'Không tải được LOT. Hãy kiểm tra kết nối.',
    notFound: (no: string) => `Không tìm thấy LOT ${no}`,
    lotRefused: {
      semiFinished: (_lotNo: string) => 'LOT bán thành phẩm không thể nhập kho thành phẩm',
      notProduct: (lotNo: string) => `${lotNo} không phải LOT thành phẩm`,
      voided: (lotNo: string) => `${lotNo} là LOT đã hủy số`,
      noGood: (lotNo: string) => `${lotNo} chưa có sản lượng đạt`,
      stocked: (lotNo: string) => `${lotNo} là LOT đã nhập kho`,
    },
    semiFinishedHint: (lotNo: string, operationSeq: number | null) =>
      `${lotNo}${operationSeq === null ? '' : ` · CĐ ${String(operationSeq)}`} bán thành phẩm — hãy đưa vào ở công đoạn sau bằng màn hình đưa vật tư vào trên POP.`, // ui-check-ignore: C-13 승인 시안 2판 표기(016 screens/M-04-04)
  },
  contents: {
    legend: 'Hàng cần tiếp nhận',
    name: (item: string, lotNo: string) => (item === '' ? lotNo : `${item} · ${lotNo}`),
    qtyLabel: (name: string) => `Số lượng thực tế của ${name}`,
    previousLine: 'Dòng trước',
    nextLine: 'Dòng sau',
    expectedGood: (qty: string) => `Sản lượng đạt ${qty}`,
    manufactured: (at: string) => `Ngày sản xuất ${at}`,
    expiry: (date: string) => `Hạn dùng ${date}`,
    differsGood: 'Khác với sản lượng đạt. Nhận theo thực tế.',
    problem: {
      notNumber: 'Hãy ghi số lượng bằng chữ số',
      negative: 'Số lượng không được nhỏ hơn 0',
      zero: 'Số lượng nhập kho phải lớn hơn 0',
    },
  },
  notReleased: 'LOT này còn chờ kiểm tra. Nhập kho được nhưng lấy hàng và xuất hàng sẽ bị chặn.',
  releaseUnknown: 'Đang ngoại tuyến. Không xác nhận được trạng thái kiểm tra.',
  location: {
    legend: 'Vị trí cất hàng',
    scanLabel: 'Quét vị trí',
    scanPlaceholder: 'Hãy quét mã QR của vị trí',
    manualLabel: 'Nhập tay vị trí',
    manualSubmit: 'Đưa vị trí vào',
    loading: 'Đang tìm vị trí',
    notFound: (code: string) => `Không tìm thấy vị trí ${code}`,
    picked: (code: string) => `Vị trí ${code}`,
    unmanaged: 'Kho này chưa chia vị trí. Hàng sẽ vào toàn bộ kho.',
    noDefault: 'Kho này không có vị trí toàn bộ kho. Hãy hỏi quản trị viên.',
    matched: 'Đây là vị trí bảo quản của mặt hàng này',
    notAllowed: 'Vị trí này chỉ nhận mặt hàng chỉ định',
    undesignated: 'Đây không phải vị trí chỉ định. Có chắc muốn cất?',
    confirmUndesignated: 'Cất vào vị trí không chỉ định',
    rescan: 'Quét lại',
    undesignatedConfirmed: 'Nhập kho vào vị trí không chỉ định',
    anywhere: 'Vị trí này nhận mọi mặt hàng',
    itemsLoadFailed: 'Không xác nhận được mặt hàng bảo quản của vị trí này',
  },
  stocked: {
    title: 'LOT thành phẩm này đã được nhập kho',
    description: 'Máy khác đã nhập kho trước. Hãy kiểm tra tồn kho.',
  },
  unverified: {
    title: 'Không xác nhận được đã nhập kho hay chưa',
    description: 'Không có kết nối nên không hỏi được. Hãy kiểm tra tồn kho rồi mới làm tiếp.',
    caution: 'Hãy kiểm tra tồn kho rồi mới làm tiếp.',
  },
  submit: 'Xong nhập kho và cất hàng',
  noWorker: 'Hãy xác nhận mã nhân viên trước',
  noPlant: 'Không đọc được nhà máy của máy này. Hãy đăng ký lại máy.',
  saveFailed: {
    title: 'Không lưu được việc nhập kho',
    description: 'Chưa được ghi nhận. Hãy thử lại.',
  },
  sent: {
    title: 'Đã nhập kho và cất hàng',
  },
  receivedOnly: {
    title: 'Đã nhập kho. Còn lại việc cất hàng',
    description: 'Hoàn tất cất hàng ở màn hình cất hàng và hoàn tất nhập kho.',
    action: 'Đến màn hình cất hàng',
  },
  putawayRejected: {
    title: 'Đã nhập kho. Không gửi được việc cất hàng',
    description: 'Hãy xem lý do trong bản ghi gửi thất bại rồi làm lại ở màn hình cất hàng. ',
    action: 'Xem bản ghi gửi thất bại',
  },
  held: {
    title: 'Đã đưa việc nhập kho vào hàng chờ gửi',
    description: 'Sẽ gửi khi có kết nối. Cất hàng làm tiếp ở màn hình cất hàng sau đó.',
  },
  rejected: {
    title: 'Không gửi được việc nhập kho',
    description: 'Hãy xem lý do trong bản ghi gửi thất bại. ',
    action: 'Xem bản ghi gửi thất bại',
  },
  another: 'Nhập kho tiếp',
  result: {
    added: 'Đã thêm',
    duplicate: 'LOT này đã được thêm',
    duplicateRow: (no: number) => `Đã có ở dòng nhận No ${String(no)}`,
    rejected: 'Không thêm',
  },
  tally: {
    total: (count: number) => `${String(count)} dòng`,
    open: (itemCode: string, lotNo: string) => `Mở ${itemCode} ${lotNo}`,
  },
  sheet: {
    title: 'Hàng nhận',
    fields: {
      itemCode: 'Mã hàng',
      itemName: 'Tên hàng',
      lot: 'LOT',
      expectedGood: 'SL đạt',
      manufactured: 'Ngày SX',
      expiry: 'Hạn dùng',
    },
  },
  warehouseChange: 'Đổi',
  summary: {
    count: (count: number) => `${String(count)} dòng`,
  },
};
