export const popIssueRequests = {
  title: 'Yêu cầu xuất kho',
  state: 'Trạng thái',
  states: {
    ALL: 'Tất cả',
    OPEN: 'Chưa xuất',
    NO_STOCK: 'Hết tồn',
    WAITING: 'Chờ lấy',
    PICKING: 'Đang lấy',
    DONE: 'Đã xuất',
  },
  line: 'Chuyền',
  item: 'Mặt hàng',
  itemSearch: 'Mã, tên hàng',
  search: 'Số W/O, số yêu cầu',
  list: 'Danh sách yêu cầu xuất kho',
  empty: 'Không có yêu cầu phù hợp.',
  requestNo: 'Số yêu cầu',
  counts: (requests: string, items: number) =>
    `${requests}, ${items.toLocaleString('ko-KR')} mặt hàng`,
  items: {
    requested: 'Yêu cầu',
    picked: 'Đã lấy',
    remaining: 'Còn lại',
    states: { DONE: 'Xong', NO_STOCK: 'Hết tồn', PICKING: 'Đang lấy', WAITING: 'Chờ' },
    places: 'Vị trí cần lấy',
    place: (name: string, qty: string) => `${name} (${qty})`,
  },
};
