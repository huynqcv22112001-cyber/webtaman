# Tâm An — StoreWeb & Admin Console

Hệ thống bán lẻ túi hút chân không, combo và bơm của cửa hàng **Tâm An**, tách độc lập 2 cổng (**Cửa hàng** và **Quản trị viên**) cả Frontend lẫn Backend, dùng chung thư viện lõi `Store.Core` và cơ sở dữ liệu PostgreSQL 17.

Tài liệu thiết kế chi tiết: [THIET-KE-STOREWEB-TAM-AN.md](doc/THIET-KE-STOREWEB-TAM-AN.md).

## Kiến trúc tổng quan & Bảng cổng chạy local

| Ứng dụng | Thư mục | Cổng local | Giao diện / Vai trò | File chạy nhanh |
|---|---|---|---|---|
| **Storefront FE** | `frontend/` | `http://localhost:5173` | Bán lẻ (nền ngà `#F7F8F3`, xanh lá `#184C3B`) | `run-fe.bat` |
| **Storefront BE** | `backend/Store.Api/` | `http://localhost:5000` | Catalog, Cart Quote, Orders, Tracking | `run-be.bat` |
| **Admin Console FE** | `admin-frontend/` | `http://localhost:5174` | Back-Office (sidebar tối `#0F172A`, nền `#F1F5F9`) | `run-admin-fe.bat` |
| **Admin Console BE** | `backend/Store.Admin.Api/` | `http://localhost:5001` | Cookie Auth, Dashboard, Orders, Products, Reports | `run-admin-be.bat` |
| **Shared Core** | `backend/Store.Core/` | — | Domain Entities/Rules, `StoreDbContext`, EF Migrations, Seeders | — |
| **PostgreSQL 17** | `infra/` | `127.0.0.1:5432` | Database `taman` (Docker Compose) | xem [DEV-SETUP.md](docs/DEV-SETUP.md) |

## Cấu trúc thư mục

- `frontend/` — Ứng dụng cửa hàng cho khách lẻ (`:5173`)
  - `src/app/` — Định tuyến, Header/Footer bán lẻ, trang 404
  - `src/features/{catalog,cart,checkout,tracking,content}/` — 7 màn hình luồng mua + 6 trang thông tin
  - `src/shared/` — Design tokens bán lẻ, UI kit, HTTP client, kiểu dữ liệu API
- `admin-frontend/` — Ứng dụng quản trị vận hành độc lập (`:5174`)
  - `src/app/` — Layout sidebar tối back-office (`ConsoleLayout`), định tuyến quản trị
  - `src/features/{auth,dashboard,orders,products,reports}/` — Đăng nhập split-screen, Tổng quan KPI, Quản lý & xử lý đơn, Quản lý sản phẩm/giá, Báo cáo
  - `src/shared/` — Design tokens back-office, UI kit bảng/KPI, HTTP client (cookie auth)
- `backend/` — Solution ASP.NET Core (.NET 10) [StoreWeb.sln](backend/StoreWeb.sln)
  - `Store.Core/` — Domain, quy tắc tính giá/quà/phí giao/trạng thái, `StoreDbContext`, Migrations, Seeders, GlobalExceptionHandler
  - `Store.Api/` — API cửa hàng (`:5000`)
  - `Store.Admin.Api/` — API quản trị (`:5001`, Cookie Auth + policy `AdminOnly`)
  - `Store.Api.Tests/` — Bộ test xUnit cho Domain, Storefront host, Admin host và kiểm tra tách biệt tuyến đường
- `infra/` — `docker-compose.yml` cho PostgreSQL 17 và `.env.example`
- `docs/` — Hướng dẫn khởi chạy và sao lưu/phục hồi ([DEV-SETUP.md](docs/DEV-SETUP.md))

## Lệnh nhanh

```powershell
# Chạy từng dịch vụ bằng file .bat
.\run-be.bat
.\run-fe.bat
.\run-admin-be.bat
.\run-admin-fe.bat

# Kiểm tra build & test toàn bộ
dotnet test backend/StoreWeb.sln
```
