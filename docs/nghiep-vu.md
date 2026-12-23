# Quy tắc đặt và giao cơm

## Đặt món

Mỗi đơn thuộc một bếp và một địa chỉ trong khu vực bếp phục vụ. Khách có thể đặt cho hôm nay hoặc ngày mai. Sáu khung giờ giao kéo dài 30 phút mỗi khung, từ 10h30 đến 13h30. Bếp áp dụng sức chứa riêng cho từng khung.

Khách đặt trước giờ bắt đầu khung ít nhất 45 phút. Bếp phải xác nhận trước mốc 30 phút. Ví dụ, với khung 12h00–12h30, khách có thể đặt đến 11h15. Đến 11h30, hệ thống tự hủy đơn còn chờ xác nhận.

Khi bật **Giờ demo**, các vai trò dùng chung đồng hồ của máy chủ. Quản trị viên có thể chỉnh giờ để trình diễn quy trình giao hàng ngoài giờ trưa.

## Đơn nhóm

Trưởng nhóm chọn bếp, địa chỉ và giờ giao rồi chia sẻ liên kết. Mỗi thành viên chỉnh phần ăn của mình khi nhóm đang mở. Trưởng nhóm chỉ khóa được giỏ đã có món. Muốn bỏ phần ăn cuối cùng hoặc để thành viên chọn lại, trưởng nhóm phải mở lại nhóm. Chỉ trưởng nhóm có thể đặt đơn sau khi khóa.

## Thanh toán

Tạm tính là tổng tiền món trước giảm giá và phí giao. Mức tối thiểu là 30.000đ. Từ 150.000đ, bếp miễn phí giao. Số tiền khách trả bằng tạm tính trừ tiền giảm giá cộng phí giao. Shipper thu tiền mặt khi giao thành công.

## Xử lý đơn

| Trạng thái hiện tại | Thao tác | Kết quả |
|---|---|---|
| Chờ xác nhận | Bếp nhận đơn | Đang chuẩn bị |
| Đang chuẩn bị | Bếp đóng gói xong | Chờ giao |
| Chờ giao | Shipper nhận đơn từ ngày hẹn | Đang giao |
| Đang giao | Shipper giao và thu tiền | Đã giao |
| Đang giao | Shipper ghi lý do giao thất bại | Giao thất bại |

Khách có thể hủy khi đơn đang chờ xác nhận. Bếp có thể hủy đến bước chuẩn bị. Quản trị viên có thể hủy đến bước chờ giao. Đơn đã hủy trả lại chỗ cho khung giờ tương ứng.

Khách có thể đánh giá trong ba ngày sau khi nhận hàng. Nếu có ba lần khách không nghe máy hoặc không nhận hàng trong 30 ngày, hệ thống chặn đặt hàng. Mốc tính là lúc shipper báo giao thất bại. Các sự cố đường đi, sai địa chỉ hoặc hỏng món được ghi nhận riêng.

Các quy tắc tương ứng nằm trong [cấu hình nghiệp vụ](../server/src/lib/rules.js), [xử lý đơn](../server/src/lib/orders.js) và [xử lý đơn nhóm](../server/src/routes/groups.js).
