// Dùng chung cho đối soát của Shipper và thống kê của Quản trị viên, với bảng orders có bí danh o.
// Chỉ Đã giao mới có delivered_at. Giao thất bại dùng thời điểm thực tế trong Lịch sử đơn.
export const orderReportDateSql = `CASE o.status
  WHEN 'delivered' THEN DATE(o.delivered_at)
  WHEN 'failed' THEN (SELECT DATE(MAX(e.created_at)) FROM order_events e WHERE e.order_id=o.id AND e.to_status='failed')
  ELSE o.delivery_date END`;
