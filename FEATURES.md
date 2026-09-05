# Bida Manager — Danh Mục Tính Năng

> Tài liệu này được dựng lại bằng cách đọc trực tiếp mã nguồn ngày **21/08/2026**,
> phản ánh **cây làm việc hiện tại** (bao gồm 27 file đang sửa chưa commit).
>
> `OVERVIEW.md` được commit từ 09/06/2026 và **đã lạc hậu** — phần kiến trúc và
> design system (CSS variables, class names, layout) trong đó vẫn còn đúng, nhưng
> **thiếu** toàn bộ nhóm tính năng ghi ở [§15](#15-những-gì-overviewmd-chưa-có).
>
> Cần tra cứu **tính năng** → đọc file này. Cần tra cứu **CSS/UI** → đọc `OVERVIEW.md`.

---

## 1. Kiến Trúc & Công Nghệ

| Thành phần | Công nghệ | Ghi chú |
|---|---|---|
| Backend | Flask 3 + Blueprints + Jinja2 | `pages_bp` (trang), `api_bp` (`/api/*`) |
| Vỏ desktop | pywebview | Flask chạy `127.0.0.1:5173`, render trong cửa sổ native Windows |
| Database | MongoDB (pymongo) | Kết nối từ xa, pool 50, nén zlib — xem `database/connection.py` |
| Auth | bcrypt + Flask session | |
| Frontend | HTML/CSS/JS thuần | ~3.700 dòng `glass.css` viết tay, **không** React/Vue/Tailwind |
| Ảnh sản phẩm | Cloudflare R2 (tuỳ chọn) | Cấu hình trong tab Cài đặt |
| Đóng gói | PyInstaller → `BidaManager.exe` | `BidaManager.spec` |
| CI/CD | GitHub Actions | Push tag `v*.*.*` → build exe → tạo Release |
| Tự cập nhật | `updater.py` | Kiểm tra GitHub Releases, tải exe mới, spawn `.bat` thay file rồi khởi động lại |

**Entry point:** `run.py` — chạy Flask trong thread nền, mở cửa sổ pywebview, kiểm tra cập nhật.

**Múi giờ:** toàn bộ lưu UTC trong MongoDB, quy đổi UTC+7 khi hiển thị (`TZ7` — `web/api.py:7`).

---

## 2. Bàn Bida & Phiên Chơi

### 2.1 Màn hình bàn (`/dashboard`)

- Lưới thẻ bàn, 4 stat-card: tổng bàn / đang chơi / trống / doanh thu hôm nay
- Polling `/api/dashboard/data` mỗi **2.500ms**; đồng hồ đếm giờ chạy client-side mỗi **1s**
- Truy vấn gộp tất cả phiên active trong 1 lệnh, tránh N+1 — `SessionModel.get_all_active()`
- Optimistic UI khi pause/resume: `_pauseInFlight` giữ trạng thái local để polling không ghi đè

### 2.2 Giá theo khung giờ

Mỗi bàn có `hourly_rate` mặc định + mảng `special_hours`:

```json
{ "from_hour": 22, "to_hour": 6, "price": 40000 }
```

Hàm `getEffectiveRateForTable()` (`web/static/js/dashboard.js:56`) **hỗ trợ khung vắt qua nửa đêm**:

- `from < to` → khớp khi `from <= h < to`
- `from > to` → khớp khi `h >= from || h < to`

### 2.3 Tạm dừng / Tiếp tục phiên

- `POST /api/session/<id>/pause` → `status: 'paused'`, ghi `paused_at`
- `POST /api/session/<id>/resume` → cộng dồn vào `paused_secs`, đẩy sự kiện vào mảng `events`
- **Thời gian tạm dừng không bao giờ bị tính tiền.** Khi đang pause, client "đóng băng" mốc `now` tại `paused_at` thay vì cộng tiếp.

### 2.4 Sửa giờ vào bàn

`PUT /api/session/<id>/edit-time` — đổi `start_time` sau khi đã mở bàn, có logic bù trừ cho combo:

- Nếu phiên vào combo ngay từ đầu (lệch < 5 giây) → dời luôn `combo_start_time`
- Nếu có giai đoạn tính giờ trước combo → cộng/trừ vào `pre_combo_secs`
- Mọi lần sửa đều ghi log `events: {type: 'edit_time', old_start, new_start}`

### 2.5 Combo giờ — phần logic phức tạp nhất

`POST /api/session/<id>/apply-combo` (`web/api.py:325`) + `calcComboFee()` (`dashboard.js:65`).

Các trường liên quan trên document `sessions`:

| Trường | Ý nghĩa |
|---|---|
| `combo_start_time` | Mốc bắt đầu combo hiện tại |
| `combo_duration_min` | Thời lượng combo (phút) |
| `combo_price` | Giá combo |
| `pre_combo_secs` | Số giây tính theo giá giờ **trước khi** vào combo (tích luỹ) |
| `combo_history[]` | Các combo đã hết hạn, bị combo mới đè lên |

Quy tắc tính tiền:

1. **Giờ thường** → `ceil(elapsed / 3600 * rate)`
2. **Áp combo khi đang tính giờ** → toàn bộ thời gian đã chơi chốt vào `pre_combo_secs`, từ đó tính theo combo
3. **Combo còn hạn** → `pre_combo_fee + combo_price`, hiện đồng hồ đếm ngược
4. **Combo hết hạn** → cộng thêm **overtime** tính theo giá giờ
5. **Áp combo mới đè combo cũ** → đẩy combo cũ vào `combo_history`, **chỉ tính phần vượt giờ** của combo cũ (không tính lại nguyên giá combo)
6. **Pause trong lúc combo** → giờ hết hạn combo bị đẩy lùi đúng bằng thời gian pause (`combo_paused_secs`), nên cả đồng hồ đếm ngược lẫn overtime đều bỏ qua khoảng pause
7. **Dữ liệu cũ không có `combo_duration_min`** → tính giá combo phẳng, không overtime

### 2.6 Gọi món vào bàn

- `POST /api/session/<id>/add-service` — thêm sản phẩm/dịch vụ
- `PUT /api/session/<id>/order/<item_id>` — sửa số lượng
- `POST /api/session/<id>/add-combo` — thêm combo **dạng món** (`is_combo: true`), khác với `apply-combo` ở trên

---

## 3. Thanh Toán

`POST /api/session/<id>/end` và `POST /api/retail/checkout`.

- **4 phương thức**: `cash` | `transfer` | `mixed` | `debt`
- **Thanh toán hỗn hợp** (`mixed`): tách riêng `cash_amount` và `transfer_amount`, được cộng đúng phần vào doanh thu tiền mặt / chuyển khoản khi tổng kết ca
- **Giảm giá**: `discount` kèm `discount_reason` bắt buộc
- **Ghi nợ**: tự tạo bản ghi trong collection `debts`, ghi chú tự sinh dạng `Phiên Bàn 3 — <ghi chú>`
- Kết thúc phiên tự đặt bàn về `empty` và gắn `shift_id` của ca đang mở

---

## 4. Bán Lẻ (`/retail`)

- Bán hàng **không gắn với bàn** — layout 2 cột: danh sách sản phẩm + giỏ hàng sticky
- Filter theo danh mục, tìm kiếm
- Giảm giá theo %
- Đủ 4 phương thức thanh toán như trên
- **Tự trừ tồn kho** từng món khi thanh toán
- Mỗi đơn gắn `shift_id` + `staff_id` để đối soát ca

---

## 5. Sổ Nợ (`/debts`)

- CRUD khoản nợ: tên khách, SĐT, số tiền, ghi chú
- **Trả một phần hoặc toàn bộ** — mỗi lần trả ghi vào mảng `payments[]`, tự cập nhật `paid` / `remaining` / `status`
- Trạng thái: `unpaid` | `partial` | `paid`
- 3 stat-card: tổng nợ, số khoản, đã trả
- Bảng **xếp hạng con nợ**
- Nợ có thể phát sinh tự động từ phiên bàn hoặc đơn bán lẻ

---

## 6. Kho Hàng (`/inventory`)

- Nhập kho / xuất kho từng món — `POST /api/inventory/adjust`
- **Điều chỉnh hàng loạt** — `POST /api/inventory/bulk-adjust`
- **Nhật ký kho** — `GET /api/inventory/logs`
- Cảnh báo sắp hết hàng — `GET /api/inventory/low-stock`
- **Phân quyền riêng cho nhân viên**: 2 cờ `staff_inv_in` / `staff_inv_out` trong settings, admin bật/tắt qua `POST /api/settings/permissions`

---

## 7. Ca Làm Việc

Nhóm tính năng được đầu tư kỹ nhất — `models/shift.py` + `web/routes.py`.

### 7.1 Bắt buộc check-in

Decorator `checkin_required` (`web/routes.py:40`) chặn **mọi trang nghiệp vụ** nếu nhân viên chưa mở ca → redirect về `/checkin`. Admin được bỏ qua.

### 7.2 Check-in

- Khai **tiền mặt đầu ca** (`cash_start`)
- Tạo document `shifts` với `status: 'active'`
- Từ lúc này mọi phiên bàn và đơn bán lẻ đều gắn `shift_id`

### 7.3 Check-out & đối soát tiền mặt

- Khai **tiền mặt cuối ca** (`cash_end`)
- Hệ thống tự tính **tiền mặt dự kiến** = `cash_start` + doanh thu tiền mặt trong ca
- Chênh lệch → `cash_shortage`, kèm `shortage_reason`
- `ShiftModel.get_summary()` tổng hợp: doanh thu tiền mặt, doanh thu chuyển khoản, số món đã bán, tồn kho còn lại, số phiên, số đơn bán lẻ

### 7.4 Tự chốt ca rỗng

`web/routes.py:138` — nếu ca **không có giao dịch nào** (0 phiên, 0 đơn lẻ, doanh thu 0), hệ thống tự chốt với `cash_end = cash_start` và bỏ qua hẳn màn hình check-out.

### 7.5 Đăng xuất = kết ca

`/checkout-shift` — nhân viên đăng xuất buộc phải đi qua luồng chốt ca. Admin đăng xuất thẳng.

---

## 8. Kỳ Lương (`models/pay_period.py`)

- **Chốt kỳ lương thủ công** — `POST /api/pay-period/close`, chỉ admin
- **Tự động chốt vào ngày N hàng tháng** — `check_and_auto_close()` được gọi ở mỗi request, so mốc theo giờ VN (UTC+7); đã chốt rồi thì không chốt lại
- Cấu hình qua `GET/PUT /api/pay-period/config` → `{auto_enabled, auto_day}`
- `ShiftModel.get_hours_since_period()` — tổng **số phút làm việc** của từng nhân viên kể từ mốc chốt kỳ gần nhất, tính cả ca đang mở
- Nhân viên có `commission_rate` để tính hoa hồng

---

## 9. Báo Cáo

### 9.1 Báo cáo cửa hàng (`/report`)

| Endpoint | Nội dung |
|---|---|
| `GET /api/report` | Tổng hợp theo khoảng thời gian, doanh thu theo bàn, phân tích phương thức thanh toán, sản phẩm bán chạy |
| `GET /api/report/transactions` | Danh sách giao dịch chi tiết |
| `GET /api/report/shifts` | Danh sách ca: giờ vào/ra, thời lượng, tiền đầu/cuối ca, doanh thu |
| `GET /api/report/hours` | **Giờ công theo nhân viên**: số ca, tổng phút, doanh thu — sắp xếp theo giờ làm |

### 9.2 Báo cáo cá nhân (`/my-report`)

- Nhân viên **tự xem báo cáo của mình**, không cần quyền admin
- 2 chế độ: `?range=current` (ca đang mở) hoặc `?range=all` (toàn bộ lịch sử)
- Gộp cả phiên bàn lẫn đơn bán lẻ vào một dòng thời gian thống nhất
- `GET /api/staff/transaction/<txn_type>/<txn_id>` — xem chi tiết một giao dịch
- `GET /api/staff/status` — trạng thái nhân viên hiện tại

---

## 10. Nhiều Chi Nhánh (Multi-shop)

- Collection `shops` (`models/shop.py`); mọi collection nghiệp vụ đều có trường `shop_id`
- Tài khoản gắn `shop_id` → chỉ thấy dữ liệu chi nhánh mình
- Tài khoản có cờ `is_default_shop` là **super-admin**: xem được tất cả chi nhánh, lọc theo `?shop_id=` — logic ở `_effective_shop_id()` (`web/api.py:66`)

---

## 11. Quản Trị (`/admin`) — 6 tab

| Tab | Nội dung |
|---|---|
| Bàn | Thêm/sửa/xoá bàn, đặt `hourly_rate` + các khung giờ đặc biệt |
| Menu | Sản phẩm + danh mục + ảnh (R2) |
| Combo | Gói giờ: tên, thời lượng, giá |
| Nhân viên | Tài khoản, vai trò, lương, `commission_rate` |
| Báo cáo | Tổng hợp toàn hệ thống |
| Cài đặt | Thông tin cửa hàng, cấu hình Cloudflare R2, phân quyền kho |

---

## 12. Bảng Endpoint Đầy Đủ

<details>
<summary>Mở rộng — 48 endpoint</summary>

**Phiên chơi**

```
GET     /api/dashboard/data
POST    /api/session/start
GET     /api/session/<id>/data
POST    /api/session/<id>/add-service
PUT     /api/session/<id>/order/<item_id>
POST    /api/session/<id>/apply-combo
POST    /api/session/<id>/add-combo
PUT     /api/session/<id>/edit-time
POST    /api/session/<id>/end
POST    /api/session/<id>/pause
POST    /api/session/<id>/resume
```

**Bán lẻ & sổ nợ**

```
GET     /api/retail/menu
POST    /api/retail/checkout
GET     /api/debts
POST    /api/debts
GET     /api/debts/stats
POST    /api/debts/<id>/pay
DELETE  /api/debts/<id>
```

**Kho**

```
POST    /api/inventory/adjust
POST    /api/inventory/bulk-adjust
GET     /api/inventory/logs
GET     /api/inventory/low-stock
```

**Ca & nhân viên**

```
GET     /api/shift/active
POST    /api/shift/checkin
POST    /api/shift/checkout
GET     /api/shift/summary
GET     /api/staff/my-report
GET     /api/staff/transaction/<txn_type>/<txn_id>
GET     /api/staff/status
```

**Báo cáo & kỳ lương**

```
GET     /api/report
GET     /api/report/transactions
GET     /api/report/shifts
GET     /api/report/hours
GET     /api/pay-period/last
POST    /api/pay-period/close
GET/PUT /api/pay-period/config
```

**Admin & cài đặt**

```
GET/POST    /api/admin/tables
PUT/DELETE  /api/admin/tables/<id>
GET         /api/menu
GET/POST    /api/admin/menu
PUT/DELETE  /api/admin/menu/<id>
GET/POST    /api/admin/combos
PUT/DELETE  /api/admin/combos/<id>
GET/POST    /api/admin/users
PUT/DELETE  /api/admin/users/<id>
GET         /api/admin/report
POST        /api/settings/shop
POST        /api/settings/permissions
POST        /api/settings/r2
```

</details>

---

## 13. Data Model — Trường Bổ Sung So Với `OVERVIEW.md`

### `sessions`

```js
{
  // ... các trường đã có trong OVERVIEW.md ...
  shop_id, shift_id,                              // gắn chi nhánh + ca
  status: 'active' | 'paused' | 'ended' | 'cancelled',
  paused_secs, paused_at,                         // tạm dừng
  combo_start_time, combo_duration_min,           // combo có thời lượng
  combo_history: [{name, price, duration_min, at}],
  pre_combo_secs,                                 // giây tính giá giờ trước combo
  cash_amount, transfer_amount,                   // thanh toán hỗn hợp
  discount_reason,
  events: [{type: 'pause'|'resume'|'edit_time', at, ...}]   // nhật ký thao tác
}
```

### `tables`

```js
{ name, type, status, shop_id,
  hourly_rate,                                    // giá giờ mặc định
  special_hours: [{from_hour, to_hour, price}] }  // giá theo khung giờ
```

### `shifts`

```js
{ staff_id, staff_name, checkin_at, checkout_at, shop_id,
  cash_start, cash_end, revenue,
  expected_cash, cash_shortage, shortage_reason,  // đối soát tiền mặt
  status: 'active' | 'ended' }
```

### `pay_periods` (mới)

```js
{ closed_at, closed_by, shop_id }
```

### `shops` (mới)

```js
{ name, is_default }   // is_default = shop của super-admin
```

### `settings` — các key đang dùng

`shop_name`, `pay_period_config`, `staff_inv_in`, `staff_inv_out`,
`r2_account_id`, `r2_access_key`, `r2_secret_key`, `r2_bucket`, `r2_public_url`

---

## 14. Vấn Đề Đã Biết — Cần Xử Lý

### 🔴 Nghiêm trọng: key Supabase lộ trong git

`scripts/supabase_migrate.py:21` và `scripts/supabase_inspect.py:16` hardcode
**`service_role` key** và đã được commit vào repo. Key này bỏ qua toàn bộ RLS
(toàn quyền đọc/ghi/xoá), hạn dùng tới 2035. `.env` đã nằm trong `.gitignore`
nhưng hai file này lọt lưới.

→ **Thu hồi key trên Supabase**, kể cả khi project đó không còn dùng.

### 🔴 Nghiêm trọng: nhân viên có thể sửa số tiền

`web/api.py:460` (`session_end`) nhận thẳng `subtotal` / `discount` / `total` từ
client rồi lưu vào DB. Toàn bộ phép tính tiền giờ, combo, overtime nằm ở
JavaScript. Mở DevTools sửa request là thanh toán 0đ mà báo cáo vẫn khớp.
`retail_checkout` cũng vậy.

→ **Server phải tự tính lại tiền** từ `start_time`, `paused_secs`,
`pre_combo_secs`, giá bàn và `special_hours`; chỉ nhận `discount`,
`discount_reason`, `payment_method` từ client.

### 🟡 Thiếu `shop_id` khi ghi nợ từ phiên bàn

`web/api.py:485` gọi `DebtModel().create(...)` **không truyền `shop_id`**, trong
khi luồng bán lẻ thì có. Khoản nợ phát sinh từ bàn bida sẽ không hiện trong sổ
nợ đã lọc theo chi nhánh.

### 🟡 `items_remaining` đếm nhầm tồn kho toàn hệ thống

`models/shift.py:79` gọi `MenuItemModel().get_all()` không truyền `shop_id` →
tổng kết ca của một chi nhánh lại cộng tồn kho của **tất cả** chi nhánh.

### 🟡 MongoDB từ xa là điểm chết đơn lẻ

Mất mạng = không tính tiền được. Cấu hình pool 50 + nén zlib + timeout rộng
trong `database/connection.py` cho thấy độ trễ đường truyền là vấn đề thực tế.
Cân nhắc: SQLite local làm nguồn chân lý + đồng bộ nền, hoặc lớp cache offline.

### ⚪ Vệ sinh repo

- 27 file đang sửa chưa commit — nên chia nhỏ và commit lại
- `cookie.txt` / `cookie_test.txt` ở thư mục gốc là rác debug (curl cookie jar rỗng),
  nên xoá; `.gitignore` hiện chỉ bỏ qua `scripts/*.txt`
- `OVERVIEW.md` cần cập nhật hoặc trỏ sang file này

---

## 15. Những Gì `OVERVIEW.md` Chưa Có

Danh sách để đối chiếu nhanh — các tính năng **đã có trong code** nhưng
**không xuất hiện** trong `OVERVIEW.md`:

- Nhiều chi nhánh (`shop_id`, super-admin)
- Tạm dừng / tiếp tục phiên
- Sửa giờ vào bàn
- Giá theo khung giờ (`special_hours`)
- Combo có thời lượng, overtime, combo chồng combo, `combo_history`
- Thanh toán hỗn hợp (`mixed`)
- Lý do giảm giá
- Kỳ lương + tự động chốt
- Báo cáo cá nhân (`/my-report`)
- Phân quyền nhập/xuất kho
- Bắt buộc check-in mới vào được app
- Đối soát thiếu hụt tiền mặt cuối ca
- Tự chốt ca rỗng
- Nhật ký kho, điều chỉnh kho hàng loạt
- Báo cáo giờ công theo nhân viên
- Nhật ký thao tác `events[]` trên phiên
