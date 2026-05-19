# Bida Manager — Tổng Quan Dự Án

## 1. Công Nghệ Sử Dụng

| Thành phần | Công nghệ | Vai trò |
|---|---|---|
| Backend | Flask 3.x | Web framework, Blueprints, Jinja2 templating |
| Desktop wrapper | pywebview 6.x | Render Flask app trong cửa sổ native Windows |
| Database | MongoDB + pymongo | Lưu trữ NoSQL |
| Auth | bcrypt | Hash mật khẩu |
| Config | python-dotenv | Biến môi trường (`MONGO_URI`, `DB_NAME`, R2 keys) |
| Image storage | Cloudflare R2 (optional) | Lưu ảnh sản phẩm |
| Frontend | Vanilla HTML/CSS/JS | Không dùng React/Vue/Tailwind |
| Icons | SVG inline (Lucide-style) | Không phụ thuộc thư viện icon |

**Entry point:** `run.py` — khởi động Flask server trên port `5173`, mở pywebview window.

---

## 2. Cấu Trúc Thư Mục

```
e:\WEB\bida\
├── run.py                      # Entry point, khởi động app
├── config.py                   # Đọc .env: MONGO_URI, DB_NAME, SECRET_KEY, R2 keys
├── database/
│   └── connection.py           # DatabaseConnection singleton
├── models/
│   ├── table.py                # TableModel — bàn bida
│   ├── session.py              # SessionModel — phiên chơi
│   ├── menu_item.py            # MenuItemModel — sản phẩm/dịch vụ
│   ├── combo.py                # ComboModel — gói combo
│   ├── inventory.py            # InventoryModel — kho hàng
│   ├── staff.py                # StaffModel — nhân viên
│   ├── shift.py                # ShiftModel — ca làm việc
│   ├── settings_model.py       # SettingsModel — cài đặt cửa hàng
│   ├── retail_sale.py          # RetailSaleModel — bán lẻ (mới)
│   └── debt.py                 # DebtModel — sổ nợ (mới)
├── services/
│   └── auth.py                 # AuthService — xác thực bcrypt
├── web/
│   ├── app.py                  # Flask factory, BidaJSONProvider, context_processor
│   ├── routes.py               # Blueprint pages_bp — page routes
│   ├── api.py                  # Blueprint api_bp — /api/* JSON endpoints
│   ├── templates/
│   │   ├── base.html           # Layout chung cho trang nhân viên (sidebar)
│   │   ├── login.html          # Standalone, không extends
│   │   ├── dashboard.html      # Trang chủ — danh sách bàn
│   │   ├── session.html        # Phiên chơi đang mở
│   │   ├── retail.html         # Bán lẻ (mới)
│   │   ├── debts.html          # Sổ nợ (mới)
│   │   ├── inventory.html      # Kho hàng
│   │   ├── shift.html          # Ca làm việc
│   │   ├── report.html         # Báo cáo
│   │   ├── settings.html       # Cài đặt
│   │   └── admin.html          # Admin standalone (không extends base.html)
│   └── static/
│       ├── css/
│       │   └── glass.css       # Toàn bộ CSS (light theme, ~550 dòng)
│       └── js/
│           ├── main.js         # Shared: Toast, openOverlay, GET/POST/PUT/DEL, fmtCurrency
│           ├── dashboard.js    # Polling bàn, start session
│           ├── session.js      # Timer, orders, end session
│           ├── retail.js       # Giỏ hàng, checkout bán lẻ
│           ├── debts.js        # CRUD sổ nợ, thanh toán nợ
│           ├── shift.js        # Check-in/out ca làm việc
│           ├── inventory.js    # Kho hàng, nhập/xuất
│           ├── report.js       # Load báo cáo theo khoảng thời gian
│           ├── settings.js     # Lưu cài đặt shop + R2
│           └── admin.js        # Tất cả CRUD cho trang admin
```

---

## 3. Hệ Thống CSS — Design System

