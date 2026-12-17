# Hướng dẫn thiết lập môi trường phát triển — Tâm An StoreWeb & Admin Console

Tài liệu hướng dẫn khởi chạy PostgreSQL 17 bằng Docker Compose, áp dụng migration từ `Store.Core`, và chạy 4 ứng dụng cục bộ (Storefront FE/BE + Admin Console FE/BE).

## 1. Yêu cầu công cụ

- [.NET 10 SDK](https://dotnet.microsoft.com/) (đã cài `dotnet-ef` global tool nếu tạo/áp dụng migration thủ công)
- [Node.js 22+](https://nodejs.org/) và `npm`
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (hoặc PostgreSQL 17 chạy cục bộ)

## 2. Khởi chạy toàn bộ hệ thống (PostgreSQL + Admin + Storefront) bằng Docker Compose

1. Tạo file biến môi trường cục bộ từ file mẫu:
   ```powershell
   Copy-Item infra/.env.example infra/.env
   ```
2. Mở `infra/.env` và đổi `POSTGRES_PASSWORD`, `ADMIN_SEED_PASSWORD` (và các cổng nếu cần).
3. Khởi chạy toàn bộ cụm **PostgreSQL 17 (`:5432`) + Adminer DB UI (`:8080`) + Storefront (`:5173` / `:5000`) + Admin (`:5174` / `:5001`)**:
   ```bash
   docker compose --env-file infra/.env -f infra/docker-compose.yml up -d --build
   ```
   > Khi khởi động bằng Docker Compose, cả `store-api` và `admin-api` đều dùng khóa tư vấn PostgreSQL (`pg_advisory_lock`) để tự động áp dụng EF Core migrations và seed dữ liệu mẫu an toàn, không xung đột và không nhân đôi dữ liệu.
   > Ảnh sản phẩm lưu cục bộ tại `storage/uploads/products/` (bind mount dùng chung giữa `admin-api` và `store-api`, phục vụ qua `/uploads/...`).
4. Nếu chỉ muốn chạy riêng **phần bán hàng (Storefront) + Database + Adminer**:
   ```bash
   docker compose --env-file infra/.env -f infra/docker-compose.yml up -d --build db db-ui store-api store-frontend
   ```
   - Giao diện bán hàng: `http://localhost:5173`
   - Storefront API: `http://localhost:5000`
   - Quản trị cơ sở dữ liệu trực quan (Adminer): `http://localhost:8080` (System: `PostgreSQL`, Server: `db`, Username/Password/Database theo `infra/.env`)
   - Tham khảo cấu trúc bảng & mẫu câu lệnh thêm dữ liệu: `infra/db/schema.sql` và `infra/db/add-data-template.sql`
5. Nếu chỉ muốn chạy riêng PostgreSQL:
   ```bash
   docker compose --env-file infra/.env -f infra/docker-compose.yml up -d db
   ```
6. Kiểm tra tất cả container khỏe mạnh (`healthy`):
   ```bash
   docker compose --env-file infra/.env -f infra/docker-compose.yml ps
   ```

## 3. Áp dụng Migration & Seed dữ liệu ban đầu

Toàn bộ EF Core migrations nằm tập trung trong `backend/Store.Core`:

```powershell
# Áp dụng migrations lên database taman
dotnet ef database update --project backend/Store.Core --startup-project backend/Store.Admin.Api

# Seed 12 SKU mẫu + tài khoản admin phát triển (chạy lại an toàn, không nhân đôi dữ liệu)
.\run-admin-be.bat --seed
```

> Cấu hình chuỗi kết nối bảo mật bằng User Secrets cho cả hai Backend nếu cần:
> ```powershell
> dotnet user-secrets --project backend/Store.Api set "ConnectionStrings:DefaultConnection" "Host=127.0.0.1;Port=5432;Database=taman;Username=taman_app;Password=<MAT_KHAU>"
> dotnet user-secrets --project backend/Store.Admin.Api set "ConnectionStrings:DefaultConnection" "Host=127.0.0.1;Port=5432;Database=taman;Username=taman_app;Password=<MAT_KHAU>"
> ```

## 4. Khởi chạy 4 ứng dụng local

Bạn có thể bấm đúp hoặc chạy bằng PowerShell 4 file ở thư mục gốc:

1. **Storefront Backend** (`http://localhost:5000`):
   ```powershell
   .\run-be.bat
   ```
   - Liveness: `GET http://localhost:5000/api/health/live`
   - Readiness: `GET http://localhost:5000/api/health/ready`
2. **Storefront Frontend** (`http://localhost:5173`, proxy `/api` → `:5000`):
   ```powershell
   .\run-fe.bat
   ```
3. **Admin Backend** (`http://localhost:5001`):
   ```powershell
   .\run-admin-be.bat
   ```
   - Liveness: `GET http://localhost:5001/api/health/live`
   - Readiness: `GET http://localhost:5001/api/health/ready`
4. **Admin Frontend** (`http://localhost:5174`, proxy `/api` → `:5001`):
   ```powershell
   .\run-admin-fe.bat
   ```

## 5. Sao lưu & phục hồi dữ liệu PostgreSQL

### Sao lưu (`pg_dump`)
```powershell
docker exec -t taman-postgres pg_dump -U taman_app -d taman --format=custom --file=/tmp/taman_backup.dump
docker cp taman-postgres:/tmp/taman_backup.dump ./taman_backup.dump
```

### Phục hồi sang database thử nghiệm (`pg_restore`)
```powershell
docker exec -t taman-postgres createdb -U taman_app taman_restore_test
docker cp ./taman_backup.dump taman-postgres:/tmp/taman_backup.dump
docker exec -t taman-postgres pg_restore -U taman_app -d taman_restore_test --clean --if-exists /tmp/taman_backup.dump
```
