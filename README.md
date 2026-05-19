# Bida Manager

Ứng dụng quản lý quán bida — Flask + pywebview, đóng gói thành file `.exe` Windows.

## Dev (chạy local)

```bash
pip install -r requirements.txt
cp .env.example .env   # rồi điền MONGO_URI, SECRET_KEY...
python run.py
```

Mặc định serve trên `http://127.0.0.1:5173` và mở cửa sổ pywebview.

## Build .exe thủ công

```bash
pip install pyinstaller
pyinstaller --clean --noconfirm BidaManager.spec
```

Kết quả: `dist/BidaManager.exe` (~20 MB, single file, bundle `.env` + templates + static + logo).

## Auto-release qua GitHub Actions

Trước khi tag, cần set 3 **Repository Secrets** (Settings → Secrets and variables → Actions):

| Secret | Bắt buộc | Mô tả |
| --- | --- | --- |
| `MONGO_URI` | ✅ | Connection string MongoDB |
| `DB_NAME` | ✅ | Tên DB (vd `bida_manager`) |
| `SECRET_KEY` | ✅ | Flask session secret (chuỗi ngẫu nhiên) |
| `R2_*` | Tùy chọn | Cloudflare R2 nếu dùng |

Sau đó:

```bash
# Bump version trong code
# vim version.py  → VERSION = "1.0.1"

git commit -am "bump v1.0.1"
git tag v1.0.1
git push --tags
```

Workflow `.github/workflows/release.yml` sẽ tự:
1. Verify tag khớp `VERSION` trong `version.py`
2. Build `BidaManager.exe`
3. Tạo release mới + upload exe

App đang chạy ở máy khách sẽ tự phát hiện bản mới ở lần khởi động kế (check `releases/latest`), download và restart không hỏi.

## Auto-update

`updater.py` chạy mỗi lần exe khởi động (chỉ khi `sys.frozen` = True):

1. GET `https://api.github.com/repos/Poxvnn/bidaapp/releases/latest`
2. So `tag_name` với `VERSION` hiện tại
3. Nếu mới hơn → download asset `BidaManager.exe` ra file `.new`
4. Spawn `_bida_update.bat` đợi PID hiện tại exit → thay file → relaunch
5. Process hiện tại tự `os._exit(0)` sau 0.5s
