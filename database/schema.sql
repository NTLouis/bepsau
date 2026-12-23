-- =============================================================
-- Bếp Sáu – lược đồ cơ sở dữ liệu (MySQL 8 / MariaDB 10.4+)
-- Quy tắc đặt và giao hàng được mô tả trong docs/nghiep-vu.md.
-- =============================================================
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS notifications, reviews, order_events, order_items, voucher_usages,
  orders, group_items, group_orders, vouchers, addresses, store_dishes, dishes,
  categories, store_wards, users, stores, wards, settings;

SET FOREIGN_KEY_CHECKS = 1;

-- Cấu hình chung (Giờ demo lưu ở khóa clock_offset_ms)
CREATE TABLE settings (
  k VARCHAR(50) PRIMARY KEY,
  v VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Phường (đơn vị dùng cho Khu vực giao)
CREATE TABLE wards (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cửa hàng: open = Đang mở, paused = Tạm đóng, closed = Ngừng hoạt động
CREATE TABLE stores (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  address VARCHAR(255) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  delivery_fee INT NOT NULL DEFAULT 15000,
  slot_capacity INT NOT NULL DEFAULT 40,
  status ENUM('open','paused','closed') NOT NULL DEFAULT 'open',
  created_at DATETIME NOT NULL,
  CHECK (delivery_fee >= 0),
  CHECK (slot_capacity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Khu vực giao: các phường một Cửa hàng giao tới
CREATE TABLE store_wards (
  store_id INT NOT NULL,
  ward_id INT NOT NULL,
  PRIMARY KEY (store_id, ward_id),
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
  FOREIGN KEY (ward_id) REFERENCES wards(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tài khoản: customer = Khách hàng, kitchen = Nhân viên bếp, shipper = Shipper, admin = Quản trị viên
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  role ENUM('customer','kitchen','shipper','admin') NOT NULL,
  full_name VARCHAR(100) NOT NULL,
  phone VARCHAR(15) NOT NULL UNIQUE,
  email VARCHAR(120) NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  store_id INT NULL,
  is_locked TINYINT(1) NOT NULL DEFAULT 0,      -- Khóa tài khoản
  order_blocked TINYINT(1) NOT NULL DEFAULT 0,  -- Chặn đặt hàng
  created_at DATETIME NOT NULL,
  FOREIGN KEY (store_id) REFERENCES stores(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Nhóm món
CREATE TABLE categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  icon VARCHAR(10) NOT NULL DEFAULT '🍽️',
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Món (thực đơn chung cả chuỗi, một giá)
CREATE TABLE dishes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT NOT NULL,
  name VARCHAR(120) NOT NULL UNIQUE,
  price INT NOT NULL,
  unit VARCHAR(20) NOT NULL DEFAULT 'Suất',
  description VARCHAR(500) NOT NULL DEFAULT '',
  emoji VARCHAR(10) NOT NULL DEFAULT '🍱',
  color VARCHAR(10) NOT NULL DEFAULT '#FED7AA',
  image MEDIUMTEXT NULL,                         -- ảnh tải lên (data URL), có thể để trống
  is_discontinued TINYINT(1) NOT NULL DEFAULT 0, -- Ngừng bán
  is_main TINYINT(1) NOT NULL DEFAULT 0, -- Món chính tính vào suất ăn
  created_at DATETIME NOT NULL,
  FOREIGN KEY (category_id) REFERENCES categories(id),
  CHECK (price > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Món của cửa hàng (+ Tạm hết)
CREATE TABLE store_dishes (
  store_id INT NOT NULL,
  dish_id INT NOT NULL,
  is_sold_out TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (store_id, dish_id),
  FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
  FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Địa chỉ giao của Khách hàng
CREATE TABLE addresses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  label VARCHAR(40) NOT NULL DEFAULT 'Công ty',
  recipient_name VARCHAR(100) NOT NULL,
  recipient_phone VARCHAR(15) NOT NULL,
  street VARCHAR(255) NOT NULL,
  ward_id INT NOT NULL,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (ward_id) REFERENCES wards(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Mã giảm giá
CREATE TABLE vouchers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  description VARCHAR(200) NOT NULL DEFAULT '',
  type ENUM('percent','fixed') NOT NULL,
  value INT NOT NULL,
  max_discount INT NULL,          -- mức trần khi giảm theo %
  min_subtotal INT NOT NULL DEFAULT 0,
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  usage_limit INT NULL,           -- tổng số lượt, NULL = không giới hạn
  used_count INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL,
  CHECK (value > 0),
  CHECK (ends_at > starts_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Đơn nhóm
CREATE TABLE group_orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  token VARCHAR(40) NOT NULL UNIQUE,
  title VARCHAR(100) NOT NULL,
  leader_id INT NOT NULL,
  store_id INT NOT NULL,
  delivery_date DATE NOT NULL,
  slot_start TIME NOT NULL,
  recipient_name VARCHAR(100) NOT NULL,
  recipient_phone VARCHAR(15) NOT NULL,
  street VARCHAR(255) NOT NULL,
  ward_id INT NOT NULL,
  status ENUM('open','locked','placed','expired','cancelled') NOT NULL DEFAULT 'open',
  order_id INT NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (leader_id) REFERENCES users(id),
  FOREIGN KEY (store_id) REFERENCES stores(id),
  FOREIGN KEY (ward_id) REFERENCES wards(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE group_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  group_order_id INT NOT NULL,
  member_key VARCHAR(40) NOT NULL,   -- định danh trình duyệt của Thành viên nhóm
  member_name VARCHAR(60) NOT NULL,
  dish_id INT NOT NULL,
  quantity INT NOT NULL,
  UNIQUE KEY uq_member_dish (group_order_id, member_key, dish_id),
  FOREIGN KEY (group_order_id) REFERENCES group_orders(id) ON DELETE CASCADE,
  FOREIGN KEY (dish_id) REFERENCES dishes(id),
  CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Đơn hàng
CREATE TABLE orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE,
  customer_id INT NOT NULL,
  store_id INT NOT NULL,
  group_order_id INT NULL,
  delivery_date DATE NOT NULL,
  slot_start TIME NOT NULL,
  recipient_name VARCHAR(100) NOT NULL,
  recipient_phone VARCHAR(15) NOT NULL,
  street VARCHAR(255) NOT NULL,
  ward_id INT NOT NULL,
  note VARCHAR(300) NOT NULL DEFAULT '',
  subtotal INT NOT NULL,        -- Tạm tính
  discount INT NOT NULL DEFAULT 0,
  delivery_fee INT NOT NULL,    -- Phí giao
  total INT NOT NULL,           -- Tổng thanh toán
  voucher_id INT NULL,
  status ENUM('pending','preparing','ready','delivering','delivered','cancelled','failed') NOT NULL DEFAULT 'pending',
  shipper_id INT NULL,
  cancel_reason VARCHAR(300) NULL,
  fail_reason ENUM('customer_refused','address_not_found','road_incident','damaged') NULL,
  created_at DATETIME NOT NULL,
  delivered_at DATETIME NULL,
  FOREIGN KEY (customer_id) REFERENCES users(id),
  FOREIGN KEY (store_id) REFERENCES stores(id),
  FOREIGN KEY (group_order_id) REFERENCES group_orders(id),
  UNIQUE KEY uq_order_group (group_order_id),
  FOREIGN KEY (ward_id) REFERENCES wards(id),
  FOREIGN KEY (voucher_id) REFERENCES vouchers(id),
  FOREIGN KEY (shipper_id) REFERENCES users(id),
  INDEX idx_store_slot (store_id, delivery_date, slot_start, status),
  INDEX idx_customer (customer_id, created_at),
  CHECK (subtotal >= 0 AND discount >= 0 AND delivery_fee >= 0 AND total >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE group_orders ADD FOREIGN KEY (order_id) REFERENCES orders(id);

-- Dòng món trong đơn (giá được chốt lúc đặt)
CREATE TABLE order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  dish_id INT NOT NULL,
  dish_name VARCHAR(120) NOT NULL,
  unit_price INT NOT NULL,
  is_main TINYINT(1) NOT NULL DEFAULT 0, -- giữ nguyên phân loại tại thời điểm đặt
  quantity INT NOT NULL,
  eater_name VARCHAR(60) NULL,  -- tên người ăn (Đơn nhóm)
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (dish_id) REFERENCES dishes(id),
  CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Lượt dùng Mã giảm giá: mỗi Khách hàng một lần cho mỗi mã
CREATE TABLE voucher_usages (
  voucher_id INT NOT NULL,
  user_id INT NOT NULL,
  order_id INT NOT NULL,
  PRIMARY KEY (voucher_id, user_id),
  FOREIGN KEY (voucher_id) REFERENCES vouchers(id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Lịch sử đơn
CREATE TABLE order_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  from_status VARCHAR(20) NULL,
  to_status VARCHAR(20) NOT NULL,
  actor_id INT NULL,                -- NULL = Hệ thống
  actor_label VARCHAR(120) NOT NULL,
  reason VARCHAR(300) NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Đánh giá
CREATE TABLE reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  dish_id INT NOT NULL,
  user_id INT NOT NULL,
  rating TINYINT NOT NULL,
  comment VARCHAR(500) NOT NULL DEFAULT '',
  is_hidden TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uq_order_dish (order_id, dish_id),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (dish_id) REFERENCES dishes(id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Thông báo
CREATE TABLE notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  order_id INT NULL,
  title VARCHAR(150) NOT NULL,
  body VARCHAR(400) NOT NULL DEFAULT '',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  INDEX idx_user (user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