### 3.1 CSS Variables (`:root` trong `glass.css`)

```css
/* Màu nền & chữ */
--bg: #ffffff;
--fg: #171717;
--card: #ffffff;
--primary: #171717;
--primary-fg: #fafafa;
--secondary: #f5f5f5;
--muted: #f5f5f5;
--muted-fg: #737373;
--border: #e5e5e5;
--input: #e5e5e5;
--ring: #a3a3a3;

/* Màu thương hiệu */
--purple: #7c3aed;
--blue: #2563eb;
--cyan: #0891b2;
--green: #16a34a;
--orange: #ea580c;
--err: #dc2626;

/* Gradients */
--grad-brand:     linear-gradient(135deg, #7c3aed, #2563eb);
--grad-brand2:    linear-gradient(135deg, #8b5cf6, #3b82f6);
--grad-cyan:      linear-gradient(135deg, #06b6d4, #3b82f6, #6366f1);
--grad-login-bg:  linear-gradient(135deg, #ecfeff 0%, #eff6ff 50%, #eef2ff 100%);
--grad-admin-bg:  linear-gradient(135deg, #faf5ff 0%, #eff6ff 50%, #f0fdf4 100%);
--grad-shift:     linear-gradient(135deg, #7c3aed 0%, #4f46e5 50%, #2563eb 100%);

/* Layout */
--sidebar-w: 256px;
--header-h: 64px;

/* Border radius */
--r-sm: 6px;   --r-md: 8px;   --r-lg: 10px;
--r-xl: 14px;  --r-2xl: 20px; --r-full: 9999px;
```

### 3.2 Components CSS

#### Buttons (`.btn`)
| Class | Mô tả |
|---|---|
| `.btn-primary` | Nền đen `--primary`, chữ trắng |
| `.btn-brand` | Gradient `--grad-brand` (tím→xanh) |
| `.btn-secondary` | Nền xám nhạt |
| `.btn-outline` | Border 1px, nền trong suốt |
| `.btn-ghost` | Không border, hover nền xám |
| `.btn-destructive` | Nền đỏ `--err` |
| `.btn-ok` | Nền xanh lá `--green` |
| `.btn-end-shift` | Gradient cam→đỏ |
| `.btn-icon` | Square, icon only |
| `.btn-sm/.btn-xs/.btn-lg/.btn-xl/.btn-full` | Size variants |

#### Badges (`.badge`)
| Class | Màu | Dùng cho |
|---|---|---|
| `.badge-playing` | Tím | Bàn đang chơi |
| `.badge-empty` | Xám | Bàn trống |
| `.badge-combo` | Xanh | Bàn đang combo |
| `.badge-warn` | Vàng cam | Cảnh báo |
| `.badge-ok` | Xanh lá | Hoàn tất / đã trả |
| `.badge-err` | Đỏ | Lỗi / chưa trả |
| `.badge-admin` | Tím gradient | Vai trò admin |

#### Stat Cards (`.stat-card`)
Biểu tượng stat icon (`.stat-icon`) có các màu:
- `.si-purple`, `.si-blue`, `.si-green`, `.si-orange`, `.si-red`, `.si-gold`

#### Table Cards (`.table-card`)
Status classes áp trực tiếp:
- `.playing` — border trái tím, nền tím nhạt
- `.empty` — border trái xám
- `.combo` — border trái xanh
- `.warn` — border trái vàng cam

#### Layout
- `.card` — `background: var(--card)`, border, border-radius `--r-xl`, box-shadow nhẹ
- `.form-group` — label + input stack
- `.input`, `.select` — border `--border`, padding, border-radius `--r-md`
- `.tbl` — full-width table, zebra rows, sticky header
- `.overlay` — fixed fullscreen backdrop, `.modal` centered content; thêm class `.open` để hiện

#### Animations
- `fade-in` — opacity 0→1
- `slide-up` — translateY(10px)→0
- `scale-in` — scale(0.95)→1
- `pulse-slow` — pulsing opacity (cho blob)
- `spin` — rotation 360deg

