"""Kiểm thử trên máy chủ cục bộ dùng CSDL thử đã nạp dữ liệu mẫu.

Đặt WEB_URL trỏ vào máy chủ thử trước khi chạy python tests/customer_ui.py.
Cần Python Playwright và Chromium. Mỗi ca tạo một Khách hàng mới.
"""
import os
import re
import secrets
import unittest
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


WEB_URL = os.getenv("WEB_URL", "").rstrip("/")
url = urlsplit(WEB_URL)
if (url.scheme != "http" or url.hostname not in ("localhost", "127.0.0.1", "::1")
        or url.port in (None, 4000, 5173) or url.path or url.query or url.fragment):
    raise SystemExit("Hãy đặt WEB_URL trỏ tới cổng thử cục bộ riêng, dùng CSDL thử.")

DISH = "Cơm sườn bì chả"


def login(page, phone, password):
    page.goto("/dang-nhap", wait_until="domcontentloaded")
    page.get_by_label("Số điện thoại hoặc email").fill(phone)
    page.get_by_label("Mật khẩu", exact=True).fill(password)
    page.get_by_role("button", name="Đăng nhập", exact=True).click()
    expect(page.get_by_role("button", name="Đăng xuất")).to_be_visible()


class CustomerUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime = sync_playwright().start()
        cls.addClassCleanup(runtime.stop)
        cls.browser = runtime.chromium.launch()
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.context = self.browser.new_context(base_url=WEB_URL)
        self.addCleanup(self.context.close)
        self.context.set_default_timeout(7000)
        self.context.set_default_navigation_timeout(20000)
        self.page = self.context.new_page()
        request = self.context.request
        config = request.get("/api/config", fail_on_status_code=True).json()
        self.assertIs(config.get("testMode"), True, "Chỉ ghi dữ liệu vào CSDL thử bepsau_test_…")
        phone = f"08{secrets.randbelow(100000000):08d}"
        self.account = (phone, secrets.token_hex(8))
        user = request.post("/api/auth/register", data={
            "fullName": "Khách kiểm thử", "phone": phone, "password": self.account[1]
        }, fail_on_status_code=True).json()
        request.post("/api/auth/addresses", data={
            "label": "Địa chỉ thử", "recipientName": "Khách kiểm thử",
            "recipientPhone": phone, "wardId": 1, "street": "Văn phòng thử",
        }, headers={"Authorization": "Bearer " + user["token"]}, fail_on_status_code=True)
        login(self.page, *self.account)

    def checkout(self):
        page = self.page
        page.get_by_role("button", name=f"Thêm {DISH}", exact=True).click()
        page.goto("/gio-hang")
        page.get_by_role("button", name="Tăng", exact=True).click()
        page.get_by_role("link", name="Đặt hàng", exact=True).click()
        page.get_by_role("button", name=re.compile("^Ngày mai")).click()
        page.get_by_role("button", name=re.compile("^13:00")).click()
        expect(page.get_by_role("radio")).to_be_checked()

    def check_voucher(self, label):
        page = self.page
        voucher = page.get_by_label("Mã giảm giá", exact=True)
        apply = page.get_by_role("button", name="Áp dụng", exact=True)
        place = page.get_by_role("button", name=f"{label}, tổng 95.000đ")
        voucher.fill("CHAOBAN")
        apply.click()
        expect(place).to_be_enabled()
        page.get_by_role("button", name="Bỏ mã", exact=True).click()
        expect(page.get_by_role("button", name=f"{label}, tổng 115.000đ")).to_be_enabled()
        page.get_by_role("button", name="CHAOBAN", exact=True).click()
        expect(place).to_be_enabled()
        voucher.clear()
        place.click()
        expect(page.get_by_role("heading", name="Món đã đặt")).to_be_visible()
        expect(page.get_by_text("Tổng thanh toán (COD)").locator("..")).to_contain_text("95.000đ")
        expect(page.get_by_text("CHAOBAN", exact=True)).to_be_visible()

    def staff_headers(self, username, password):
        auth = self.context.request.post("/api/auth/login", data={
            "login": username, "password": password,
        }, fail_on_status_code=True).json()
        return {"Authorization": "Bearer " + auth["token"]}

    def test_delivery_dialog_covers_menu_and_keeps_focus(self):
        page = self.page
        trigger = page.locator(".delivery-next")
        dialog = page.get_by_role("dialog", name="Khung giờ giao")
        # is_visible() vẫn đúng khi ảnh món hoặc ô tìm kiếm đè lên hộp thoại.
        for width, height in [(1366, 768), (390, 844), (320, 568), (740, 360)]:
            with self.subTest(width=width):
                page.set_viewport_size({"width": width, "height": height})
                trigger.click()
                expect(dialog.get_by_role("heading", name=re.compile("^Ngày mai"))).to_be_attached()
                covered = dialog.evaluate("""async box => {
                    await Promise.all(box.getAnimations().map(a => a.finished));
                    const r = box.getBoundingClientRect();
                    for (let x = r.left + 20; x < r.right - 20; x += 46)
                        for (let y = r.top + 20; y < r.bottom - 20; y += 26) {
                            const el = document.elementFromPoint(x, y);
                            if (!box.contains(el)) return el?.tagName || 'outside';
                        }
                    return null;
                }""")
                if width == 1366:
                    expect(dialog.locator(".info-box")).to_be_in_viewport(ratio=1)
                page.keyboard.press("Tab")
                page.keyboard.press("Tab")
                inside = dialog.evaluate("box => box.contains(document.activeElement)")
                dialog.locator(".available-day").last.scroll_into_view_if_needed()
                close = dialog.get_by_role("button", name="Đóng")
                expect(close).to_be_in_viewport()
                page.keyboard.press("Escape")
                expect(dialog).to_have_count(0)
                self.assertIsNone(covered, f"{covered} che khung giờ giao")
                self.assertTrue(inside)
                expect(trigger).to_be_focused()
        page.get_by_role("button", name=DISH, exact=True).click()
        detail = page.get_by_role("dialog", name=DISH)
        detail.get_by_role("button", name="Đóng").click()
        expect(detail).to_have_count(0)

    def test_landscape_can_select_more_dishes_with_cart_open(self):
        page = self.page
        page.get_by_role("button", name=f"Thêm {DISH}", exact=True).click()
        for width, height in [(568, 320), (740, 360)]:
            page.set_viewport_size({"width": width, "height": height})
            expect(page.get_by_role("link", name="Xem giỏ", exact=True)).to_be_visible()
            card = page.locator(".menu-sec .card").nth(4)
            card.evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
            expect(card.locator("h3 button")).to_be_visible()
            card.locator("h3 button").click()
            page.get_by_role("button", name="Đóng", exact=True).click()

    def test_checkout_tracks_sold_out_and_restocks_with_voucher(self):
        self.checkout()
        page = self.page
        page.get_by_role("button", name="CHAOBAN", exact=True).click()
        place = page.get_by_role("button", name="Đặt hàng, tổng 95.000đ")
        expect(place).to_be_enabled()
        headers = self.staff_headers("bep.caugiay@bepsau.vn", "123456")

        def change(sold):
            self.context.request.post("/api/kitchen/menu/2/sold-out", headers=headers,
                                      data={"soldOut": sold}, fail_on_status_code=True)

        self.addCleanup(change, False)
        change(True)
        expect(page.get_by_role("alert")).to_contain_text("tạm hết")
        expect(page.get_by_role("button", name=re.compile("^Đặt hàng"))).to_be_disabled()
        change(False)
        expect(place).to_be_enabled()
        expect(page.get_by_role("radio")).to_be_checked()
        expect(page.get_by_text(re.compile("^Giao lúc 13:00"))).to_be_visible()

    def test_live_fee_on_menu_cart_and_checkout(self):
        page = self.page
        page.get_by_role("button", name=f"Thêm {DISH}", exact=True).click()
        expect(page.locator(".sum-total")).to_contain_text("65.000đ")
        # Mở qua liên kết để các tab cùng phiên đăng nhập và cùng giỏ.
        with page.expect_popup() as popup:
            page.evaluate("window.open('/gio-hang')")
        cart = popup.value
        expect(cart.locator(".sum-total")).to_contain_text("65.000đ")
        with page.expect_popup() as popup:
            page.evaluate("window.open('/thanh-toan')")
        checkout = popup.value
        expect(checkout.get_by_role("button", name="Đặt hàng, tổng 65.000đ")).to_be_enabled()
        headers = self.staff_headers("admin@bepsau.vn", "admin123")
        stores = self.context.request.get("/api/admin/stores", headers=headers, fail_on_status_code=True).json()
        store = next(s for s in stores if s["id"] == 1)

        def update(fee):
            self.context.request.put("/api/admin/stores/1", headers=headers, data={
                "name": store["name"], "address": store["address"], "phone": store["phone"],
                "deliveryFee": fee, "slotCapacity": store["slot_capacity"],
                "wardIds": [w["id"] for w in store["wards"]],
            }, fail_on_status_code=True)

        self.addCleanup(update, store["delivery_fee"])
        update(22000)
        expect(cart.locator(".sum-total")).to_contain_text("72.000đ")
        expect(page.locator(".delivery-fee")).to_contain_text("22.000đ")
        expect(page.locator(".sum-total")).to_contain_text("72.000đ")
        expect(checkout.get_by_role("button", name="Đặt hàng, tổng 72.000đ")).to_be_enabled()

    def test_cart_returns_to_original_store_after_ward_change(self):
        page = self.page
        ward = page.get_by_label("Phường nhận cơm")
        expect(ward).to_have_value("1")
        ward.select_option("")
        # Chờ thực đơn tải lại để phát hiện bộ lọc tự quay về địa chỉ mặc định.
        page.get_by_role("button", name=f"Thêm {DISH}", exact=True).click()
        page.get_by_label("Tìm món").fill("sườn")
        expect(page.get_by_text(re.compile("^Kết quả cho"))).to_be_visible()
        expect(ward).to_have_value("")
        page.get_by_label("Phường nhận cơm").select_option(label="Hà Đông")
        expect(page.get_by_label("Chọn bếp")).to_have_value("3")
        page.get_by_role("link", name=re.compile("Giỏ hàng")).first.click()
        page.get_by_role("link", name="Chọn thêm món").click()
        expect(page.get_by_label("Chọn bếp")).to_have_value("1")
        expect(page.get_by_role("button", name=f"Bỏ {DISH}", exact=True)).to_be_visible()
        page.get_by_label("Phường nhận cơm").select_option(label="Hà Đông")
        expect(page.get_by_label("Chọn bếp")).to_have_value("3")

    def test_checkout_uses_applied_voucher(self):
        self.checkout()
        self.check_voucher("Đặt hàng")

    def test_quote_is_pending_then_total_changes_at_order_time(self):
        page = self.page
        self.checkout()
        expect(page.get_by_role("button", name="Đặt hàng, tổng 115.000đ")).to_be_enabled()
        # Giữ phản hồi để kiểm tra lúc mạng chậm, sau đó mô phỏng báo giá cũ.
        pending = []
        page.route("**/api/orders/quote", lambda route: pending.append(route), times=1)
        page.get_by_role("button", name="CHAOBAN", exact=True).click()
        expect(page.get_by_role("button", name="Đặt hàng", exact=True)).to_be_disabled()
        route, = pending
        quote = route.fetch().json()
        route.fulfill(json={**quote, "deliveryFee": 12000, "total": 92000})
        page.get_by_role("button", name="Đặt hàng, tổng 92.000đ").click()
        expect(page.get_by_role("alert")).to_contain_text("Tổng thanh toán đã thay đổi")
        expect(page.get_by_role("button", name="Đặt hàng, tổng 95.000đ")).to_be_enabled()

    def test_tabs_keep_their_own_roles(self):
        kitchen = self.context.new_page()
        login(kitchen, "bep.caugiay@bepsau.vn", "123456")
        self.page.goto("/don-hang")
        expect(self.page.get_by_role("heading", name="Đơn của tôi")).to_be_visible()
        self.page.get_by_role("button", name="Đăng xuất").click()
        kitchen.reload()
        expect(kitchen.get_by_role("heading", name=re.compile("Đơn của .*Cầu Giấy"))).to_be_visible()

    def test_cart_follows_customer_and_guest_can_log_in(self):
        page = self.page
        page.get_by_role("button", name="Đăng xuất").click()
        page.get_by_role("button", name=f"Thêm {DISH}", exact=True).click()
        login(page, *self.account)
        expect(page.get_by_role("button", name=f"Bỏ {DISH}")).to_be_visible()
        page.get_by_role("button", name="Đăng xuất").click()
        login(page, "0987654321", "123456")
        page.goto("/gio-hang")
        expect(page.get_by_text("Giỏ hàng trống.", exact=False)).to_be_visible()
        page.get_by_role("button", name="Đăng xuất").click()
        login(page, *self.account)
        expect(page.get_by_role("button", name=f"Bỏ {DISH}")).to_be_visible()

    def test_cart_can_remove_discontinued_dish_without_losing_lunch(self):
        page = self.page
        page.get_by_role("button", name=f"Thêm {DISH}", exact=True).click()
        page.get_by_role("button", name="Thêm Chè khúc bạch", exact=True).click()
        page.goto("/gio-hang")
        expect(page.get_by_role("link", name="Đặt hàng", exact=True)).to_be_visible()
        req = self.context.request
        token = req.post("/api/auth/login", data={
            "login": "admin@bepsau.vn", "password": "admin123"
        }, fail_on_status_code=True).json()["token"]

        def discontinue(value):
            req.post("/api/admin/dishes/18/discontinue", data={"discontinued": value},
                     headers={"Authorization": "Bearer " + token}, fail_on_status_code=True)

        self.addCleanup(discontinue, False)
        discontinue(True)
        expect(page.get_by_role("button", name="Đặt hàng", exact=True)).to_be_disabled()
        page.get_by_role("button", name="Bỏ Chè khúc bạch", exact=True).click()
        expect(page.get_by_role("link", name="Đặt hàng", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name=f"Bỏ {DISH}", exact=True)).to_be_visible()

    def test_orders_can_retry_after_failure(self):
        page = self.page
        page.route("**/api/orders/mine", lambda route: route.fulfill(
            status=503, json={"error": "Tạm thời không tải được đơn"}))
        page.goto("/don-hang")
        expect(page.get_by_role("alert")).to_contain_text("Tạm thời không tải được đơn")
        page.unroute("**/api/orders/mine")
        page.get_by_role("button", name="Thử lại").click()
        expect(page.get_by_text("Bạn chưa có đơn nào.", exact=False)).to_be_visible()

    def start_group(self):
        page = self.page
        page.goto("/nhom/moi?store=1")
        page.get_by_role("button", name=re.compile("^Ngày mai")).click()
        page.get_by_role("button", name=re.compile("^13:00")).click()
        expect(page.get_by_role("radio")).to_be_checked()
        page.get_by_role("button", name="Tạo đơn nhóm & lấy link mời").click()
        page.get_by_role("button", name="Vào chọn món").click()
        dish = page.get_by_role("heading", name=DISH).locator("..")
        dish.get_by_role("button", name="+ Chọn").click()
        expect(page.get_by_text(f"1 × {DISH}")).to_be_visible()
        return dish

    def test_group_uses_applied_voucher(self):
        dish = self.start_group()
        dish.get_by_role("button", name="Tăng").click()
        expect(self.page.get_by_text(f"2 × {DISH}")).to_be_visible()
        self.page.get_by_role("button", name="Khóa nhóm để chốt đơn").click()
        self.check_voucher("Đặt đơn nhóm")

    def test_group_guest_in_another_tab_has_their_own_items(self):
        self.start_group()
        guest = self.context.new_page()
        guest.goto(self.page.url)
        guest.get_by_label("Tên của bạn").fill("Đồng nghiệp")
        guest.get_by_role("button", name="Vào chọn món").click()
        dish = guest.get_by_role("heading", name=DISH).locator("..")
        dish.get_by_role("button", name="+ Chọn").click()
        expect(self.page.get_by_role("heading", name=re.compile("2 người, 2 món"))).to_be_visible()
        guest.get_by_role("button", name=f"Bỏ {DISH}", exact=True).click()
        expect(self.page.get_by_role("heading", name=re.compile("1 người, 1 món"))).to_be_visible()
        expect(self.page.get_by_text("Khách kiểm thử (bạn)")).to_be_visible()

    def test_group_owner_can_remove_sold_out_dish(self):
        self.check_group_removal("bep.caugiay@bepsau.vn", "123456",
                                 "/api/kitchen/menu/18/sold-out", "soldOut")

    def test_group_owner_can_remove_discontinued_dish(self):
        self.check_group_removal("admin@bepsau.vn", "admin123",
                                 "/api/admin/dishes/18/discontinue", "discontinued")

    def check_group_removal(self, username, password, endpoint, field):
        self.start_group()
        name = "Chè khúc bạch"
        dish = self.page.get_by_role("heading", name=name).locator("..")
        dish.get_by_role("button", name="+ Chọn").click()
        expect(self.page.get_by_text(f"1 × {name}")).to_be_visible()
        req = self.context.request
        token = req.post("/api/auth/login", data={
            "login": username, "password": password
        }, fail_on_status_code=True).json()["token"]

        def change_status(value):
            req.post(endpoint, data={field: value},
                     headers={"Authorization": "Bearer " + token}, fail_on_status_code=True)

        self.addCleanup(change_status, False)
        change_status(True)
        if field == "discontinued":
            expect(self.page.get_by_text("Không còn bán tại bếp này")).to_be_visible()
        else:
            expect(dish.get_by_text("Tạm hết", exact=True)).to_be_visible()
        self.page.get_by_role("button", name=f"Bỏ {name}", exact=True).click()
        expect(self.page.get_by_text(f"1 × {name}")).not_to_be_visible()
        expect(self.page.get_by_text(f"1 × {DISH}")).to_be_visible()


    def test_four_roles_delivery_and_review(self):
        """Khách đặt, bếp đóng hộp, Shipper thu tiền, quản trị đối soát trực tiếp."""
        kitchen, shipper, admin = [self.context.new_page() for _ in range(3)]
        login(kitchen, "bep.caugiay@bepsau.vn", "123456")
        login(shipper, "ship.caugiay@bepsau.vn", "123456")
        login(admin, "admin@bepsau.vn", "admin123")
        revenue = admin.locator(".grid4 .stat .v").first
        cash = shipper.locator(".grid3 .stat .v").last

        def amount(loc):
            return int(re.sub(r"\D", "", loc.inner_text()))

        before, collected = amount(revenue), amount(cash)
        page = self.page
        page.get_by_role("button", name=f"Thêm {DISH}", exact=True).click()
        page.get_by_role("link", name="Đặt hàng", exact=True).click()
        page.get_by_role("button", name=re.compile("^13:00")).click()
        page.get_by_role("button", name="Đặt hàng, tổng 65.000đ").click()
        code = page.locator("main h1").filter(has_text="Đơn BS").inner_text().split()[1]
        ticket = kitchen.locator(".ticket").filter(has_text=code)
        ticket.get_by_role("button", name="Xác nhận & nấu").click()
        kitchen.get_by_role("button", name=re.compile("^Đang chuẩn bị")).click()
        ticket.get_by_role("button", name="Đã đóng hộp – chờ giao").click()
        delivery = shipper.locator(".ticket").filter(has_text=code)
        delivery.get_by_role("button", name="Nhận đơn đi giao").click()
        shipper.once("dialog", lambda dialog: dialog.accept())
        delivery.get_by_role("button", name="Đã giao & thu tiền").click()
        expect(page.locator("main .pill").first).to_have_text("Đã giao")
        expect(cash).to_have_text(f"{collected+65000:,}đ".replace(",", "."))
        expect(revenue).to_have_text(f"{before+65000:,}đ".replace(",", "."))
        page.get_by_role("button", name="Đánh giá", exact=True).click()
        page.get_by_role("button", name="5 sao").click()
        page.get_by_role("button", name="Gửi đánh giá").click()
        expect(page.get_by_role("button", name="Sửa", exact=True)).to_be_visible()

    def test_mobile_address_actions_and_staff_tables(self):
        def check_line(page, element):
            expect(element).to_be_visible()
            # Số dòng của nhãn thực tế, kể cả khi chiều cao nút tự tăng.
            lines = element.evaluate("""el => {
                const range = document.createRange();
                range.selectNodeContents(el);
                return new Set([...range.getClientRects()].map(r => Math.round(r.top))).size;
            }""")
            self.assertEqual(lines, 1, element.inner_text())
            self.assertEqual(page.evaluate("document.documentElement.scrollWidth"), 360)

        size = {"width": 360, "height": 790}
        self.page.set_viewport_size(size)
        self.page.goto("/tai-khoan")
        for label in ("Sửa", "Xóa"):
            with self.subTest(label=label):
                check_line(self.page, self.page.get_by_role("button", name=label, exact=True).first)

        kitchen = self.context.new_page()
        kitchen.set_viewport_size(size)
        login(kitchen, "bep.caugiay@bepsau.vn", "123456")
        kitchen.goto("/bep/thuc-don")
        with self.subTest(label="Báo tạm hết"):
            action = kitchen.get_by_role("button", name="Báo tạm hết").first
            check_line(kitchen, action)
            expect(action).to_be_in_viewport(ratio=1)

        admin = self.context.new_page()
        admin.set_viewport_size(size)
        login(admin, "admin@bepsau.vn", "admin123")
        admin.goto("/quan-tri/ma-giam-gia")
        check_line(admin, admin.locator("main tbody .kbd").first)
        expect(admin.get_by_role("button", name="Sửa", exact=True).first).to_be_in_viewport(ratio=1)

    def test_mobile_navigation_and_admin_layout(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        page.get_by_role("searchbox", name="Tìm món").fill("pho")
        expect(page.get_by_role("heading", name="Phở bò tái lăn")).to_be_visible()
        page.get_by_role("button", name="Thêm Phở bò tái lăn").click()
        page.get_by_role("link", name="Xem giỏ").click()
        expect(page.get_by_role("heading", name="Giỏ của bạn")).to_be_visible()
        admin = self.context.new_page()
        admin.set_viewport_size({"width": 390, "height": 844})
        login(admin, "admin@bepsau.vn", "admin123")
        expect(admin.locator(".grid4 .stat .v").first).to_be_visible()
        self.assertEqual(admin.evaluate("document.documentElement.scrollWidth"), 390)
        admin.get_by_label("Quản trị", exact=True).select_option(label="Thực đơn")
        expect(admin).to_have_url(re.compile("/quan-tri/thuc-don$"))
        expect(admin.locator(".table-wrap").first).to_be_visible()
        self.assertEqual(admin.evaluate("document.documentElement.scrollWidth"), 390)


if __name__ == "__main__":
    unittest.main(verbosity=2)
