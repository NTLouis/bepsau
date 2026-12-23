// Các hằng số nghiệp vụ được mô tả trong docs/nghiep-vu.md
export const SLOTS = ['10:30', '11:00', '11:30', '12:00', '12:30', '13:00']; // Khung giờ giao 30 phút
export const SLOT_MINUTES = 30;
export const ORDER_LEAD_MINUTES = 45;     // phải đặt trước giờ bắt đầu khung ít nhất 45 phút
export const CONFIRM_LEAD_MINUTES = 30;   // Hạn xác nhận: 30 phút trước giờ bắt đầu khung
export const MIN_SUBTOTAL = 30000;        // đơn tối thiểu (xét trên Tạm tính)
export const FREE_SHIP_SUBTOTAL = 150000; // miễn Phí giao khi Tạm tính đạt mức này
export const REVIEW_DAYS = 3;             // hạn Đánh giá sau khi Đã giao
export const BLOCK_FAILS = 3;             // số lần Giao thất bại vì khách không nhận …
export const BLOCK_WINDOW_DAYS = 30;      // … trong 30 ngày thì Chặn đặt hàng

export const STATUS_LABEL = {
  pending: 'Chờ xác nhận',
  preparing: 'Đang chuẩn bị',
  ready: 'Chờ giao',
  delivering: 'Đang giao',
  delivered: 'Đã giao',
  cancelled: 'Đã hủy',
  failed: 'Giao thất bại',
};

export const FAIL_REASONS = {
  customer_refused: 'Khách không nghe máy / không nhận hàng',
  address_not_found: 'Không tìm thấy địa chỉ',
  road_incident: 'Sự cố trên đường giao',
  damaged: 'Món bị đổ vỡ khi giao',
};

export const ROLE_LABEL = {
  customer: 'Khách hàng',
  kitchen: 'Nhân viên bếp',
  shipper: 'Shipper',
  admin: 'Quản trị viên',
};

// Trạng thái "chưa kết thúc"
export const OPEN_STATUSES = ['pending', 'preparing', 'ready', 'delivering'];
// "Chưa rời bếp" – dùng cho Danh sách cần nấu
export const IN_KITCHEN_STATUSES = ['pending', 'preparing', 'ready'];