---

## 4. Layout Hệ Thống

### 4.1 Staff Layout (`base.html`)

```
┌─────────────────────────────────────────────────────┐
│  HEADER (.app-header) — sticky top, height 64px      │
│  Logo | Tên cửa hàng         Staff chip | Kết ca     │
├──────────────┬──────────────────────────────────────┤
│  SIDEBAR     │  MAIN CONTENT (.app-main)             │
│ (.app-sidebar│  margin-left: var(--sidebar-w)        │
│  256px wide) │                                       │
│  fixed left  │  (nội dung từng trang)                │
│              │                                       │
│  Bàn bida    │                                       │
│  Bán lẻ      │                                       │
│  Kho hàng    │                                       │
│  Sổ nợ       │                                       │
│  Báo cáo     │                                       │
│  Ca làm việc │                                       │
│  [Admin]     │                                       │
│  Đăng xuất   │                                       │
└──────────────┴──────────────────────────────────────┘
```

Sidebar link active state: `background: linear-gradient(90deg, #ede9fe, #dbeafe)`

### 4.2 Admin Layout (`admin.html` — standalone)

```
┌─────────────────────────────────────────────────────┐
│  ADMIN HEADER — logo, link bàn bida, user info       │
├─────────────────────────────────────────────────────┤
│  TAB NAV (6 columns grid)                            │
│  [Bàn] [Menu] [Combo] [Nhân viên] [Báo cáo] [Cài đặt]│
├─────────────────────────────────────────────────────┤
│  TAB CONTENT (.admin-content-card)                   │
│  (nội dung tab đang active)                          │
└─────────────────────────────────────────────────────┘
Nền: --grad-admin-bg + 3 animated blob divs
```

### 4.3 Login Layout (`login.html` — standalone)
- Nền `--grad-login-bg` + 3 `.login-blob` animated
- `.login-card` centered, backdrop-filter blur, glassmorphism
- Logo với `::before` glow pseudo-element

---

## 5. Các Trang & Tính Năng

### `/` → `/dashboard` — Bàn Bida
- **Mục đích:** Xem trạng thái tất cả bàn, mở phiên chơi
- **Components:** 4 stat-cards (tổng bàn, đang chơi, trống, doanh thu), tables-grid
- **Polling:** Mỗi 2500ms gọi `/api/dashboard/data`
- **Modal:** `#start-overlay` — chọn bàn, loại (giờ thường/combo), danh sách combo

### `/session/<id>` — Phiên Chơi
- **Mục đích:** Quản lý phiên đang diễn ra (thêm dịch vụ, combo, kết thúc)
- **Components:** Timer card (grad-brand), tổng tiền card (grad-brand2), order list
- **Timer:** Cập nhật mỗi 1 giây
- **3 overlays:** Thêm combo, thêm dịch vụ (search sản phẩm), kết thúc phiên (bill + thanh toán)

### `/retail` — Bán Lẻ (Mới)
- **Mục đích:** Bán hàng không gắn với bàn bida
- **Layout:** 2 cột — sản phẩm (left, 1fr) + giỏ hàng (right, 340px sticky)
- **Tính năng:** Filter theo danh mục, search, giảm giá (%), thanh toán (tiền mặt/chuyển khoản/ghi nợ)

### `/debts` — Sổ Nợ (Mới)
- **Mục đích:** Quản lý công nợ khách hàng
- **Components:** 3 stat-cards (tổng nợ, số lượng, đã trả), bảng nợ, bảng xếp hạng con nợ
- **Filter:** Chưa trả / Tất cả
- **Modals:** Thêm nợ, thanh toán nợ (thanh toán một phần hoặc toàn bộ)

### `/inventory` — Kho Hàng
- **Mục đích:** Quản lý tồn kho sản phẩm
- **Tính năng:** Search, filter (Tất cả/Sắp hết), nhập kho, xuất kho

