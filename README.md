# Bếp Sáu · Đặt cơm trưa văn phòng

**Nhóm 06 · SKD1102 · Kỹ năng làm việc nhóm**

Khách chọn bếp và giờ giao, đặt cơm riêng hoặc rủ đồng nghiệp đặt chung. Nhân viên bếp nhận đơn, Shipper thu tiền mặt khi giao (COD), Quản trị viên đối soát doanh thu và số suất ăn. Bốn vai trò dùng chung dữ liệu và nhận cập nhật trực tiếp.

## Mở ứng dụng trên Windows

1. Cài Node.js 22 hoặc 24 và MySQL 8 hoặc MariaDB 10.4 trở lên. Có thể dùng MySQL đi kèm XAMPP.
2. Tải dự án từ GitHub và giải nén hoặc chạy `git clone https://github.com/NTLouis/bepsau.git`. Mở thư mục chứa `package.json` ở gốc dự án, nhấp đúp **`start.bat`**. Lần đầu cần Internet để tải thư viện.
3. Vào [Bếp Sáu](http://localhost:5173). Giữ cửa sổ lệnh mở khi dùng. Nhấn Ctrl+C để dừng ứng dụng.

Tệp khởi động kiểm tra MySQL trên cổng 3306, tìm XAMPP ở ổ C, D, E hoặc F và tự tạo `server/.env` nếu thiếu. Cấu hình mặc định dùng máy cục bộ, tài khoản MySQL `root`, mật khẩu trống và cơ sở dữ liệu `bepsau`. Nếu máy khác cấu hình này, sao chép `server/.env.example` thành `server/.env` và sửa thông tin kết nối trước khi mở. Với MySQL ở cổng khác, dùng cách chạy thủ công bên dưới.

Khi cơ sở dữ liệu còn trống, ứng dụng nạp 3 bếp, 19 món, các tài khoản mẫu và lịch sử 30 ngày. Lần mở sau giữ dữ liệu cũ. Ảnh, biểu tượng và phông chữ nằm trong dự án.

## Chạy trên Railway Free

Một dịch vụ web phục vụ giao diện, API và Socket.IO trên cùng tên miền. Dịch vụ MySQL lưu dữ liệu riêng cho bản minh họa. Các tài khoản dùng thử bên dưới có cả quyền quản trị. Chỉ nhập dữ liệu giả định.

1. Kiểm tra [gói Free của Railway](https://docs.railway.com/pricing/free-plan) và hạn mức còn lại. Tạo một dự án trống trong workspace miễn phí rồi thêm dịch vụ **MySQL**. Giữ tên mặc định để ứng dụng kết nối qua địa chỉ riêng `mysql.railway.internal`.
2. Thêm dịch vụ web từ kho `NTLouis/bepsau`, nhánh `main`, dùng thư mục gốc. Railway dùng [Dockerfile](Dockerfile) để build và [railway.json](railway.json) để kiểm tra `/health`.
3. Trong **Variables** của web, đặt `MYSQL_URL` thành `${{MySQL.MYSQL_URL}}` bằng tùy chọn tham chiếu đến dịch vụ MySQL nội bộ. Đặt `JWT_SECRET` bằng một chuỗi ngẫu nhiên riêng để giữ phiên đăng nhập qua các lần khởi động. Nếu thiếu, máy chủ sinh khóa tạm mỗi lần chạy.
4. Triển khai rồi chọn **Settings → Networking → Generate Domain** trên dịch vụ web. Chỉ chia sẻ địa chỉ HTTPS của web. Giữ kết nối MySQL trong mạng riêng.

Khi MySQL còn trống, ứng dụng tự tạo bảng và nạp dữ liệu mẫu một lần. Các lần triển khai sau giữ lại dữ liệu. Nếu cơ sở dữ liệu có bảng lạ hoặc thiếu bảng, ứng dụng sẽ dừng để tránh ghi nhầm. Không chạy `db:reset` trên Railway.

Đóng các tab sau buổi demo để ngắt kết nối trực tiếp. Khi không có người truy cập, ứng dụng ngừng truy vấn định kỳ. Khi có người quay lại, ứng dụng xử lý đơn quá hạn trước khi trả dữ liệu. Lần truy cập đầu sau khi ngủ có thể mất vài giây.

## Dùng thử

Ở [trang đăng nhập](http://localhost:5173/dang-nhap), mở **Tài khoản dùng thử** và chọn một vai trò để điền sẵn. Mở từng tab mới từ thanh địa chỉ để dùng nhiều vai trò trên một trình duyệt. Mỗi tab giữ phiên đăng nhập riêng. Giỏ hàng của khách đã đăng nhập được lưu theo tài khoản trên máy.

| Vai trò | Tài khoản mẫu | Mật khẩu mẫu |
|---|---|---|
| Khách hàng có hai địa chỉ | `0912345678` | `123456` |
| Khách hàng thứ hai | `0987654321` | `123456` |
| Khách đã hai lần không nhận hàng | `0977000111` | `123456` |
| Nhân viên bếp Cầu Giấy | `bep.caugiay@bepsau.vn` | `123456` |
| Shipper Cầu Giấy | `ship.caugiay@bepsau.vn` | `123456` |
| Quản trị viên | `admin@bepsau.vn` | `admin123` |

Để thử hai bếp khác, thay `caugiay` trong email nhân viên bằng `dongda` hoặc `hadong`. Các tài khoản này dùng cho bài tập trên máy cục bộ.

- **Đặt cá nhân** · Chọn phường, bếp, món, địa chỉ và khung giờ còn chỗ. Nhấn **Áp dụng** để dùng mã hoặc **Bỏ mã** để hủy. Xác nhận số tiền trên nút đặt.
- **Đặt chung** · Chọn **Mở đơn nhóm**, tạo liên kết và mở ở tab mới. Người được mời nhập tên rồi chọn món. Trưởng nhóm khóa nhóm, kiểm tra số tiền và đặt một đơn chung.
- **Xử lý đơn** · Nhân viên đúng bếp xác nhận và đóng hộp. Đến ngày hẹn, Shipper nhận đơn, giao và thu tiền. Khách có thể đánh giá món đã giao trong ba ngày.
- **Giờ demo** · Dữ liệu mẫu khởi đầu lúc 10 giờ 15. Vào **Quản trị → Giờ demo** để điều chỉnh hoặc trở lại giờ thật. Đồng hồ chạy liên tục, áp dụng cho mọi tab và ảnh hưởng đến việc tự hủy đơn quá hạn.
- **Thống kê** · Doanh thu và COD ghi theo ngày thu tiền. Điểm hòa vốn dùng số suất món chính. Khi nâng cấp dữ liệu cũ, ứng dụng suy ra món chính từ ba nhóm gốc có mã 1–3 gồm Cơm trưa, Bún – Phở – Mì và Healthy & Salad. Kiểm tra ô **Món chính** ở **Quản trị → Thực đơn** nếu nhóm đã tùy biến danh mục. Đơn mới lưu phân loại tại thời điểm đặt.

## Phân công theo 8 vai trò R&D

| Vai trò | Phần việc | Điểm phối hợp và nghiệm thu |
|---|---|---|
| Product Owner · Điều phối sản phẩm | Chọn phạm vi, sắp thứ tự ưu tiên, theo dõi tiến độ | Cùng BA và QA xác nhận một đơn đi trọn từ chọn món đến đối soát |
| Business Analyst · Phân tích nghiệp vụ | Mô tả đặt nhóm, giờ giao, mã giảm giá, hủy đơn và COD | Thống nhất [quy tắc nghiệp vụ](docs/nghiep-vu.md) với thiết kế, lập trình và QA |
| Product Designer · UI/UX | Nhận diện Bếp Sáu, luồng đặt món, bố cục điện thoại và máy tính, trạng thái trống, lỗi và hết món | Bàn giao mẫu giao diện, màu, chữ và tương tác cho hai bạn frontend. Cùng QA rà thao tác đặt món, độ dễ đọc và thông báo lỗi |
| Frontend Engineer · Khách hàng | Thực đơn, giỏ, đơn nhóm, thanh toán và theo dõi đơn | Đối chiếu giao diện với Designer và giá xác nhận với backend trong `client/src/pages/customer` |
| Frontend Engineer · Vận hành | Màn hình bếp, giao hàng và quản trị | Phối hợp backend kiểm tra cập nhật tức thời trong `client/src/pages/staff` và `admin` |
| Backend Engineer · Dịch vụ | API, phân quyền, giữ chỗ, vòng đời đơn và sự kiện trực tiếp | Thống nhất phản hồi với hai bạn frontend và kiểm tra giao dịch với phụ trách dữ liệu trong `server/src` |
| Data Engineer · Dữ liệu | Mô hình quan hệ, dữ liệu mẫu, cách tính suất ăn và doanh thu | Đối chiếu `database/schema.sql`, `server/src/db` và số liệu trên trang quản trị với BA |
| QA Engineer · Kiểm thử và phát hành | Ca kiểm thử, tái hiện lỗi, chạy thử bản giao trên máy khác | Đối chiếu bốn vai trò, lưu kết quả từ `server/test` và `tests`, báo lại phần cần sửa |

## Chạy thủ công và kiểm thử

Mở terminal tại thư mục gốc dự án. Bật MySQL, tạo `server/.env` từ [tệp mẫu](server/.env.example) rồi cài thư viện.

```powershell
npm run install:all
```

**Chỉ chạy `npm run db:reset` để khởi tạo cơ sở dữ liệu mới hoặc khi chủ động xóa dữ liệu Bếp Sáu và nạp lại mẫu.** Lệnh này xóa các bảng ứng dụng trong cơ sở dữ liệu đã cấu hình. Sao lưu trước nếu có dữ liệu cần giữ.

- `npm run dev` chạy React với Vite tại [localhost:5173](http://localhost:5173) và Express với Socket.IO ở cổng `API_PORT` (mặc định 4000).
- `npm run build` rồi `npm start` chạy bản đã đóng gói trên một cổng tại [localhost:4000](http://localhost:4000) nếu dùng cấu hình mặc định. Dừng phiên phát triển trước khi dùng lại cổng.
- `npm test` chạy 42 ca máy chủ, gồm xử lý đồng thời và tạm ngừng tác vụ khi không có người truy cập. `npm run test:all` còn biên dịch web và chạy 18 ca trên Chromium, gồm kiểm tra hộp thoại, bố cục điện thoại, phí giao và tình trạng món. Cần Python 3 và cài Playwright cùng Chromium một lần trước khi chạy.
- `npm run test:railway` chạy cùng bộ kiểm thử trên máy cục bộ với cấu hình mô phỏng Railway. Lệnh kiểm tra thêm việc nạp cơ sở dữ liệu trống, cổng web, `/health` và giữ dữ liệu sau khi khởi động lại.

```powershell
python -m pip install playwright
python -m playwright install chromium
npm run test:all
```

Bộ kiểm thử tự tạo cơ sở dữ liệu cục bộ có tên ngẫu nhiên bắt đầu bằng `bepsau_test_`, mở cổng riêng và dọn dữ liệu thử khi kết thúc. Tài khoản MySQL cần quyền tạo và xóa cơ sở dữ liệu thử. Không cần bật web hoặc đặt lại dữ liệu của nhóm để chạy kiểm thử.

## Tài nguyên

- [Giao diện React và Vite](client/), [máy chủ Express và Socket.IO](server/), [lược đồ MySQL/MariaDB](database/schema.sql) và [quy tắc nghiệp vụ](docs/nghiep-vu.md).
- Ảnh món ăn từ Wikimedia Commons dùng giấy phép CC0, CC BY hoặc CC BY-SA. Xem [ghi công từng ảnh](client/public/mon/NGUON-ANH.md) và trang **Nguồn ảnh món ăn** ở chân trang. Giữ thông tin ghi công khi chia sẻ dự án.