### `/shift` — Ca Làm Việc
- **Mục đích:** Check-in/check-out ca, xem lịch sử
- **Components:** `.shift-hero` (grad-shift), form check-in (tiền mặt đầu ca), form check-out (tiền mặt cuối ca, doanh thu)

### `/report` — Báo Cáo
- **Mục đích:** Thống kê doanh thu
- **Bộ lọc:** Hôm nay / 7 ngày / Tháng này
- **Sections:** 4 stat-cards, doanh thu theo bàn, phân tích thanh toán, sản phẩm bán chạy

### `/admin` — Quản Trị
- **Mục đích:** CRUD toàn bộ dữ liệu hệ thống
- **6 tabs:** Bàn (thêm/sửa/xóa bàn), Menu (sản phẩm + danh mục), Combo (gói giờ), Nhân viên (tài khoản + lương), Báo cáo (tổng hợp), Cài đặt (thông tin shop + R2)

---

## 6. API Endpoints

### Dashboard
| Method | URL | Mô tả |
|---|---|---|
| GET | `/api/dashboard/data` | Dữ liệu bàn + stats |
| POST | `/api/session/start` | Mở phiên chơi |
| POST | `/api/session/<id>/end` | Kết thúc phiên |
| POST | `/api/session/<id>/add-combo` | Thêm combo vào phiên |
| POST | `/api/session/<id>/add-service` | Thêm dịch vụ vào phiên |

### Retail (Bán Lẻ)
| Method | URL | Mô tả |
|---|---|---|
| GET | `/api/retail/menu` | Lấy menu sản phẩm |
| POST | `/api/retail/checkout` | Thanh toán bán lẻ |

### Debts (Sổ Nợ)
| Method | URL | Mô tả |
|---|---|---|
| GET | `/api/debts` | Danh sách nợ (filter status) |
| POST | `/api/debts` | Tạo nợ mới |
| POST | `/api/debts/<id>/pay` | Thanh toán nợ |
| DELETE | `/api/debts/<id>` | Xóa nợ |
| GET | `/api/debts/stats` | Thống kê nợ |

### Admin CRUD
| Method | URL | Mô tả |
|---|---|---|
| GET/POST | `/api/admin/tables` | Quản lý bàn |
| GET/POST/PUT/DELETE | `/api/admin/menu` | Quản lý menu |
| GET/POST/PUT/DELETE | `/api/admin/combos` | Quản lý combo |
| GET/POST/PUT/DELETE | `/api/admin/users` | Quản lý nhân viên |
| GET | `/api/admin/report` | Báo cáo admin |

### Settings
| Method | URL | Mô tả |
|---|---|---|
| POST | `/api/settings/shop` | Lưu thông tin cửa hàng |
| POST | `/api/settings/r2` | Lưu cấu hình Cloudflare R2 |

---

## 7. Data Models & MongoDB Collections

### Collection: `tables`
```json
{ "_id": ObjectId, "name": "Bàn 1", "status": "empty|playing|maintenance", "type": "standard|vip" }
```

### Collection: `sessions`
```json
{
  "_id": ObjectId, "table_id": ObjectId, "table_name": "Bàn 1",
  "start_time": ISODate, "end_time": ISODate,
  "type": "hourly|combo", "combo_id": ObjectId,
  "orders": [{"item_id": ObjectId, "name": "...", "qty": 1, "price": 50000}],
  "subtotal": 150000, "discount": 0, "total": 150000,
  "payment_method": "cash|transfer|debt",
  "staff_id": "...", "status": "active|ended"
}
```

### Collection: `menu_items`
```json
{ "_id": ObjectId, "name": "Nước ngọt", "price": 15000, "category": "drink", "stock": 50, "image_url": "..." }
```

### Collection: `combos`
```json
{ "_id": ObjectId, "name": "Combo 2h", "duration": 120, "price": 150000, "description": "..." }
```

### Collection: `retail_sales` (Mới)
```json
{
  "_id": ObjectId, "items": [...], "subtotal": 100000,
  "discount": 10000, "total": 90000,
  "payment_method": "cash|transfer|debt",
  "staff_id": "...", "debt_customer": "Nguyễn A", "debt_phone": "0909...",
  "created_at": ISODate
}
```

### Collection: `debts` (Mới)
```json
{
  "_id": ObjectId, "customer_name": "Nguyễn A", "phone": "0909...",
  "amount": 500000, "paid": 100000, "remaining": 400000,
  "status": "unpaid|partial|paid",
  "note": "...", "created_by": "staff_id",
  "created_at": ISODate, "updated_at": ISODate,
  "payments": [{"amount": 100000, "note": "...", "paid_at": ISODate}]
}
```

### Collection: `staff`
```json
{ "_id": ObjectId, "username": "nv01", "password_hash": "...", "full_name": "...", "role": "staff|admin", "commission_rate": 0.05 }
```

### Collection: `shifts`
```json
{ "_id": ObjectId, "staff_id": "...", "checkin_at": ISODate, "checkout_at": ISODate, "cash_start": 500000, "cash_end": 800000, "status": "active|ended" }
```

### Collection: `settings`
```json
{ "_id": ObjectId, "key": "shop_name", "value": "Bida Manager" }
```

---

## 8. JavaScript Architecture

### `main.js` — Shared Utilities
```javascript
// Toast notifications
Toast.ok('message')   // xanh lá
Toast.err('message')  // đỏ
Toast.warn('message') // vàng

// Overlay/Modal
openOverlay('overlay-id')
closeOverlay('overlay-id')

// API helpers (fetch wrapper, trả về JSON)
GET('/api/endpoint')
POST('/api/endpoint', { data })
PUT('/api/endpoint', { data })
DEL('/api/endpoint')

// Format helpers
fmtCurrency(50000)   // → "50.000 ₫"
fmtDuration(3600)    // → "1 giờ 0 phút"
```

### Tab System
- Staff tabs: `.tabs-list > .tab-btn[data-tab="..."]` → `.tab-content[id="tab-..."]`
- Admin tabs: `.admin-tabs-list > .admin-tab-btn[data-tab="..."]` với callback `window.onTabChange(tabId)`

### Polling Pattern
```javascript
// dashboard.js
setInterval(refreshDashboard, 2500)

// session.js
setInterval(tickSession, 1000)
```

---

## 9. Pattern Kết Nối Database

**Luôn dùng pattern này** (không dùng `.get_db()`):
```python
from database.connection import DatabaseConnection

class SomeModel:
    COLLECTION = 'collection_name'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]
```

---

## 10. JSON Serialization

`web/app.py` định nghĩa `BidaJSONProvider` kế thừa `DefaultJSONProvider`:
- Tự động serialize `ObjectId` → `str`
- Tự động serialize `datetime` → ISO 8601 string
- Đảm bảo MongoDB documents có thể trả về qua API JSON

---

## 11. Auth & Session

- Login tại `/login` — POST form `username` + `password`
- `AuthService.verify(username, password)` → staff document hoặc `None`
- Flask session lưu `session['user']` = `{ id, username, full_name, role, commission_rate }`
- Decorator `@login_required` bảo vệ tất cả page routes
- Admin-only pages kiểm tra `session['user']['role'] == 'admin'`
- Context processor inject `current_user` và `cfg_shop_name` vào tất cả templates

---

## 12. Chủ Đề Màu Sắc — Light Theme

Dự án dùng **light theme** (không phải dark):
- Nền trắng (`#ffffff`), chữ đen (`#171717`)
- Accent chính: tím (`#7c3aed`) và xanh dương (`#2563eb`)
- Gradient hai màu tím→xanh cho buttons, headers, heroes
- Border nhẹ (`#e5e5e5`), shadow tinh tế
- Các trang admin/login có nền gradient nhạt với animated blob decorations
- **Không dùng Tailwind** — tất cả CSS viết tay trong `glass.css`
