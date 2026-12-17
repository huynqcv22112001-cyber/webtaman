using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Models;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Options;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Infrastructure.Shipping;
using Store.Core.Web;

namespace Store.Admin.Api.Features.Admin;

public sealed class AdminEndpoints : IEndpoint
{
    public const string AdminOnlyPolicy = "AdminOnly";

    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    private static readonly HashSet<string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"
    };

    private static readonly HashSet<string> AllowedImageContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"
    };

    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin")
            .WithTags("Admin")
            .RequireAuthorization(AdminOnlyPolicy);

        group.MapPost("/auth/login", HandleLoginAsync)
            .AllowAnonymous()
            .WithName("AdminLogin")
            .WithSummary("Authenticate an admin user and issue an HttpOnly session cookie.")
            .Produces<AdminProfileDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        group.MapPost("/auth/logout", (Delegate)HandleLogoutAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("AdminLogout")
            .WithSummary("Sign out the current admin user and clear the session cookie.")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapGet("/auth/me", HandleGetProfileAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("GetAdminProfile")
            .WithSummary("Get the currently authenticated admin user's profile.")
            .Produces<AdminProfileDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapGet("/dashboard/summary", HandleGetDashboardSummaryAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("GetAdminDashboardSummary")
            .WithSummary("Get operational KPIs for the admin dashboard (orders, pending transfers, catalog readiness, revenue).")
            .Produces<AdminDashboardSummaryDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapGet("/orders", HandleListOrdersAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("ListAdminOrders")
            .WithSummary("List retail orders with filtering and pagination for admin operations.")
            .Produces<AdminOrderListResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapGet("/orders/{id:guid}", HandleGetOrderByIdAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("GetAdminOrderById")
            .WithSummary("Get full order details, line items, status history, and shipments by order ID.")
            .Produces<AdminOrderDetailDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/orders/{id:guid}/status", HandleUpdateOrderStatusAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("UpdateAdminOrderStatus")
            .WithSummary("Transition an order's operational status and record an audit timeline entry.")
            .Produces<AdminOrderDetailDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPatch("/orders/{id:guid}/payment", HandleConfirmOrderPaymentAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("ConfirmAdminOrderPayment")
            .WithSummary("Update or confirm an order's payment status (e.g., VietQR transfer received or COD settled).")
            .Produces<AdminOrderDetailDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/orders/{id:guid}/shipments", HandleUpsertOrderShipmentAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("UpsertAdminOrderShipment")
            .WithSummary("Attach or update carrier and tracking number information for an order.")
            .Produces<AdminShipmentDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/orders/{id:guid}/package", HandleConfirmOrderPackageAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("ConfirmAdminOrderPackage")
            .WithSummary("Confirm warehouse packing weight and dimensions for an order ready to ship.")
            .Produces<AdminOrderDetailDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/orders/{id:guid}/waybill", HandleCreateNhanhWaybillAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("CreateAdminOrderWaybill")
            .WithSummary("Create or recover an active carrier waybill via Nhanh.vn with VietQR/COD rules and idempotency protection.")
            .Produces<CreateNhanhWaybillResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status502BadGateway);

        group.MapGet("/orders/{id:guid}/waybill/label", HandleGetWaybillLabelAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("GetAdminOrderWaybillLabel")
            .WithSummary("Get printable warehouse shipping label data for the order's active waybill.")
            .Produces<WaybillLabelDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/orders/{id:guid}/shipments/{shipmentId:guid}/cod-reconciliation", HandleUpdateCodReconciliationAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("UpdateAdminOrderCodReconciliation")
            .WithSummary("Advance COD reconciliation (carrier collected -> pending reconciliation -> bank settled, or return fees).")
            .Produces<AdminOrderDetailDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/products", HandleListProductsAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("ListAdminProducts")
            .WithSummary("List all catalog products (including out-of-stock, pending-price, and discontinued) for admin management.")
            .Produces<AdminProductListResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapGet("/products/{id:guid}", HandleGetProductByIdAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("GetAdminProductById")
            .WithSummary("Get full product details for editing in the admin catalog.")
            .Produces<AdminProductDetailDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/products", HandleCreateProductAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("CreateAdminProduct")
            .WithSummary("Create a new product in the catalog.")
            .Produces<AdminProductSummaryDto>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPut("/products/{id:guid}", HandleUpdateProductAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("UpdateAdminProduct")
            .WithSummary("Update an existing product's metadata, price, and sale status.")
            .Produces<AdminProductSummaryDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapDelete("/products/{id:guid}", HandleDeleteProductAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("DeleteAdminProduct")
            .WithSummary("Delete a product when not referenced by existing orders or combo recipes.")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPatch("/products/reorder", HandleReorderProductsAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("ReorderAdminProducts")
            .WithSummary("Update displayOrder for multiple products (e.g., ordering combos on the storefront) atomically.")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapPost("/products/{id:guid}/images", HandleUploadProductImageAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .DisableAntiforgery()
            .WithName("UploadAdminProductImage")
            .WithSummary("Upload a product image to local file storage and attach it to the product.")
            .Produces<AdminProductImageDto>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("/products/{id:guid}/images/url", HandleAddProductImageByUrlAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("AddAdminProductImageByUrl")
            .WithSummary("Attach an image URL to a product gallery.")
            .Produces<AdminProductImageDto>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/products/{id:guid}/images/{imageId:guid}", HandleUpdateProductImageAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("UpdateAdminProductImage")
            .WithSummary("Update altText and/or sortOrder of a product gallery image.")
            .Produces<IReadOnlyList<AdminProductImageDto>>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPatch("/products/{id:guid}/images/{imageId:guid}/primary", HandleSetPrimaryProductImageAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("SetPrimaryAdminProductImage")
            .WithSummary("Mark a product image as the primary thumbnail image.")
            .Produces<IReadOnlyList<AdminProductImageDto>>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/products/{id:guid}/images/{imageId:guid}", HandleDeleteProductImageAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("DeleteAdminProductImage")
            .WithSummary("Delete a product image record and remove its local storage file if applicable.")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/inventory", HandleListInventoryAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("ListAdminInventory")
            .WithSummary("List warehouse inventory stock levels, thresholds, and summary metrics for all SKUs.")
            .Produces<AdminInventoryListResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapPost("/inventory/{productId:guid}/adjust", HandleAdjustInventoryAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("AdjustAdminInventory")
            .WithSummary("Import, export, or adjust warehouse stock quantity for a physical SKU and record an audit movement.")
            .Produces<AdminInventoryItemDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapPost("/inventory/receipts", HandleCreateInventoryReceiptAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("CreateAdminInventoryReceipt")
            .WithSummary("Create a multi-line warehouse stock-in receipt importing multiple physical SKUs atomically.")
            .Produces<AdminInventoryReceiptResponse>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        group.MapGet("/inventory/movements", HandleListInventoryMovementsAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("ListAdminInventoryMovements")
            .WithSummary("List paginated warehouse stock movement audit history (imports, exports, adjustments, orders).")
            .Produces<AdminInventoryMovementListResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        group.MapGet("/reports/overview", HandleGetReportsOverviewAsync)
            .RequireAuthorization(AdminOnlyPolicy)
            .WithName("GetAdminReportsOverview")
            .WithSummary("Get revenue, order status breakdown, payment method split, and top SKUs for a date range.")
            .Produces<AdminReportsOverviewDto>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);
    }

    private static async Task<IResult> HandleLoginAsync(
        AdminLoginRequest request,
        StoreDbContext dbContext,
        IPasswordHasher<AdminUser> passwordHasher,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password))
        {
            throw new DomainException(
                errorCode: "INVALID_LOGIN_INPUT",
                title: "Thiếu thông tin đăng nhập",
                detail: "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var normalizedUsername = AdminUser.NormalizeUsername(request.Username);
        var adminUser = await dbContext.AdminUsers
            .FirstOrDefaultAsync(a => a.Username == normalizedUsername, cancellationToken);

        if (adminUser is null || !adminUser.IsActive)
        {
            throw new DomainException(
                errorCode: "INVALID_CREDENTIALS",
                title: "Sai thông tin đăng nhập",
                detail: "Tên đăng nhập hoặc mật khẩu không chính xác.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var verifyResult = passwordHasher.VerifyHashedPassword(adminUser, adminUser.PasswordHash, request.Password);
        if (verifyResult == PasswordVerificationResult.Failed)
        {
            throw new DomainException(
                errorCode: "INVALID_CREDENTIALS",
                title: "Sai thông tin đăng nhập",
                detail: "Tên đăng nhập hoặc mật khẩu không chính xác.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var utcNow = DateTimeOffset.UtcNow;
        if (verifyResult == PasswordVerificationResult.SuccessRehashNeeded)
        {
            adminUser.PasswordHash = passwordHasher.HashPassword(adminUser, request.Password);
        }

        adminUser.LastLoginAtUtc = utcNow;
        adminUser.UpdatedAtUtc = utcNow;
        await dbContext.SaveChangesAsync(cancellationToken);

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, adminUser.Id.ToString()),
            new(ClaimTypes.Name, adminUser.Username),
            new(ClaimTypes.Role, adminUser.Role),
            new("display_name", adminUser.DisplayName)
        };

        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        var principal = new ClaimsPrincipal(identity);

        await httpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            principal,
            new AuthenticationProperties { IsPersistent = true });

        return TypedResults.Ok(ToAdminProfileDto(adminUser));
    }

    private static async Task<IResult> HandleLogoutAsync(HttpContext httpContext)
    {
        await httpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> HandleGetProfileAsync(
        StoreDbContext dbContext,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        var userIdClaim = httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(userIdClaim, out var adminId))
        {
            await httpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            throw new DomainException(
                errorCode: "ADMIN_UNAUTHORIZED",
                title: "Phiên đăng nhập không hợp lệ",
                detail: "Vui lòng đăng nhập lại vào cổng quản trị.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var adminUser = await dbContext.AdminUsers
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == adminId && a.IsActive, cancellationToken);

        if (adminUser is null)
        {
            await httpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            throw new DomainException(
                errorCode: "ADMIN_UNAUTHORIZED",
                title: "Tài khoản không khả dụng",
                detail: "Tài khoản quản trị không tồn tại hoặc đã bị vô hiệu hóa.",
                statusCode: StatusCodes.Status401Unauthorized);
        }

        return TypedResults.Ok(ToAdminProfileDto(adminUser));
    }

    private static async Task<IResult> HandleGetDashboardSummaryAsync(
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var nowVietnam = DateTimeOffset.UtcNow.ToOffset(VietnamOffset);
        var todayStartUtc = new DateTimeOffset(nowVietnam.Year, nowVietnam.Month, nowVietnam.Day, 0, 0, 0, VietnamOffset)
            .ToUniversalTime();
        var monthStartUtc = new DateTimeOffset(nowVietnam.Year, nowVietnam.Month, 1, 0, 0, 0, VietnamOffset)
            .ToUniversalTime();

        var orderStats = await dbContext.Orders
            .AsNoTracking()
            .GroupBy(_ => 1)
            .Select(g => new
            {
                NewOrdersCount = g.Count(o => o.OperationalStatus == OrderOperationalStatus.New),
                PendingTransferCount = g.Count(o =>
                    o.PaymentStatus == PaymentStatus.PendingTransferConfirmation
                    && o.OperationalStatus != OrderOperationalStatus.Cancelled),
                PackingOrdersCount = g.Count(o => o.OperationalStatus == OrderOperationalStatus.Packing),
                TodayRevenueVnd = g.Sum(o =>
                    o.OperationalStatus != OrderOperationalStatus.Cancelled && o.CreatedAtUtc >= todayStartUtc
                        ? o.TotalVnd
                        : 0L),
                MonthRevenueVnd = g.Sum(o =>
                    o.OperationalStatus != OrderOperationalStatus.Cancelled && o.CreatedAtUtc >= monthStartUtc
                        ? o.TotalVnd
                        : 0L)
            })
            .FirstOrDefaultAsync(cancellationToken);

        var allProducts = await dbContext.Products
            .AsNoTracking()
            .Include(p => p.ComboComponents)
            .ToListAsync(cancellationToken);

        var catalogBySku = allProducts.ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);

        var outOfStockCount = 0;
        var pendingPriceCount = 0;
        var lowStockCount = 0;
        var totalPhysicalUnits = 0;

        foreach (var p in allProducts)
        {
            if (p.SaleStatus == ProductSaleStatus.PendingPrice || p.PriceVnd is null)
            {
                pendingPriceCount += 1;
            }

            var effectiveStock = InventoryStockCalculator.ComputeEffectiveStock(p, catalogBySku).AvailableStock;

            if (p.SaleStatus == ProductSaleStatus.OutOfStock
                || (p.SaleStatus == ProductSaleStatus.Available && effectiveStock <= 0))
            {
                outOfStockCount += 1;
            }

            if (p.Type != ProductType.Combo && p.SaleStatus != ProductSaleStatus.Discontinued)
            {
                totalPhysicalUnits += p.StockQuantity;
                if (p.StockQuantity > 0 && p.StockQuantity <= p.LowStockThreshold)
                {
                    lowStockCount += 1;
                }
            }
        }

        return TypedResults.Ok(new AdminDashboardSummaryDto(
            NewOrdersCount: orderStats?.NewOrdersCount ?? 0,
            PendingTransferCount: orderStats?.PendingTransferCount ?? 0,
            PackingOrdersCount: orderStats?.PackingOrdersCount ?? 0,
            OutOfStockProductsCount: outOfStockCount,
            PendingPriceProductsCount: pendingPriceCount,
            TodayRevenueVnd: orderStats?.TodayRevenueVnd ?? 0L,
            MonthRevenueVnd: orderStats?.MonthRevenueVnd ?? 0L,
            LowStockProductsCount: lowStockCount,
            TotalStockUnits: totalPhysicalUnits));
    }

    private static async Task<IResult> HandleListOrdersAsync(
        OrderOperationalStatus? status,
        PaymentStatus? paymentStatus,
        PaymentMethod? paymentMethod,
        string? search,
        int? page,
        int? pageSize,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var safePage = Math.Max(1, page ?? 1);
        var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);

        var query = dbContext.Orders.AsNoTracking();

        if (status.HasValue)
        {
            query = query.Where(o => o.OperationalStatus == status.Value);
        }

        if (paymentStatus.HasValue)
        {
            query = query.Where(o => o.PaymentStatus == paymentStatus.Value);
        }

        if (paymentMethod.HasValue)
        {
            query = query.Where(o => o.PaymentMethod == paymentMethod.Value);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = $"%{search.Trim()}%";
            if (dbContext.Database.IsNpgsql())
            {
                query = query.Where(o =>
                    EF.Functions.ILike(o.PublicOrderCode, pattern)
                    || EF.Functions.ILike(o.RecipientName, pattern)
                    || EF.Functions.ILike(o.RecipientPhone, pattern)
                    || o.Shipments.Any(s => EF.Functions.ILike(s.TrackingNumber, pattern)));
            }
            else
            {
                query = query.Where(o =>
                    EF.Functions.Like(o.PublicOrderCode, pattern)
                    || EF.Functions.Like(o.RecipientName, pattern)
                    || EF.Functions.Like(o.RecipientPhone, pattern)
                    || o.Shipments.Any(s => EF.Functions.Like(s.TrackingNumber, pattern)));
            }
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderByDescending(o => o.CreatedAtUtc)
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .Select(o => new AdminOrderSummaryDto(
                o.Id,
                o.PublicOrderCode,
                o.RecipientName,
                o.RecipientPhone,
                o.PaymentMethod,
                o.OperationalStatus,
                o.PaymentStatus,
                o.TotalVnd,
                o.Shipments
                    .OrderByDescending(s => s.IsActive)
                    .ThenByDescending(s => s.CreatedAtUtc)
                    .Select(s => s.TrackingNumber)
                    .FirstOrDefault(),
                o.CreatedAtUtc,
                o.Shipments
                    .OrderByDescending(s => s.IsActive)
                    .ThenByDescending(s => s.CreatedAtUtc)
                    .Select(s => (ShipmentDeliveryStatus?)s.DeliveryStatus)
                    .FirstOrDefault(),
                o.Shipments
                    .OrderByDescending(s => s.IsActive)
                    .ThenByDescending(s => s.CreatedAtUtc)
                    .Select(s => (CodReconciliationStatus?)s.CodReconciliationStatus)
                    .FirstOrDefault()))
            .ToListAsync(cancellationToken);

        return TypedResults.Ok(new AdminOrderListResponse(
            Items: items,
            TotalCount: totalCount,
            Page: safePage,
            PageSize: safePageSize));
    }

    private static async Task<IResult> HandleGetOrderByIdAsync(
        Guid id,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var order = await LoadOrderWithDetailsAsync(dbContext, id, asNoTracking: true, cancellationToken);
        if (order is null)
        {
            throw OrderNotFound(id);
        }

        return TypedResults.Ok(ToOrderDetailDto(order));
    }

    private static async Task<IResult> HandleUpdateOrderStatusAsync(
        Guid id,
        UpdateOrderStatusRequest request,
        StoreDbContext dbContext,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        var order = await LoadOrderWithDetailsAsync(dbContext, id, asNoTracking: false, cancellationToken);
        if (order is null)
        {
            throw OrderNotFound(id);
        }

        if (!OrderStatusTransitions.CanTransition(order.OperationalStatus, request.NextStatus))
        {
            throw new DomainException(
                errorCode: "INVALID_ORDER_STATUS_TRANSITION",
                title: "Không thể chuyển trạng thái đơn hàng",
                detail: $"Không thể chuyển đơn {order.PublicOrderCode} từ {order.OperationalStatus} sang {request.NextStatus}.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var note = NormalizeOptionalText(request.Note, 500, "Ghi chú trạng thái");
        var utcNow = DateTimeOffset.UtcNow;
        var actor = GetActorSource(httpContext.User);
        var previousStatus = order.OperationalStatus;

        order.OperationalStatus = request.NextStatus;
        order.UpdatedAtUtc = utcNow;

        // Restore exact physical warehouse stock when cancelling a previously active order.
        if (request.NextStatus == OrderOperationalStatus.Cancelled
            && previousStatus != OrderOperationalStatus.Cancelled
            && order.Items.Count > 0)
        {
            var recordedDeductions = await dbContext.InventoryMovements
                .AsNoTracking()
                .Where(m =>
                    m.ReferenceCode == order.PublicOrderCode
                    && m.MovementType == InventoryMovementType.OrderDeduction
                    && m.QuantityDelta < 0)
                .ToListAsync(cancellationToken);

            Dictionary<string, int> restoreByPhysicalSku;
            List<Product> trackedCatalog;

            if (recordedDeductions.Count > 0)
            {
                restoreByPhysicalSku = recordedDeductions
                    .GroupBy(m => m.ProductSku, StringComparer.OrdinalIgnoreCase)
                    .ToDictionary(g => g.Key, g => g.Sum(x => -x.QuantityDelta), StringComparer.OrdinalIgnoreCase);

                var skusUpper = restoreByPhysicalSku.Keys.Select(s => s.ToUpperInvariant()).ToArray();
                trackedCatalog = await dbContext.Products
                    .Where(p => skusUpper.Contains(p.Sku.ToUpper()))
                    .ToListAsync(cancellationToken);
            }
            else
            {
                trackedCatalog = await dbContext.Products
                    .Include(p => p.ComboComponents)
                    .ToListAsync(cancellationToken);
                var catalogBySku = trackedCatalog.ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);

                var orderLinePairs = order.Items
                    .Where(i => catalogBySku.ContainsKey(i.ProductSku))
                    .Select(i => (catalogBySku[i.ProductSku], i.Quantity, i.LineType))
                    .ToList();

                var expanded = InventoryStockCalculator.ExpandPhysicalDemand(orderLinePairs, catalogBySku);
                restoreByPhysicalSku = expanded.ToDictionary(
                    kvp => kvp.Key,
                    kvp => kvp.Value.TotalRequiredQuantity,
                    StringComparer.OrdinalIgnoreCase);
            }

            foreach (var product in trackedCatalog)
            {
                if (product.Type == ProductType.Combo)
                {
                    continue;
                }

                if (!restoreByPhysicalSku.TryGetValue(product.Sku, out var restoreQty) || restoreQty <= 0)
                {
                    continue;
                }

                var stockBefore = product.StockQuantity;
                product.StockQuantity = stockBefore + restoreQty;
                if (product.SaleStatus == ProductSaleStatus.OutOfStock
                    && product.PriceVnd is > 0
                    && product.StockQuantity > 0)
                {
                    product.SaleStatus = ProductSaleStatus.Available;
                }
                product.UpdatedAtUtc = utcNow;

                dbContext.InventoryMovements.Add(new InventoryMovement
                {
                    Id = Guid.NewGuid(),
                    ProductId = product.Id,
                    ProductSku = product.Sku,
                    MovementType = InventoryMovementType.OrderCancellationRestore,
                    QuantityDelta = restoreQty,
                    StockBefore = stockBefore,
                    StockAfter = product.StockQuantity,
                    ReferenceCode = order.PublicOrderCode,
                    Note = $"Hoàn kho linh kiện do hủy đơn {order.PublicOrderCode}",
                    CreatedBySource = actor,
                    CreatedAtUtc = utcNow
                });
            }
        }

        var historyEntry = new OrderStatusHistory
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            Status = request.NextStatus,
            RecordedAtUtc = utcNow,
            UpdatedBySource = actor,
            Note = note
        };

        dbContext.OrderStatusHistories.Add(historyEntry);
        order.StatusHistory.Add(historyEntry);

        await dbContext.SaveChangesAsync(cancellationToken);

        return TypedResults.Ok(ToOrderDetailDto(order));
    }

    private static async Task<IResult> HandleConfirmOrderPaymentAsync(
        Guid id,
        ConfirmOrderPaymentRequest request,
        StoreDbContext dbContext,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        var order = await LoadOrderWithDetailsAsync(dbContext, id, asNoTracking: false, cancellationToken);
        if (order is null)
        {
            throw OrderNotFound(id);
        }

        if (order.OperationalStatus == OrderOperationalStatus.Cancelled
            && request.NextPaymentStatus == PaymentStatus.Paid)
        {
            throw new DomainException(
                errorCode: "ORDER_CANCELLED",
                title: "Đơn hàng đã hủy",
                detail: $"Không thể xác nhận đã thanh toán cho đơn {order.PublicOrderCode} đã bị hủy.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var note = NormalizeOptionalText(request.Note, 420, "Ghi chú đối soát");
        var utcNow = DateTimeOffset.UtcNow;
        var actor = GetActorSource(httpContext.User);
        var previousPaymentStatus = order.PaymentStatus;

        order.PaymentStatus = request.NextPaymentStatus;
        if (request.NextPaymentStatus == PaymentStatus.Paid)
        {
            order.PaidAmountVnd = Math.Max(order.PaidAmountVnd, order.TotalVnd);
            order.PaymentConfirmedAtUtc ??= utcNow;
        }
        else if (request.NextPaymentStatus == PaymentStatus.PendingTransferConfirmation
                 && order.PaidAmountVnd >= order.TotalVnd)
        {
            order.PaidAmountVnd = 0;
            order.PaymentConfirmedAtUtc = null;
        }
        order.UpdatedAtUtc = utcNow;

        if (previousPaymentStatus != request.NextPaymentStatus || !string.IsNullOrWhiteSpace(note))
        {
            var auditNote = string.IsNullOrWhiteSpace(note)
                ? $"Đối soát thanh toán: {previousPaymentStatus} → {request.NextPaymentStatus}"
                : $"Đối soát thanh toán ({request.NextPaymentStatus}): {note}";

            var historyEntry = new OrderStatusHistory
            {
                Id = Guid.NewGuid(),
                OrderId = order.Id,
                Status = order.OperationalStatus,
                RecordedAtUtc = utcNow,
                UpdatedBySource = actor,
                Note = auditNote.Length <= 500 ? auditNote : auditNote[..500]
            };

            dbContext.OrderStatusHistories.Add(historyEntry);
            order.StatusHistory.Add(historyEntry);
        }

        await dbContext.SaveChangesAsync(cancellationToken);

        return TypedResults.Ok(ToOrderDetailDto(order));
    }

    private static async Task<IResult> HandleUpsertOrderShipmentAsync(
        Guid id,
        UpsertShipmentRequest request,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var carrierName = NormalizeRequiredText(request.CarrierName, 120, "Đơn vị vận chuyển");
        var trackingNumber = NormalizeRequiredText(request.TrackingNumber, 120, "Mã vận đơn");

        var order = await dbContext.Orders
            .Include(o => o.Shipments)
            .FirstOrDefaultAsync(o => o.Id == id, cancellationToken);

        if (order is null)
        {
            throw OrderNotFound(id);
        }

        var utcNow = DateTimeOffset.UtcNow;
        var codAmountVnd = order.PaymentMethod == PaymentMethod.VietQr
            ? 0L
            : Math.Max(0L, order.TotalVnd - order.PaidAmountVnd);
        var existingShipment = order.Shipments.FirstOrDefault(s =>
            string.Equals(s.TrackingNumber, trackingNumber, StringComparison.OrdinalIgnoreCase))
            ?? order.Shipments.FirstOrDefault(s => s.IsActive);

        if (existingShipment is not null)
        {
            existingShipment.CarrierName = carrierName;
            existingShipment.TrackingNumber = trackingNumber;
            existingShipment.CodAmountVnd = codAmountVnd;
            existingShipment.IsActive = true;
            existingShipment.UpdatedAtUtc = utcNow;
        }
        else
        {
            existingShipment = new Shipment
            {
                Id = Guid.NewGuid(),
                OrderId = order.Id,
                CarrierName = carrierName,
                TrackingNumber = trackingNumber,
                ExternalOrderId = ShippingAndPaymentFlowRules.BuildExternalOrderId(order.PublicOrderCode),
                IsActive = true,
                WeightGrams = order.PackageWeightGrams ?? 0,
                LengthCm = order.PackageLengthCm ?? 0,
                WidthCm = order.PackageWidthCm ?? 0,
                HeightCm = order.PackageHeightCm ?? 0,
                CodAmountVnd = codAmountVnd,
                DeliveryStatus = ShipmentDeliveryStatus.WaybillCreated,
                CarrierStatusCode = "WaybillCreated",
                CarrierStatusLabel = "Đã tạo vận đơn",
                CarrierUpdatedAtUtc = utcNow,
                CodReconciliationStatus = codAmountVnd > 0
                    ? CodReconciliationStatus.PendingCollection
                    : CodReconciliationStatus.NotApplicable,
                ReconciliationSource = codAmountVnd > 0
                    ? ReconciliationSource.NhanhVn
                    : ReconciliationSource.None,
                CreatedAtUtc = utcNow,
                UpdatedAtUtc = utcNow
            };
            dbContext.Shipments.Add(existingShipment);
            order.Shipments.Add(existingShipment);
        }

        order.UpdatedAtUtc = utcNow;
        await dbContext.SaveChangesAsync(cancellationToken);

        return TypedResults.Ok(ToAdminShipmentDto(existingShipment));
    }

    private static async Task<IResult> HandleConfirmOrderPackageAsync(
        Guid id,
        ConfirmOrderPackageRequest request,
        StoreDbContext dbContext,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        ShippingAndPaymentFlowRules.ValidatePackageMeasurements(
            request.WeightGrams,
            request.LengthCm,
            request.WidthCm,
            request.HeightCm);

        var order = await LoadOrderWithDetailsAsync(dbContext, id, asNoTracking: false, cancellationToken);
        if (order is null)
        {
            throw OrderNotFound(id);
        }

        ShippingAndPaymentFlowRules.EnsureReadyForPacking(order);

        var utcNow = DateTimeOffset.UtcNow;
        var actor = GetActorSource(httpContext.User);
        var extraNote = NormalizeOptionalText(request.Note, 250, "Ghi chú đóng gói");

        order.PackageWeightGrams = request.WeightGrams;
        order.PackageLengthCm = request.LengthCm;
        order.PackageWidthCm = request.WidthCm;
        order.PackageHeightCm = request.HeightCm;
        order.PackageConfirmedAtUtc = utcNow;

        if (order.OperationalStatus == OrderOperationalStatus.Confirmed)
        {
            order.OperationalStatus = OrderOperationalStatus.Packing;
        }

        var noteText = $"Kho đóng gói & xác nhận kiện: {request.WeightGrams:N0}g · {request.LengthCm}×{request.WidthCm}×{request.HeightCm} cm.";
        if (!string.IsNullOrWhiteSpace(extraNote))
        {
            noteText = $"{noteText} {extraNote}";
        }

        var historyEntry = new OrderStatusHistory
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            Status = order.OperationalStatus,
            RecordedAtUtc = utcNow,
            UpdatedBySource = actor,
            Note = noteText.Length <= 500 ? noteText : noteText[..500]
        };

        dbContext.OrderStatusHistories.Add(historyEntry);
        order.StatusHistory.Add(historyEntry);
        order.UpdatedAtUtc = utcNow;

        await dbContext.SaveChangesAsync(cancellationToken);

        return TypedResults.Ok(ToOrderDetailDto(order));
    }

    private static async Task<IResult> HandleCreateNhanhWaybillAsync(
        Guid id,
        CreateNhanhWaybillRequest request,
        INhanhWaybillOrchestrator orchestrator,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        var actor = GetActorSource(httpContext.User);
        var outcome = await orchestrator.CreateOrRecoverWaybillAsync(
            orderId: id,
            input: new CreateWaybillOptionsInput(
                CarrierId: request.CarrierId,
                CarrierName: request.CarrierName,
                CarrierServiceId: request.CarrierServiceId,
                CarrierServiceName: request.CarrierServiceName,
                WeightGrams: request.WeightGrams,
                LengthCm: request.LengthCm,
                WidthCm: request.WidthCm,
                HeightCm: request.HeightCm,
                ReconciliationSource: request.ReconciliationSource,
                IdempotencyKey: request.IdempotencyKey,
                Note: request.Note),
            actorSource: actor,
            cancellationToken: cancellationToken);

        return TypedResults.Ok(new CreateNhanhWaybillResponse(
            Order: ToOrderDetailDto(outcome.Order),
            Shipment: ToAdminShipmentDto(outcome.Shipment),
            Label: ToWaybillLabelDto(outcome.Order, outcome.Shipment),
            IsIdempotentReplay: outcome.IsIdempotentReplay,
            RecoveredFromNhanhLookup: outcome.RecoveredFromNhanhLookup,
            IsSimulated: outcome.IsSimulated));
    }

    private static async Task<IResult> HandleGetWaybillLabelAsync(
        Guid id,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var order = await LoadOrderWithDetailsAsync(dbContext, id, asNoTracking: true, cancellationToken);
        if (order is null)
        {
            throw OrderNotFound(id);
        }

        var activeShipment = order.Shipments
            .OrderByDescending(s => s.IsActive)
            .ThenByDescending(s => s.CreatedAtUtc)
            .FirstOrDefault(s => s.IsActive);

        if (activeShipment is null)
        {
            throw new DomainException(
                errorCode: "WAYBILL_NOT_CREATED",
                title: "Đơn hàng chưa có mã vận đơn hiệu lực",
                detail: $"Đơn {order.PublicOrderCode} chưa có mã vận đơn để in tem kho.",
                statusCode: StatusCodes.Status404NotFound);
        }

        return TypedResults.Ok(ToWaybillLabelDto(order, activeShipment));
    }

    private static async Task<IResult> HandleUpdateCodReconciliationAsync(
        Guid id,
        Guid shipmentId,
        UpdateCodReconciliationRequest request,
        StoreDbContext dbContext,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        var order = await LoadOrderWithDetailsAsync(dbContext, id, asNoTracking: false, cancellationToken);
        if (order is null)
        {
            throw OrderNotFound(id);
        }

        var shipment = order.Shipments.FirstOrDefault(s => s.Id == shipmentId);
        if (shipment is null)
        {
            throw new DomainException(
                errorCode: "SHIPMENT_NOT_FOUND",
                title: "Không tìm thấy vận đơn",
                detail: $"Không tìm thấy vận đơn '{shipmentId}' trong đơn {order.PublicOrderCode}.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var utcNow = DateTimeOffset.UtcNow;
        var actor = GetActorSource(httpContext.User);
        var historyEntry = ShipmentLifecycleUpdater.ApplyCodReconciliationUpdate(
            order: order,
            shipment: shipment,
            input: new CodReconciliationUpdateInput(
                NextStage: request.NextStage,
                CodCollectedAmountVnd: request.CodCollectedAmountVnd,
                CarrierShippingFeeVnd: request.CarrierShippingFeeVnd,
                CarrierCodFeeVnd: request.CarrierCodFeeVnd,
                ReturnFeeVnd: request.ReturnFeeVnd,
                ReconciliationSource: request.ReconciliationSource,
                BankStatementReference: request.BankStatementReference,
                Note: request.Note),
            actorSource: actor,
            utcNow: utcNow);

        dbContext.OrderStatusHistories.Add(historyEntry);
        order.StatusHistory.Add(historyEntry);

        await dbContext.SaveChangesAsync(cancellationToken);

        return TypedResults.Ok(ToOrderDetailDto(order));
    }

    private static async Task<IResult> HandleListProductsAsync(
        ProductType? type,
        ProductSaleStatus? saleStatus,
        string? search,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var allProducts = await dbContext.Products
            .AsNoTracking()
            .AsSplitQuery()
            .Include(p => p.Images)
            .Include(p => p.ComboComponents)
            .OrderBy(p => p.DisplayOrder)
            .ThenBy(p => p.Name)
            .ToListAsync(cancellationToken);

        var catalogBySku = allProducts.ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);

        IEnumerable<Product> filtered = allProducts;

        if (type.HasValue)
        {
            filtered = filtered.Where(p => p.Type == type.Value);
        }

        if (saleStatus.HasValue)
        {
            filtered = filtered.Where(p => p.SaleStatus == saleStatus.Value);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var keyword = search.Trim();
            filtered = filtered.Where(p =>
                p.Sku.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                || p.Name.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                || p.Slug.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                || (p.DimensionsLabel != null && p.DimensionsLabel.Contains(keyword, StringComparison.OrdinalIgnoreCase)));
        }

        var items = filtered
            .Select(p => ToProductSummaryDto(p, catalogBySku))
            .ToList();

        return TypedResults.Ok(new AdminProductListResponse(
            Items: items,
            TotalCount: items.Count));
    }

    private static async Task<IResult> HandleGetProductByIdAsync(
        Guid id,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.Products
            .AsNoTracking()
            .AsSplitQuery()
            .Include(p => p.Images)
            .Include(p => p.ComboComponents)
                .ThenInclude(c => c.ComponentProduct)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

        if (product is null)
        {
            throw ProductNotFound(id);
        }

        var catalogBySku = product.ComboComponents
            .Where(c => c.ComponentProduct is not null)
            .ToDictionary(c => c.ComponentSku, c => c.ComponentProduct, StringComparer.OrdinalIgnoreCase);
        catalogBySku[product.Sku] = product;

        return TypedResults.Ok(ToProductDetailDto(product, catalogBySku));
    }

    private static async Task<IResult> HandleCreateProductAsync(
        UpsertAdminProductRequest request,
        StoreDbContext dbContext,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        var validated = ValidateAndNormalizeProduct(request);

        var skuExists = await dbContext.Products
            .AsNoTracking()
            .AnyAsync(p => p.Sku.ToUpper() == validated.Sku, cancellationToken);
        if (skuExists)
        {
            throw new DomainException(
                errorCode: "PRODUCT_SKU_CONFLICT",
                title: "Trùng mã SKU",
                detail: $"Mã SKU '{validated.Sku}' đã tồn tại trong danh mục.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var slugExists = await dbContext.Products
            .AsNoTracking()
            .AnyAsync(p => p.Slug.ToLower() == validated.Slug, cancellationToken);
        if (slugExists)
        {
            throw new DomainException(
                errorCode: "PRODUCT_SLUG_CONFLICT",
                title: "Trùng đường dẫn Slug",
                detail: $"Slug '{validated.Slug}' đã được sử dụng bởi một sản phẩm khác.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var resolvedComboItems = validated.Type == ProductType.Combo && request.ComboComponents is not null
            ? await ResolveValidatedComboComponentsAsync(validated.Sku, request.ComboComponents, dbContext, cancellationToken)
            : null;

        var utcNow = DateTimeOffset.UtcNow;
        var initialStock = validated.Type == ProductType.Combo ? 0 : (validated.StockQuantity ?? 0);
        var lowStockThreshold = validated.LowStockThreshold ?? (validated.Type == ProductType.Combo ? 5 : 10);

        var product = new Product
        {
            Id = Guid.NewGuid(),
            Sku = validated.Sku,
            Slug = validated.Slug,
            Name = validated.Name,
            Type = validated.Type,
            UsageNeeds = validated.UsageNeeds,
            DimensionsLabel = validated.DimensionsLabel,
            ShortDescription = validated.ShortDescription,
            Description = validated.Description,
            UsageGuide = validated.UsageGuide,
            WarrantyInfo = validated.WarrantyInfo,
            SuitableItemsJson = CmsJson.Serialize(validated.SuitableItems),
            DetailTabsJson = CmsJson.Serialize(validated.DetailTabs),
            PriceVnd = validated.PriceVnd,
            IsSamplePrice = validated.IsSamplePrice,
            SaleStatus = validated.SaleStatus,
            StockQuantity = initialStock,
            LowStockThreshold = lowStockThreshold,
            DisplayOrder = validated.DisplayOrder,
            CreatedAtUtc = utcNow,
            UpdatedAtUtc = utcNow
        };

        dbContext.Products.Add(product);

        if (validated.Type != ProductType.Combo && initialStock > 0)
        {
            dbContext.InventoryMovements.Add(new InventoryMovement
            {
                Id = Guid.NewGuid(),
                ProductId = product.Id,
                ProductSku = product.Sku,
                MovementType = InventoryMovementType.Import,
                QuantityDelta = initialStock,
                StockBefore = 0,
                StockAfter = initialStock,
                ReferenceCode = "CREATE-SKU",
                Note = "Tồn kho khởi tạo khi thêm SKU mới",
                CreatedBySource = GetActorSource(httpContext.User),
                CreatedAtUtc = utcNow
            });
        }

        if (resolvedComboItems is { Count: > 0 })
        {
            for (var index = 0; index < resolvedComboItems.Count; index++)
            {
                var item = resolvedComboItems[index];
                var comboItem = new ComboItem
                {
                    ComboSku = product.Sku,
                    ComponentSku = item.ComponentSku,
                    Quantity = item.Quantity,
                    SortOrder = index + 1
                };
                dbContext.ComboItems.Add(comboItem);
                product.ComboComponents.Add(comboItem);
            }
        }

        await dbContext.SaveChangesAsync(cancellationToken);

        IReadOnlyDictionary<string, Product>? catalogBySku = null;
        if (product.Type == ProductType.Combo)
        {
            var componentSkus = product.ComboComponents.Select(c => c.ComponentSku).ToArray();
            var components = await dbContext.Products
                .AsNoTracking()
                .Where(p => componentSkus.Contains(p.Sku))
                .ToListAsync(cancellationToken);
            catalogBySku = components.ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);
        }

        return TypedResults.Created(
            $"/api/admin/products/{product.Id}",
            ToProductSummaryDto(product, catalogBySku));
    }

    private static async Task<IResult> HandleUpdateProductAsync(
        Guid id,
        UpsertAdminProductRequest request,
        StoreDbContext dbContext,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.Products
            .Include(p => p.Images)
            .Include(p => p.ComboComponents)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

        if (product is null)
        {
            throw ProductNotFound(id);
        }

        var validated = ValidateAndNormalizeProduct(request);

        if (!string.Equals(product.Sku, validated.Sku, StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainException(
                errorCode: "PRODUCT_SKU_IMMUTABLE",
                title: "Không thể đổi mã SKU",
                detail: $"Mã SKU '{product.Sku}' là khóa định danh của sản phẩm và không thể thay đổi sau khi tạo.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var slugExists = await dbContext.Products
            .AsNoTracking()
            .AnyAsync(p => p.Id != id && p.Slug.ToLower() == validated.Slug, cancellationToken);
        if (slugExists)
        {
            throw new DomainException(
                errorCode: "PRODUCT_SLUG_CONFLICT",
                title: "Trùng đường dẫn Slug",
                detail: $"Slug '{validated.Slug}' đã được sử dụng bởi một sản phẩm khác.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var resolvedComboItems = validated.Type == ProductType.Combo && request.ComboComponents is not null
            ? await ResolveValidatedComboComponentsAsync(product.Sku, request.ComboComponents, dbContext, cancellationToken)
            : null;

        var utcNow = DateTimeOffset.UtcNow;
        var previousStock = product.StockQuantity;

        product.Slug = validated.Slug;
        product.Name = validated.Name;
        product.Type = validated.Type;
        product.UsageNeeds = validated.UsageNeeds;
        product.DimensionsLabel = validated.DimensionsLabel;
        product.ShortDescription = validated.ShortDescription;
        product.Description = validated.Description;
        product.UsageGuide = validated.UsageGuide;
        product.WarrantyInfo = validated.WarrantyInfo;
        if (request.SuitableItems is not null)
        {
            product.SuitableItemsJson = CmsJson.Serialize(validated.SuitableItems);
        }
        if (request.DetailTabs is not null)
        {
            product.DetailTabsJson = CmsJson.Serialize(validated.DetailTabs);
        }
        product.PriceVnd = validated.PriceVnd;
        product.IsSamplePrice = validated.IsSamplePrice;
        product.SaleStatus = validated.SaleStatus;
        product.DisplayOrder = validated.DisplayOrder;
        if (validated.LowStockThreshold.HasValue)
        {
            product.LowStockThreshold = validated.LowStockThreshold.Value;
        }
        if (validated.Type == ProductType.Combo)
        {
            // Combo stock is derived dynamically from physical components.
            product.StockQuantity = 0;
        }
        else if (validated.StockQuantity.HasValue && validated.StockQuantity.Value != previousStock)
        {
            product.StockQuantity = validated.StockQuantity.Value;
            dbContext.InventoryMovements.Add(new InventoryMovement
            {
                Id = Guid.NewGuid(),
                ProductId = product.Id,
                ProductSku = product.Sku,
                MovementType = InventoryMovementType.Adjustment,
                QuantityDelta = product.StockQuantity - previousStock,
                StockBefore = previousStock,
                StockAfter = product.StockQuantity,
                ReferenceCode = "PRODUCT-EDIT",
                Note = "Điều chỉnh tồn kho từ trang cập nhật sản phẩm",
                CreatedBySource = GetActorSource(httpContext.User),
                CreatedAtUtc = utcNow
            });
        }
        product.UpdatedAtUtc = utcNow;

        if (validated.Type != ProductType.Combo)
        {
            if (product.ComboComponents.Count > 0)
            {
                dbContext.ComboItems.RemoveRange(product.ComboComponents);
                product.ComboComponents.Clear();
            }
        }
        else if (resolvedComboItems is not null)
        {
            var existingByComponentSku = product.ComboComponents
                .ToDictionary(c => c.ComponentSku, StringComparer.OrdinalIgnoreCase);
            var incomingSkuSet = resolvedComboItems
                .Select(c => c.ComponentSku)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var toRemove = product.ComboComponents
                .Where(c => !incomingSkuSet.Contains(c.ComponentSku))
                .ToList();
            if (toRemove.Count > 0)
            {
                dbContext.ComboItems.RemoveRange(toRemove);
                foreach (var item in toRemove)
                {
                    product.ComboComponents.Remove(item);
                }
            }

            for (var index = 0; index < resolvedComboItems.Count; index++)
            {
                var incoming = resolvedComboItems[index];
                if (existingByComponentSku.TryGetValue(incoming.ComponentSku, out var existing))
                {
                    existing.Quantity = incoming.Quantity;
                    existing.SortOrder = index + 1;
                }
                else
                {
                    var createdItem = new ComboItem
                    {
                        ComboSku = product.Sku,
                        ComponentSku = incoming.ComponentSku,
                        Quantity = incoming.Quantity,
                        SortOrder = index + 1
                    };
                    dbContext.ComboItems.Add(createdItem);
                    product.ComboComponents.Add(createdItem);
                }
            }
        }

        await dbContext.SaveChangesAsync(cancellationToken);

        IReadOnlyDictionary<string, Product>? catalogBySku = null;
        if (product.Type == ProductType.Combo)
        {
            var componentSkus = product.ComboComponents.Select(c => c.ComponentSku).ToArray();
            var components = await dbContext.Products
                .AsNoTracking()
                .Where(p => componentSkus.Contains(p.Sku))
                .ToListAsync(cancellationToken);
            catalogBySku = components.ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);
        }

        return TypedResults.Ok(ToProductSummaryDto(product, catalogBySku));
    }

    private static async Task<IResult> HandleDeleteProductAsync(
        Guid id,
        StoreDbContext dbContext,
        IHostEnvironment hostEnvironment,
        IOptions<LocalStorageOptions> storageOptions,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.Products
            .Include(p => p.Images)
            .Include(p => p.ComboComponents)
            .Include(p => p.UsedInCombos)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

        if (product is null)
        {
            throw ProductNotFound(id);
        }

        if (product.UsedInCombos.Count > 0)
        {
            throw new DomainException(
                errorCode: "PRODUCT_USED_IN_COMBO",
                title: "Không thể xóa sản phẩm đang nằm trong combo",
                detail: $"SKU '{product.Sku}' đang là thành phần của ít nhất một combo. Hãy gỡ khỏi combo trước hoặc chuyển trạng thái Ngừng kinh doanh.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var usedInOrders = await dbContext.OrderItems
            .AsNoTracking()
            .AnyAsync(i => i.ProductSku == product.Sku, cancellationToken);
        if (usedInOrders)
        {
            throw new DomainException(
                errorCode: "PRODUCT_USED_IN_ORDERS",
                title: "Không thể xóa sản phẩm đã có đơn hàng",
                detail: $"SKU '{product.Sku}' đã phát sinh trong lịch sử đơn hàng. Hãy chuyển sang trạng thái Ngừng kinh doanh (Discontinued) để ẩn khỏi cửa hàng.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var imageUrls = product.Images.Select(i => i.ImageUrl).ToList();
        if (product.ComboComponents.Count > 0)
        {
            dbContext.ComboItems.RemoveRange(product.ComboComponents);
        }
        dbContext.Products.Remove(product);
        await dbContext.SaveChangesAsync(cancellationToken);

        foreach (var imageUrl in imageUrls)
        {
            TryDeleteLocalUploadFile(imageUrl, hostEnvironment, storageOptions.Value);
        }

        return TypedResults.NoContent();
    }

    private static async Task<IResult> HandleReorderProductsAsync(
        ReorderProductsRequest request,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        if (request?.Items is null || request.Items.Count == 0)
        {
            throw new DomainException(
                errorCode: "INVALID_REORDER_INPUT",
                title: "Thiếu danh sách sắp xếp",
                detail: "Vui lòng cung cấp ít nhất một sản phẩm để cập nhật thứ tự hiển thị.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var orderById = new Dictionary<Guid, int>();
        foreach (var item in request.Items)
        {
            orderById[item.Id] = item.DisplayOrder;
        }

        var ids = orderById.Keys.ToArray();
        var products = await dbContext.Products
            .Where(p => ids.Contains(p.Id))
            .ToListAsync(cancellationToken);

        var utcNow = DateTimeOffset.UtcNow;
        foreach (var product in products)
        {
            if (orderById.TryGetValue(product.Id, out var nextOrder) && product.DisplayOrder != nextOrder)
            {
                product.DisplayOrder = nextOrder;
                product.UpdatedAtUtc = utcNow;
            }
        }

        await dbContext.SaveChangesAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<IResult> HandleAddProductImageByUrlAsync(
        Guid id,
        AddProductImageByUrlRequest request,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.Products
            .Include(p => p.Images)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

        if (product is null)
        {
            throw ProductNotFound(id);
        }

        var imageUrl = NormalizeRequiredText(request.ImageUrl, 512, "Đường dẫn ảnh");
        if (!imageUrl.StartsWith("/", StringComparison.Ordinal)
            && !imageUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
            && !imageUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
        {
            throw new DomainException(
                errorCode: "INVALID_IMAGE_URL",
                title: "Đường dẫn ảnh không hợp lệ",
                detail: "Đường dẫn ảnh phải bắt đầu bằng '/', 'https://' hoặc 'http://'.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var resolvedAltText = NormalizeOptionalText(request.AltText, 256, "Mô tả ảnh")
            ?? (product.Name.Length <= 256 ? product.Name : product.Name[..256]);

        var hasExistingPrimary = product.Images.Any(i => i.IsPrimary);
        var shouldBePrimary = request.IsPrimary || !hasExistingPrimary;

        if (shouldBePrimary)
        {
            foreach (var existing in product.Images)
            {
                existing.IsPrimary = false;
            }
        }

        var nextSortOrder = product.Images.Count > 0
            ? product.Images.Max(i => i.SortOrder) + 1
            : 1;

        var image = new ProductImage
        {
            Id = Guid.NewGuid(),
            ProductId = product.Id,
            ImageUrl = imageUrl,
            AltText = resolvedAltText,
            SortOrder = nextSortOrder,
            IsPrimary = shouldBePrimary
        };

        dbContext.ProductImages.Add(image);
        product.UpdatedAtUtc = DateTimeOffset.UtcNow;
        await dbContext.SaveChangesAsync(cancellationToken);

        return TypedResults.Created(
            $"/api/admin/products/{product.Id}/images/{image.Id}",
            new AdminProductImageDto(image.Id, image.ImageUrl, image.AltText, image.SortOrder, image.IsPrimary));
    }

    private static async Task<IResult> HandleUpdateProductImageAsync(
        Guid id,
        Guid imageId,
        UpdateProductImageRequest request,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.Products
            .Include(p => p.Images)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

        if (product is null)
        {
            throw ProductNotFound(id);
        }

        var target = product.Images.FirstOrDefault(i => i.Id == imageId);
        if (target is null)
        {
            throw new DomainException(
                errorCode: "PRODUCT_IMAGE_NOT_FOUND",
                title: "Không tìm thấy ảnh sản phẩm",
                detail: $"Không tìm thấy ảnh '{imageId}' của sản phẩm này.",
                statusCode: StatusCodes.Status404NotFound);
        }

        if (request.AltText is not null)
        {
            target.AltText = NormalizeOptionalText(request.AltText, 256, "Mô tả ảnh") ?? string.Empty;
        }

        if (request.SortOrder.HasValue)
        {
            target.SortOrder = Math.Max(0, request.SortOrder.Value);
        }

        product.UpdatedAtUtc = DateTimeOffset.UtcNow;
        await dbContext.SaveChangesAsync(cancellationToken);

        var ordered = product.Images
            .OrderBy(i => i.SortOrder)
            .Select(i => new AdminProductImageDto(
                Id: i.Id,
                ImageUrl: i.ImageUrl,
                AltText: i.AltText,
                SortOrder: i.SortOrder,
                IsPrimary: i.IsPrimary))
            .ToList();

        return TypedResults.Ok(ordered);
    }

    private static async Task<IResult> HandleUploadProductImageAsync(
        Guid id,
        IFormFile file,
        [FromForm] string? altText,
        [FromForm] bool? isPrimary,
        StoreDbContext dbContext,
        IHostEnvironment hostEnvironment,
        IOptions<LocalStorageOptions> storageOptions,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.Products
            .Include(p => p.Images)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

        if (product is null)
        {
            throw ProductNotFound(id);
        }

        if (file is null || file.Length == 0)
        {
            throw new DomainException(
                errorCode: "EMPTY_IMAGE_FILE",
                title: "Tệp ảnh trống",
                detail: "Vui lòng chọn tệp hình ảnh hợp lệ để tải lên.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var cfg = storageOptions.Value;
        var maxBytes = cfg.MaxFileSizeBytes > 0 ? cfg.MaxFileSizeBytes : 10 * 1024 * 1024;
        if (file.Length > maxBytes)
        {
            var maxMb = Math.Round(maxBytes / (1024d * 1024d), 1);
            throw new DomainException(
                errorCode: "IMAGE_TOO_LARGE",
                title: "Dung lượng ảnh vượt giới hạn",
                detail: $"Ảnh tải lên tối đa {maxMb} MB.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var extension = Path.GetExtension(file.FileName ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(extension) || !AllowedImageExtensions.Contains(extension))
        {
            throw new DomainException(
                errorCode: "UNSUPPORTED_IMAGE_FORMAT",
                title: "Định dạng ảnh không hỗ trợ",
                detail: "Chỉ chấp nhận các định dạng ảnh JPG, JPEG, PNG, WEBP, GIF hoặc AVIF.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (!string.IsNullOrWhiteSpace(file.ContentType)
            && !AllowedImageContentTypes.Contains(file.ContentType))
        {
            throw new DomainException(
                errorCode: "UNSUPPORTED_IMAGE_CONTENT_TYPE",
                title: "Loại nội dung ảnh không hợp lệ",
                detail: $"Content-Type '{file.ContentType}' không phải định dạng ảnh được phép.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var rootPath = LocalStorageExtensions.ResolveLocalStorageRootPath(hostEnvironment, cfg);
        var productsDir = Path.Combine(rootPath, "products");
        Directory.CreateDirectory(productsDir);

        var safeSku = Regex.Replace(product.Sku.ToLowerInvariant(), @"[^a-z0-9\-]+", "-").Trim('-');
        if (string.IsNullOrEmpty(safeSku))
        {
            safeSku = "product";
        }

        var fileName = $"{safeSku}-{Guid.NewGuid():N}{extension}";
        var physicalPath = Path.Combine(productsDir, fileName);

        await using (var stream = new FileStream(physicalPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            await file.CopyToAsync(stream, cancellationToken);
        }

        var requestPath = LocalStorageExtensions.NormalizeRequestPath(cfg);
        var imageUrl = $"{requestPath}/products/{fileName}";
        var resolvedAltText = NormalizeOptionalText(altText, 256, "Mô tả ảnh")
            ?? (product.Name.Length <= 256 ? product.Name : product.Name[..256]);

        var hasExistingPrimary = product.Images.Any(i => i.IsPrimary);
        var shouldBePrimary = isPrimary ?? !hasExistingPrimary;

        if (shouldBePrimary)
        {
            foreach (var existing in product.Images)
            {
                existing.IsPrimary = false;
            }
        }

        var nextSortOrder = product.Images.Count > 0
            ? product.Images.Max(i => i.SortOrder) + 1
            : 1;

        var image = new ProductImage
        {
            Id = Guid.NewGuid(),
            ProductId = product.Id,
            ImageUrl = imageUrl,
            AltText = resolvedAltText,
            SortOrder = nextSortOrder,
            IsPrimary = shouldBePrimary
        };

        dbContext.ProductImages.Add(image);
        product.UpdatedAtUtc = DateTimeOffset.UtcNow;
        await dbContext.SaveChangesAsync(cancellationToken);

        var dto = new AdminProductImageDto(
            Id: image.Id,
            ImageUrl: image.ImageUrl,
            AltText: image.AltText,
            SortOrder: image.SortOrder,
            IsPrimary: image.IsPrimary);

        return TypedResults.Created($"/api/admin/products/{product.Id}/images/{image.Id}", dto);
    }

    private static async Task<IResult> HandleSetPrimaryProductImageAsync(
        Guid id,
        Guid imageId,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.Products
            .Include(p => p.Images)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

        if (product is null)
        {
            throw ProductNotFound(id);
        }

        var target = product.Images.FirstOrDefault(i => i.Id == imageId);
        if (target is null)
        {
            throw new DomainException(
                errorCode: "PRODUCT_IMAGE_NOT_FOUND",
                title: "Không tìm thấy ảnh sản phẩm",
                detail: $"Không tìm thấy ảnh '{imageId}' của sản phẩm này.",
                statusCode: StatusCodes.Status404NotFound);
        }

        foreach (var img in product.Images)
        {
            img.IsPrimary = img.Id == imageId;
        }

        product.UpdatedAtUtc = DateTimeOffset.UtcNow;
        await dbContext.SaveChangesAsync(cancellationToken);

        var ordered = product.Images
            .OrderBy(i => i.SortOrder)
            .Select(i => new AdminProductImageDto(
                Id: i.Id,
                ImageUrl: i.ImageUrl,
                AltText: i.AltText,
                SortOrder: i.SortOrder,
                IsPrimary: i.IsPrimary))
            .ToList();

        return TypedResults.Ok(ordered);
    }

    private static async Task<IResult> HandleDeleteProductImageAsync(
        Guid id,
        Guid imageId,
        StoreDbContext dbContext,
        IHostEnvironment hostEnvironment,
        IOptions<LocalStorageOptions> storageOptions,
        CancellationToken cancellationToken)
    {
        var product = await dbContext.Products
            .Include(p => p.Images)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

        if (product is null)
        {
            throw ProductNotFound(id);
        }

        var target = product.Images.FirstOrDefault(i => i.Id == imageId);
        if (target is null)
        {
            throw new DomainException(
                errorCode: "PRODUCT_IMAGE_NOT_FOUND",
                title: "Không tìm thấy ảnh sản phẩm",
                detail: $"Không tìm thấy ảnh '{imageId}' của sản phẩm này.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var wasPrimary = target.IsPrimary;
        var imageUrl = target.ImageUrl;

        dbContext.ProductImages.Remove(target);
        product.Images.Remove(target);

        if (wasPrimary)
        {
            var replacement = product.Images.OrderBy(i => i.SortOrder).FirstOrDefault();
            if (replacement is not null)
            {
                replacement.IsPrimary = true;
            }
        }

        product.UpdatedAtUtc = DateTimeOffset.UtcNow;
        await dbContext.SaveChangesAsync(cancellationToken);

        TryDeleteLocalUploadFile(imageUrl, hostEnvironment, storageOptions.Value);

        return TypedResults.NoContent();
    }

    private static void TryDeleteLocalUploadFile(
        string imageUrl,
        IHostEnvironment hostEnvironment,
        LocalStorageOptions cfg)
    {
        var requestPath = LocalStorageExtensions.NormalizeRequestPath(cfg);
        var prefix = requestPath + "/";
        if (!imageUrl.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        var relativePath = imageUrl[prefix.Length..].TrimStart('/');
        if (string.IsNullOrWhiteSpace(relativePath))
        {
            return;
        }

        var rootPath = LocalStorageExtensions.ResolveLocalStorageRootPath(hostEnvironment, cfg);
        var fullRootWithSep = rootPath.EndsWith(Path.DirectorySeparatorChar)
            ? rootPath
            : rootPath + Path.DirectorySeparatorChar;
        var candidatePath = Path.GetFullPath(Path.Combine(rootPath, relativePath));

        if (!candidatePath.StartsWith(fullRootWithSep, StringComparison.Ordinal))
        {
            return;
        }

        try
        {
            if (File.Exists(candidatePath))
            {
                File.Delete(candidatePath);
            }
        }
        catch (IOException)
        {
            // Ignore cleanup IO errors after DB delete succeeded.
        }
    }

    private static async Task<IResult> HandleListInventoryAsync(
        ProductType? type,
        string? stockState,
        string? search,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var allProducts = await dbContext.Products
            .AsNoTracking()
            .AsSplitQuery()
            .Include(p => p.Images)
            .Include(p => p.ComboComponents)
                .ThenInclude(c => c.ComponentProduct)
            .OrderBy(p => p.DisplayOrder)
            .ThenBy(p => p.Name)
            .ToListAsync(cancellationToken);

        var catalogBySku = allProducts.ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);
        var physicalProducts = allProducts.Where(p => p.Type != ProductType.Combo).ToList();
        var comboProducts = allProducts.Where(p => p.Type == ProductType.Combo).ToList();

        var totalUnits = 0;
        var inStockCount = 0;
        var lowStockCount = 0;
        var outOfStockCount = 0;
        long estimatedValueVnd = 0;

        foreach (var p in physicalProducts)
        {
            totalUnits += p.StockQuantity;
            if (p.PriceVnd is > 0 && p.StockQuantity > 0)
            {
                estimatedValueVnd += p.PriceVnd.Value * p.StockQuantity;
            }

            var state = ComputeStockState(p.StockQuantity, p.LowStockThreshold);
            if (state == "OutOfStock") outOfStockCount += 1;
            else if (state == "LowStock") lowStockCount += 1;
            else inStockCount += 1;
        }

        var comboItemsAll = comboProducts
            .Select(combo => ToComboInventoryItemDto(combo, catalogBySku))
            .ToList();

        var availableCombosCount = comboItemsAll.Count(c => c.AvailableStock > 0);
        var outOfStockCombosCount = comboItemsAll.Count(c => c.AvailableStock <= 0);

        var summary = new AdminInventorySummaryDto(
            TotalSkus: physicalProducts.Count,
            TotalUnitsInStock: totalUnits,
            InStockSkusCount: inStockCount,
            LowStockSkusCount: lowStockCount,
            OutOfStockSkusCount: outOfStockCount,
            EstimatedStockValueVnd: estimatedValueVnd,
            TotalCombosCount: comboItemsAll.Count,
            AvailableCombosCount: availableCombosCount,
            OutOfStockCombosCount: outOfStockCombosCount);

        IEnumerable<Product> filteredPhysical = physicalProducts;

        if (type.HasValue && type.Value != ProductType.Combo)
        {
            filteredPhysical = filteredPhysical.Where(p => p.Type == type.Value);
        }

        if (!string.IsNullOrWhiteSpace(stockState))
        {
            var normalizedState = stockState.Trim();
            filteredPhysical = filteredPhysical.Where(p =>
                string.Equals(
                    ComputeStockState(p.StockQuantity, p.LowStockThreshold),
                    normalizedState,
                    StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var keyword = search.Trim();
            filteredPhysical = filteredPhysical.Where(p =>
                p.Sku.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                || p.Name.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                || p.Slug.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                || (p.DimensionsLabel != null && p.DimensionsLabel.Contains(keyword, StringComparison.OrdinalIgnoreCase)));
        }

        var items = filteredPhysical.Select(ToInventoryItemDto).ToList();

        IEnumerable<AdminComboInventoryItemDto> filteredCombos = comboItemsAll;
        if (!string.IsNullOrWhiteSpace(stockState))
        {
            var normalizedState = stockState.Trim();
            filteredCombos = filteredCombos.Where(c =>
                string.Equals(c.StockState, normalizedState, StringComparison.OrdinalIgnoreCase));
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var keyword = search.Trim();
            filteredCombos = filteredCombos.Where(c =>
                c.Sku.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                || c.Name.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                || c.Components.Any(comp =>
                    comp.ComponentSku.Contains(keyword, StringComparison.OrdinalIgnoreCase)
                    || comp.ComponentName.Contains(keyword, StringComparison.OrdinalIgnoreCase)));
        }

        return TypedResults.Ok(new AdminInventoryListResponse(
            Summary: summary,
            Items: items,
            TotalCount: items.Count,
            Combos: filteredCombos.ToList()));
    }

    private static async Task<IResult> HandleAdjustInventoryAsync(
        Guid productId,
        AdjustInventoryRequest request,
        StoreDbContext dbContext,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (request.Mode is not (InventoryMovementType.Import or InventoryMovementType.Export or InventoryMovementType.Adjustment))
        {
            throw new DomainException(
                errorCode: "INVALID_INVENTORY_MODE",
                title: "Loại thao tác kho không hợp lệ",
                detail: "Chỉ hỗ trợ Nhập kho (Import), Xuất kho (Export) hoặc Kiểm kê điều chỉnh (Adjustment).",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (request.LowStockThreshold is < 0 or > 1_000_000)
        {
            throw new DomainException(
                errorCode: "INVALID_LOW_STOCK_THRESHOLD",
                title: "Ngưỡng cảnh báo không hợp lệ",
                detail: "Ngưỡng cảnh báo sắp hết hàng phải nằm trong khoảng từ 0 đến 1.000.000.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var referenceCode = NormalizeOptionalText(request.ReferenceCode, 64, "Mã phiếu / chứng từ");
        var note = NormalizeOptionalText(request.Note, 500, "Ghi chú xuất nhập kho");

        var product = await dbContext.Products
            .Include(p => p.Images)
            .FirstOrDefaultAsync(p => p.Id == productId, cancellationToken);

        if (product is null)
        {
            throw ProductNotFound(productId);
        }

        if (product.Type == ProductType.Combo)
        {
            throw new DomainException(
                errorCode: "COMBO_STOCK_IS_DERIVED",
                title: "Tồn kho Combo được tính tự động theo linh kiện",
                detail: $"SKU '{product.Sku}' là Combo nên không nhập tồn trực tiếp. Vui lòng nhập/điều chỉnh tồn kho trên các mã túi lẻ và bơm thành phần.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var stockBefore = product.StockQuantity;
        int stockAfter;
        int quantityDelta;

        switch (request.Mode)
        {
            case InventoryMovementType.Import:
                if (request.Quantity <= 0 || request.Quantity > 1_000_000)
                {
                    throw new DomainException(
                        errorCode: "INVALID_INVENTORY_QUANTITY",
                        title: "Số lượng nhập kho không hợp lệ",
                        detail: "Số lượng nhập kho phải là số nguyên từ 1 đến 1.000.000.",
                        statusCode: StatusCodes.Status400BadRequest);
                }

                stockAfter = checked(stockBefore + request.Quantity);
                quantityDelta = request.Quantity;
                break;

            case InventoryMovementType.Export:
                if (request.Quantity <= 0 || request.Quantity > 1_000_000)
                {
                    throw new DomainException(
                        errorCode: "INVALID_INVENTORY_QUANTITY",
                        title: "Số lượng xuất kho không hợp lệ",
                        detail: "Số lượng xuất kho phải là số nguyên từ 1 đến 1.000.000.",
                        statusCode: StatusCodes.Status400BadRequest);
                }

                if (request.Quantity > stockBefore)
                {
                    throw new DomainException(
                        errorCode: "INSUFFICIENT_STOCK",
                        title: "Không đủ tồn kho để xuất",
                        detail: $"SKU '{product.Sku}' hiện chỉ còn {stockBefore} sản phẩm, không thể xuất {request.Quantity}.",
                        statusCode: StatusCodes.Status409Conflict);
                }

                stockAfter = stockBefore - request.Quantity;
                quantityDelta = -request.Quantity;
                break;

            case InventoryMovementType.Adjustment:
                if (request.Quantity < 0 || request.Quantity > 1_000_000)
                {
                    throw new DomainException(
                        errorCode: "INVALID_INVENTORY_QUANTITY",
                        title: "Số lượng tồn kho không hợp lệ",
                        detail: "Số tồn kho sau kiểm kê phải là số nguyên từ 0 đến 1.000.000.",
                        statusCode: StatusCodes.Status400BadRequest);
                }

                stockAfter = request.Quantity;
                quantityDelta = stockAfter - stockBefore;
                break;

            default:
                throw new DomainException(
                    errorCode: "INVALID_INVENTORY_MODE",
                    title: "Loại thao tác kho không hợp lệ",
                    detail: "Chỉ hỗ trợ Nhập kho (Import), Xuất kho (Export) hoặc Kiểm kê điều chỉnh (Adjustment).",
                    statusCode: StatusCodes.Status400BadRequest);
        }

        var utcNow = DateTimeOffset.UtcNow;
        var actor = GetActorSource(httpContext.User);

        product.StockQuantity = stockAfter;
        if (request.LowStockThreshold.HasValue)
        {
            product.LowStockThreshold = request.LowStockThreshold.Value;
        }

        if (request.AutoSyncSaleStatus)
        {
            if (stockAfter == 0 && product.SaleStatus == ProductSaleStatus.Available)
            {
                product.SaleStatus = ProductSaleStatus.OutOfStock;
            }
            else if (stockAfter > 0
                && product.SaleStatus == ProductSaleStatus.OutOfStock
                && product.PriceVnd is > 0)
            {
                product.SaleStatus = ProductSaleStatus.Available;
            }
        }

        product.UpdatedAtUtc = utcNow;

        if (quantityDelta != 0 || !string.IsNullOrWhiteSpace(note) || !string.IsNullOrWhiteSpace(referenceCode))
        {
            var resolvedNote = note ?? request.Mode switch
            {
                InventoryMovementType.Import => $"Nhập kho thêm {request.Quantity} sản phẩm",
                InventoryMovementType.Export => $"Xuất kho {request.Quantity} sản phẩm",
                _ => $"Kiểm kê điều chỉnh tồn kho ({stockBefore} → {stockAfter})"
            };

            dbContext.InventoryMovements.Add(new InventoryMovement
            {
                Id = Guid.NewGuid(),
                ProductId = product.Id,
                ProductSku = product.Sku,
                MovementType = request.Mode,
                QuantityDelta = quantityDelta,
                StockBefore = stockBefore,
                StockAfter = stockAfter,
                ReferenceCode = referenceCode,
                Note = resolvedNote,
                CreatedBySource = actor,
                CreatedAtUtc = utcNow
            });
        }

        await dbContext.SaveChangesAsync(cancellationToken);

        return TypedResults.Ok(ToInventoryItemDto(product));
    }

    private static async Task<IResult> HandleCreateInventoryReceiptAsync(
        CreateInventoryReceiptRequest request,
        StoreDbContext dbContext,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (request.Lines is null || request.Lines.Count == 0)
        {
            throw new DomainException(
                errorCode: "EMPTY_INVENTORY_RECEIPT",
                title: "Phiếu nhập kho chưa có dòng sản phẩm",
                detail: "Vui lòng chọn ít nhất một sản phẩm vật lý (túi lẻ hoặc bơm) và nhập số lượng.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var mergedLines = new List<(Guid ProductId, int Quantity, int? LowStockThreshold)>();
        var indexByProductId = new Dictionary<Guid, int>();

        foreach (var line in request.Lines)
        {
            if (line.ProductId == Guid.Empty)
            {
                throw new DomainException(
                    errorCode: "INVALID_PRODUCT_ID",
                    title: "Thiếu sản phẩm trong phiếu nhập",
                    detail: "Mỗi dòng trong phiếu nhập kho phải chọn một sản phẩm hợp lệ.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            if (line.Quantity <= 0 || line.Quantity > 1_000_000)
            {
                throw new DomainException(
                    errorCode: "INVALID_INVENTORY_QUANTITY",
                    title: "Số lượng nhập kho không hợp lệ",
                    detail: "Số lượng nhập trên mỗi dòng phải là số nguyên từ 1 đến 1.000.000.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            if (line.LowStockThreshold is < 0 or > 1_000_000)
            {
                throw new DomainException(
                    errorCode: "INVALID_LOW_STOCK_THRESHOLD",
                    title: "Ngưỡng cảnh báo không hợp lệ",
                    detail: "Ngưỡng cảnh báo sắp hết hàng phải nằm trong khoảng từ 0 đến 1.000.000.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            if (indexByProductId.TryGetValue(line.ProductId, out var existingIdx))
            {
                var current = mergedLines[existingIdx];
                mergedLines[existingIdx] = (
                    current.ProductId,
                    checked(current.Quantity + line.Quantity),
                    line.LowStockThreshold ?? current.LowStockThreshold);
            }
            else
            {
                indexByProductId[line.ProductId] = mergedLines.Count;
                mergedLines.Add((line.ProductId, line.Quantity, line.LowStockThreshold));
            }
        }

        var utcNow = DateTimeOffset.UtcNow;
        var defaultRef = $"PN-{utcNow.ToOffset(VietnamOffset):yyyyMMdd}-{Guid.NewGuid().ToString("N")[..4].ToUpperInvariant()}";
        var referenceCode = NormalizeOptionalText(request.ReferenceCode, 64, "Mã phiếu nhập") ?? defaultRef;
        var note = NormalizeOptionalText(request.Note, 500, "Ghi chú phiếu nhập");
        var actor = GetActorSource(httpContext.User);

        var targetIds = mergedLines.Select(l => l.ProductId).ToArray();

        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);

        var products = await dbContext.Products
            .Include(p => p.Images)
            .Where(p => targetIds.Contains(p.Id))
            .ToListAsync(cancellationToken);

        var productsById = products.ToDictionary(p => p.Id);

        foreach (var (productId, _, _) in mergedLines)
        {
            if (!productsById.TryGetValue(productId, out var prod))
            {
                throw ProductNotFound(productId);
            }

            if (prod.Type == ProductType.Combo)
            {
                throw new DomainException(
                    errorCode: "COMBO_STOCK_IS_DERIVED",
                    title: "Không nhập kho trực tiếp cho Combo",
                    detail: $"SKU '{prod.Sku}' là Combo (tồn kho tự tính từ túi lẻ & bơm). Vui lòng chọn các SKU túi lẻ hoặc bơm trong phiếu nhập kho.",
                    statusCode: StatusCodes.Status409Conflict);
            }
        }

        var updatedItems = new List<AdminInventoryItemDto>(mergedLines.Count);
        var totalUnitsImported = 0;

        foreach (var (productId, quantity, threshold) in mergedLines)
        {
            var product = productsById[productId];
            var stockBefore = product.StockQuantity;
            var stockAfter = checked(stockBefore + quantity);

            product.StockQuantity = stockAfter;
            if (threshold.HasValue)
            {
                product.LowStockThreshold = threshold.Value;
            }

            if (request.AutoSyncSaleStatus
                && stockAfter > 0
                && product.SaleStatus == ProductSaleStatus.OutOfStock
                && product.PriceVnd is > 0)
            {
                product.SaleStatus = ProductSaleStatus.Available;
            }

            product.UpdatedAtUtc = utcNow;
            totalUnitsImported = checked(totalUnitsImported + quantity);

            dbContext.InventoryMovements.Add(new InventoryMovement
            {
                Id = Guid.NewGuid(),
                ProductId = product.Id,
                ProductSku = product.Sku,
                MovementType = InventoryMovementType.Import,
                QuantityDelta = quantity,
                StockBefore = stockBefore,
                StockAfter = stockAfter,
                ReferenceCode = referenceCode,
                Note = note ?? $"Nhập kho theo phiếu {referenceCode} (+{quantity})",
                CreatedBySource = actor,
                CreatedAtUtc = utcNow
            });

            updatedItems.Add(ToInventoryItemDto(product));
        }

        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return TypedResults.Created(
            $"/api/admin/inventory/movements?search={Uri.EscapeDataString(referenceCode)}",
            new AdminInventoryReceiptResponse(
                ReferenceCode: referenceCode,
                TotalLines: updatedItems.Count,
                TotalUnitsImported: totalUnitsImported,
                UpdatedItems: updatedItems,
                CreatedAtUtc: utcNow));
    }

    private static async Task<IResult> HandleListInventoryMovementsAsync(
        Guid? productId,
        InventoryMovementType? movementType,
        string? search,
        int? page,
        int? pageSize,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var safePage = Math.Max(1, page ?? 1);
        var safePageSize = Math.Clamp(pageSize ?? 25, 1, 100);

        var query = dbContext.InventoryMovements.AsNoTracking();

        if (productId.HasValue)
        {
            query = query.Where(m => m.ProductId == productId.Value);
        }

        if (movementType.HasValue)
        {
            query = query.Where(m => m.MovementType == movementType.Value);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = $"%{search.Trim()}%";
            if (dbContext.Database.IsNpgsql())
            {
                query = query.Where(m =>
                    EF.Functions.ILike(m.ProductSku, pattern)
                    || EF.Functions.ILike(m.Product.Name, pattern)
                    || (m.ReferenceCode != null && EF.Functions.ILike(m.ReferenceCode, pattern))
                    || (m.Note != null && EF.Functions.ILike(m.Note, pattern)));
            }
            else
            {
                query = query.Where(m =>
                    EF.Functions.Like(m.ProductSku, pattern)
                    || EF.Functions.Like(m.Product.Name, pattern)
                    || (m.ReferenceCode != null && EF.Functions.Like(m.ReferenceCode, pattern))
                    || (m.Note != null && EF.Functions.Like(m.Note, pattern)));
            }
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var items = await query
            .OrderByDescending(m => m.CreatedAtUtc)
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .Select(m => new AdminInventoryMovementDto(
                m.Id,
                m.ProductId,
                m.ProductSku,
                m.Product.Name,
                m.MovementType,
                m.QuantityDelta,
                m.StockBefore,
                m.StockAfter,
                m.ReferenceCode,
                m.Note,
                m.CreatedBySource,
                m.CreatedAtUtc))
            .ToListAsync(cancellationToken);

        return TypedResults.Ok(new AdminInventoryMovementListResponse(
            Items: items,
            TotalCount: totalCount,
            Page: safePage,
            PageSize: safePageSize));
    }

    private static string ComputeStockState(int stockQuantity, int lowStockThreshold)
    {
        if (stockQuantity <= 0) return "OutOfStock";
        if (stockQuantity <= lowStockThreshold) return "LowStock";
        return "InStock";
    }

    private static AdminInventoryItemDto ToInventoryItemDto(Product product) =>
        new(
            ProductId: product.Id,
            Sku: product.Sku,
            Slug: product.Slug,
            Name: product.Name,
            Type: product.Type,
            DimensionsLabel: product.DimensionsLabel,
            PriceVnd: product.PriceVnd,
            SaleStatus: product.SaleStatus,
            IsPurchasable: product.IsPurchasable,
            StockQuantity: product.StockQuantity,
            LowStockThreshold: product.LowStockThreshold,
            StockState: ComputeStockState(product.StockQuantity, product.LowStockThreshold),
            PrimaryImageUrl: product.Images
                .OrderByDescending(i => i.IsPrimary)
                .ThenBy(i => i.SortOrder)
                .Select(i => i.ImageUrl)
                .FirstOrDefault(),
            UpdatedAtUtc: product.UpdatedAtUtc);

    private static AdminComboInventoryItemDto ToComboInventoryItemDto(
        Product combo,
        IReadOnlyDictionary<string, Product> catalogBySku)
    {
        var effective = InventoryStockCalculator.ComputeEffectiveStock(combo, catalogBySku);
        var isPurchasable = InventoryStockCalculator.IsEffectivePurchasable(combo, effective.AvailableStock);
        Guid? limitingProductId = effective.LimitingComponentSku is not null
            && catalogBySku.TryGetValue(effective.LimitingComponentSku, out var limProd)
            ? limProd.Id
            : null;

        var components = effective.ComponentBreakdown
            .Select(b =>
            {
                Guid? compId = catalogBySku.TryGetValue(b.ComponentSku, out var compProd)
                    ? compProd.Id
                    : null;
                return new AdminComboComponentStockDto(
                    ComponentProductId: compId,
                    ComponentSku: b.ComponentSku,
                    ComponentName: b.ComponentName,
                    ComponentSlug: b.ComponentSlug,
                    ComponentType: b.ComponentType,
                    DimensionsLabel: b.DimensionsLabel,
                    RequiredPerCombo: b.RequiredPerCombo,
                    ComponentStockQuantity: b.ComponentStockQuantity,
                    MaxCombosFromComponent: b.MaxCombosFromComponent,
                    IsBottleneck: b.IsBottleneck);
            })
            .ToList();

        return new AdminComboInventoryItemDto(
            ProductId: combo.Id,
            Sku: combo.Sku,
            Slug: combo.Slug,
            Name: combo.Name,
            DimensionsLabel: combo.DimensionsLabel,
            PriceVnd: combo.PriceVnd,
            SaleStatus: combo.SaleStatus,
            IsPurchasable: isPurchasable,
            AvailableStock: effective.AvailableStock,
            LowStockThreshold: combo.LowStockThreshold,
            StockState: ComputeStockState(effective.AvailableStock, combo.LowStockThreshold),
            LimitingComponentSku: effective.LimitingComponentSku,
            LimitingComponentName: effective.LimitingComponentName,
            LimitingComponentProductId: limitingProductId,
            PrimaryImageUrl: combo.Images
                .OrderByDescending(i => i.IsPrimary)
                .ThenBy(i => i.SortOrder)
                .Select(i => i.ImageUrl)
                .FirstOrDefault(),
            Components: components,
            UpdatedAtUtc: combo.UpdatedAtUtc);
    }

    private static async Task<IResult> HandleGetReportsOverviewAsync(
        DateTimeOffset? fromUtc,
        DateTimeOffset? toUtc,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var effectiveTo = (toUtc ?? DateTimeOffset.UtcNow).ToUniversalTime();
        var effectiveFrom = (fromUtc ?? effectiveTo.AddDays(-30)).ToUniversalTime();

        if (effectiveFrom > effectiveTo)
        {
            throw new DomainException(
                errorCode: "INVALID_DATE_RANGE",
                title: "Khoảng thời gian báo cáo không hợp lệ",
                detail: "Ngày bắt đầu (fromUtc) phải nhỏ hơn hoặc bằng ngày kết thúc (toUtc).",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var orderSummary = await dbContext.Orders
            .AsNoTracking()
            .Where(o => o.CreatedAtUtc >= effectiveFrom && o.CreatedAtUtc <= effectiveTo)
            .GroupBy(_ => 1)
            .Select(g => new
            {
                TotalOrders = g.Count(),
                CompletedOrders = g.Count(o => o.OperationalStatus == OrderOperationalStatus.Completed),
                CancelledOrders = g.Count(o => o.OperationalStatus == OrderOperationalStatus.Cancelled),
                GrossRevenueVnd = g.Sum(o =>
                    o.OperationalStatus != OrderOperationalStatus.Cancelled ? o.TotalVnd : 0L),
                CodOrdersCount = g.Count(o => o.PaymentMethod == PaymentMethod.Cod),
                VietQrOrdersCount = g.Count(o => o.PaymentMethod == PaymentMethod.VietQr)
            })
            .FirstOrDefaultAsync(cancellationToken);

        var topSkuRows = await dbContext.OrderItems
            .AsNoTracking()
            .Where(i =>
                i.LineType == OrderItemLineType.Purchase
                && i.Order.OperationalStatus != OrderOperationalStatus.Cancelled
                && i.Order.CreatedAtUtc >= effectiveFrom
                && i.Order.CreatedAtUtc <= effectiveTo)
            .GroupBy(i => i.ProductSku)
            .Select(g => new
            {
                Sku = g.Key,
                ProductName = g.Max(x => x.ProductNameSnapshot),
                QuantitySold = g.Sum(x => x.Quantity),
                RevenueVnd = g.Sum(x => x.LineTotalVnd)
            })
            .OrderByDescending(x => x.RevenueVnd)
            .ThenByDescending(x => x.QuantitySold)
            .Take(10)
            .ToListAsync(cancellationToken);

        var topSkus = topSkuRows
            .Select(x => new AdminTopSkuReportItemDto(
                Sku: x.Sku,
                ProductName: x.ProductName ?? x.Sku,
                QuantitySold: x.QuantitySold,
                RevenueVnd: x.RevenueVnd))
            .ToList();

        return TypedResults.Ok(new AdminReportsOverviewDto(
            FromUtc: effectiveFrom,
            ToUtc: effectiveTo,
            TotalOrders: orderSummary?.TotalOrders ?? 0,
            CompletedOrders: orderSummary?.CompletedOrders ?? 0,
            CancelledOrders: orderSummary?.CancelledOrders ?? 0,
            GrossRevenueVnd: orderSummary?.GrossRevenueVnd ?? 0L,
            CodOrdersCount: orderSummary?.CodOrdersCount ?? 0,
            VietQrOrdersCount: orderSummary?.VietQrOrdersCount ?? 0,
            TopSkus: topSkus));
    }

    private static Task<Order?> LoadOrderWithDetailsAsync(
        StoreDbContext dbContext,
        Guid id,
        bool asNoTracking,
        CancellationToken cancellationToken)
    {
        IQueryable<Order> query = dbContext.Orders
            .AsSplitQuery()
            .Include(o => o.Items)
            .Include(o => o.StatusHistory)
            .Include(o => o.Shipments);

        if (asNoTracking)
        {
            query = query.AsNoTracking();
        }

        return query.FirstOrDefaultAsync(o => o.Id == id, cancellationToken);
    }

    private static ValidatedProductInput ValidateAndNormalizeProduct(UpsertAdminProductRequest request)
    {
        var sku = NormalizeRequiredText(request.Sku, 64, "Mã SKU").ToUpperInvariant();
        var slug = NormalizeRequiredText(request.Slug, 128, "Slug URL").ToLowerInvariant();
        var name = NormalizeRequiredText(request.Name, 200, "Tên sản phẩm");

        if (!Enum.IsDefined(request.Type))
        {
            throw new DomainException(
                errorCode: "INVALID_PRODUCT_TYPE",
                title: "Nhóm sản phẩm không hợp lệ",
                detail: "Nhóm sản phẩm phải thuộc Combo, SingleBag, Pump hoặc Accessory.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (!Enum.IsDefined(request.SaleStatus))
        {
            throw new DomainException(
                errorCode: "INVALID_PRODUCT_SALE_STATUS",
                title: "Trạng thái bán không hợp lệ",
                detail: "Trạng thái bán phải thuộc Available, OutOfStock, PendingPrice hoặc Discontinued.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (request.PriceVnd is < 0)
        {
            throw new DomainException(
                errorCode: "INVALID_PRODUCT_PRICE",
                title: "Giá bán không hợp lệ",
                detail: "Giá bán (VND) phải là số nguyên không âm hoặc để trống khi chờ duyệt giá.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (request.SaleStatus == ProductSaleStatus.Available && request.PriceVnd is null or <= 0)
        {
            throw new DomainException(
                errorCode: "AVAILABLE_PRODUCT_REQUIRES_PRICE",
                title: "Thiếu giá bán để mở bán",
                detail: "Sản phẩm ở trạng thái Đang mở bán (Available) cần có giá bán lớn hơn 0 VND.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (request.StockQuantity is < 0 or > 1_000_000)
        {
            throw new DomainException(
                errorCode: "INVALID_INVENTORY_QUANTITY",
                title: "Số lượng tồn kho không hợp lệ",
                detail: "Số lượng tồn kho phải là số nguyên từ 0 đến 1.000.000.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (request.LowStockThreshold is < 0 or > 1_000_000)
        {
            throw new DomainException(
                errorCode: "INVALID_LOW_STOCK_THRESHOLD",
                title: "Ngưỡng cảnh báo không hợp lệ",
                detail: "Ngưỡng cảnh báo sắp hết hàng phải là số nguyên từ 0 đến 1.000.000.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var usageNeeds = (request.UsageNeeds ?? [])
            .Where(n => !string.IsNullOrWhiteSpace(n))
            .Select(n => n.Trim().ToLowerInvariant())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();

        var suitableItems = (request.SuitableItems ?? [])
            .Where(item => item is not null && !string.IsNullOrWhiteSpace(item.Label))
            .Take(12)
            .Select(item => new ProductSuitableItemDto(
                Icon: NormalizeOptionalText(item.Icon, 64, "Biểu tượng đồ đựng") ?? "thick-clothes",
                Label: NormalizeRequiredText(item.Label, 80, "Nhãn mục phù hợp đựng")))
            .ToList();

        var detailTabs = (request.DetailTabs ?? [])
            .Where(tab => tab is not null && !string.IsNullOrWhiteSpace(tab.Title))
            .Take(8)
            .Select((tab, idx) => new ProductDetailTabDto(
                Id: NormalizeOptionalText(tab.Id, 64, "Mã thẻ chi tiết") ?? $"tab-{idx + 1}",
                Title: NormalizeRequiredText(tab.Title, 80, "Tiêu đề thẻ chi tiết"),
                Content: NormalizeOptionalText(tab.Content, 10_000, "Nội dung thẻ chi tiết") ?? string.Empty))
            .ToList();

        return new ValidatedProductInput(
            Sku: sku,
            Slug: slug,
            Name: name,
            Type: request.Type,
            UsageNeeds: usageNeeds,
            DimensionsLabel: NormalizeOptionalText(request.DimensionsLabel, 64, "Kích thước / Quy cách"),
            ShortDescription: NormalizeOptionalText(request.ShortDescription, 500, "Mô tả ngắn"),
            Description: NormalizeOptionalText(request.Description, 10_000, "Mô tả chi tiết"),
            UsageGuide: NormalizeOptionalText(request.UsageGuide, 10_000, "Hướng dẫn sử dụng"),
            WarrantyInfo: NormalizeOptionalText(request.WarrantyInfo, 10_000, "Thông tin bảo hành"),
            PriceVnd: request.PriceVnd,
            IsSamplePrice: request.IsSamplePrice,
            SaleStatus: request.SaleStatus,
            DisplayOrder: request.DisplayOrder,
            StockQuantity: request.StockQuantity,
            LowStockThreshold: request.LowStockThreshold,
            SuitableItems: suitableItems,
            DetailTabs: detailTabs);
    }

    private static string NormalizeRequiredText(string? value, int maxLength, string fieldLabel)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(trimmed))
        {
            throw new DomainException(
                errorCode: "VALIDATION_ERROR",
                title: "Thiếu trường bắt buộc",
                detail: $"{fieldLabel} không được để trống.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (trimmed.Length > maxLength)
        {
            throw new DomainException(
                errorCode: "VALIDATION_ERROR",
                title: "Dữ liệu vượt quá độ dài cho phép",
                detail: $"{fieldLabel} tối đa {maxLength} ký tự.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        return trimmed;
    }

    private static string? NormalizeOptionalText(string? value, int maxLength, string fieldLabel)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return null;
        }

        if (trimmed.Length > maxLength)
        {
            throw new DomainException(
                errorCode: "VALIDATION_ERROR",
                title: "Dữ liệu vượt quá độ dài cho phép",
                detail: $"{fieldLabel} tối đa {maxLength} ký tự.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        return trimmed;
    }

    private static string GetActorSource(ClaimsPrincipal user)
    {
        var username = user.Identity?.Name;
        var source = string.IsNullOrWhiteSpace(username) ? "admin" : $"admin:{username}";
        return source.Length <= 64 ? source : source[..64];
    }

    private static DomainException OrderNotFound(Guid id) =>
        new(
            errorCode: "ORDER_NOT_FOUND",
            title: "Không tìm thấy đơn hàng",
            detail: $"Không tìm thấy đơn hàng với mã định danh '{id}'.",
            statusCode: StatusCodes.Status404NotFound);

    private static DomainException ProductNotFound(Guid id) =>
        new(
            errorCode: "PRODUCT_NOT_FOUND",
            title: "Không tìm thấy sản phẩm",
            detail: $"Không tìm thấy sản phẩm với mã định danh '{id}'.",
            statusCode: StatusCodes.Status404NotFound);

    private static AdminProfileDto ToAdminProfileDto(AdminUser user) =>
        new(
            Id: user.Id,
            Username: user.Username,
            DisplayName: user.DisplayName,
            Role: user.Role,
            LastLoginAtUtc: user.LastLoginAtUtc);

    private static AdminOrderDetailDto ToOrderDetailDto(Order order) =>
        new(
            Id: order.Id,
            PublicOrderCode: order.PublicOrderCode,
            RecipientName: order.RecipientName,
            RecipientPhone: order.RecipientPhone,
            ShippingAddress: new AdminShippingAddressDto(
                ProvinceCode: order.ProvinceCode,
                ProvinceName: order.ProvinceName,
                DistrictCode: order.DistrictCode,
                DistrictName: order.DistrictName,
                WardCode: order.WardCode,
                WardName: order.WardName,
                StreetAddress: order.StreetAddress),
            Note: order.Note,
            PaymentMethod: order.PaymentMethod,
            OperationalStatus: order.OperationalStatus,
            PaymentStatus: order.PaymentStatus,
            SubtotalVnd: order.SubtotalVnd,
            ShippingFeeVnd: order.ShippingFeeVnd,
            TotalVnd: order.TotalVnd,
            CreatedAtUtc: order.CreatedAtUtc,
            UpdatedAtUtc: order.UpdatedAtUtc,
            Items: order.Items
                .OrderBy(i => i.LineType)
                .ThenBy(i => i.ProductSku)
                .Select(i => new AdminOrderLineItemDto(
                    Sku: i.ProductSku,
                    ProductName: i.ProductNameSnapshot,
                    UnitPriceVnd: i.UnitPriceVnd,
                    Quantity: i.Quantity,
                    LineType: i.LineType,
                    LineTotalVnd: i.LineTotalVnd))
                .ToList(),
            StatusHistory: order.StatusHistory
                .OrderBy(h => h.RecordedAtUtc)
                .Select(h => new AdminOrderStatusHistoryDto(
                    Status: h.Status,
                    RecordedAtUtc: h.RecordedAtUtc,
                    UpdatedBySource: h.UpdatedBySource,
                    Note: h.Note))
                .ToList(),
            Shipments: order.Shipments
                .OrderByDescending(s => s.IsActive)
                .ThenByDescending(s => s.CreatedAtUtc)
                .Select(ToAdminShipmentDto)
                .ToList(),
            PaidAmountVnd: order.PaidAmountVnd,
            CodRemainingVnd: order.PaymentMethod == PaymentMethod.VietQr
                ? 0L
                : Math.Max(0L, order.TotalVnd - order.PaidAmountVnd),
            PayOsOrderCode: order.PayOsOrderCode,
            PayOsCheckoutUrl: order.PayOsCheckoutUrl,
            PaymentConfirmedAtUtc: order.PaymentConfirmedAtUtc,
            PaymentTransactionReference: order.PaymentTransactionReference,
            PackageWeightGrams: order.PackageWeightGrams,
            PackageLengthCm: order.PackageLengthCm,
            PackageWidthCm: order.PackageWidthCm,
            PackageHeightCm: order.PackageHeightCm,
            PackageConfirmedAtUtc: order.PackageConfirmedAtUtc);

    private static AdminShipmentDto ToAdminShipmentDto(Shipment s) =>
        new(
            Id: s.Id,
            CarrierName: s.CarrierName,
            TrackingNumber: s.TrackingNumber,
            CreatedAtUtc: s.CreatedAtUtc,
            CarrierId: s.CarrierId,
            CarrierServiceName: s.CarrierServiceName,
            NhanhOrderId: s.NhanhOrderId,
            ExternalOrderId: s.ExternalOrderId,
            IsActive: s.IsActive,
            WeightGrams: s.WeightGrams,
            LengthCm: s.LengthCm,
            WidthCm: s.WidthCm,
            HeightCm: s.HeightCm,
            CodAmountVnd: s.CodAmountVnd,
            DeliveryStatus: s.DeliveryStatus,
            CarrierStatusCode: s.CarrierStatusCode,
            CarrierStatusLabel: s.CarrierStatusLabel,
            CarrierUpdatedAtUtc: s.CarrierUpdatedAtUtc,
            CodCollectedAmountVnd: s.CodCollectedAmountVnd,
            CarrierShippingFeeVnd: s.CarrierShippingFeeVnd,
            CarrierCodFeeVnd: s.CarrierCodFeeVnd,
            ReturnFeeVnd: s.ReturnFeeVnd,
            NetCodReceivableVnd: ShippingAndPaymentFlowRules.ComputeNetCodReceivableVnd(s),
            CodReconciliationStatus: s.CodReconciliationStatus,
            ReconciliationSource: s.ReconciliationSource,
            BankStatementReference: s.BankStatementReference,
            ReconciliationNote: s.ReconciliationNote,
            CodCollectedAtUtc: s.CodCollectedAtUtc,
            ReconciledAtUtc: s.ReconciledAtUtc,
            SettledAtUtc: s.SettledAtUtc,
            LabelPrintUrl: s.LabelPrintUrl);

    private static WaybillLabelDto ToWaybillLabelDto(Order order, Shipment shipment)
    {
        var fullAddress = string.Join(
            ", ",
            new[] { order.StreetAddress, order.WardName, order.DistrictName, order.ProvinceName }
                .Where(s => !string.IsNullOrWhiteSpace(s)));

        return new WaybillLabelDto(
            PublicOrderCode: order.PublicOrderCode,
            CarrierName: shipment.CarrierName,
            CarrierCode: shipment.TrackingNumber,
            NhanhOrderId: shipment.NhanhOrderId,
            RecipientName: order.RecipientName,
            RecipientPhone: order.RecipientPhone,
            FullAddress: fullAddress,
            PaymentMethod: order.PaymentMethod,
            CodAmountVnd: shipment.CodAmountVnd,
            WeightGrams: shipment.WeightGrams,
            LengthCm: shipment.LengthCm,
            WidthCm: shipment.WidthCm,
            HeightCm: shipment.HeightCm,
            Note: order.Note,
            LabelPrintUrl: shipment.LabelPrintUrl,
            CreatedAtUtc: shipment.CreatedAtUtc,
            Items: order.Items
                .OrderBy(i => i.LineType)
                .ThenBy(i => i.ProductSku)
                .Select(i => new AdminOrderLineItemDto(
                    Sku: i.ProductSku,
                    ProductName: i.ProductNameSnapshot,
                    UnitPriceVnd: i.UnitPriceVnd,
                    Quantity: i.Quantity,
                    LineType: i.LineType,
                    LineTotalVnd: i.LineTotalVnd))
                .ToList());
    }

    private static async Task<List<(string ComponentSku, int Quantity)>> ResolveValidatedComboComponentsAsync(
        string comboSku,
        IReadOnlyList<UpsertComboComponentRequest> rawComponents,
        StoreDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var merged = new List<(string ComponentSku, int Quantity)>();
        var indexBySku = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

        foreach (var item in rawComponents)
        {
            var componentSku = NormalizeRequiredText(item.ComponentSku, 64, "Mã SKU thành phần").ToUpperInvariant();
            if (item.Quantity <= 0 || item.Quantity > 999)
            {
                throw new DomainException(
                    errorCode: "INVALID_COMBO_COMPONENT_QUANTITY",
                    title: "Số lượng thành phần combo không hợp lệ",
                    detail: $"Số lượng cho thành phần '{componentSku}' phải từ 1 đến 999.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            if (string.Equals(componentSku, comboSku, StringComparison.OrdinalIgnoreCase))
            {
                throw new DomainException(
                    errorCode: "INVALID_COMBO_COMPONENT",
                    title: "Thành phần combo không hợp lệ",
                    detail: "Combo không thể chứa chính mã SKU của nó làm thành phần.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            if (indexBySku.TryGetValue(componentSku, out var existingIndex))
            {
                var current = merged[existingIndex];
                merged[existingIndex] = (current.ComponentSku, current.Quantity + item.Quantity);
            }
            else
            {
                indexBySku[componentSku] = merged.Count;
                merged.Add((componentSku, item.Quantity));
            }
        }

        if (merged.Count == 0)
        {
            return merged;
        }

        var requestedSkus = merged.Select(m => m.ComponentSku).ToArray();
        var matchingProducts = await dbContext.Products
            .AsNoTracking()
            .Where(p => requestedSkus.Contains(p.Sku.ToUpper()))
            .Select(p => new { p.Sku, p.Type })
            .ToListAsync(cancellationToken);

        var productBySku = matchingProducts.ToDictionary(p => p.Sku, StringComparer.OrdinalIgnoreCase);
        var resolved = new List<(string ComponentSku, int Quantity)>(merged.Count);

        foreach (var (componentSku, quantity) in merged)
        {
            if (!productBySku.TryGetValue(componentSku, out var target))
            {
                throw new DomainException(
                    errorCode: "COMBO_COMPONENT_NOT_FOUND",
                    title: "Không tìm thấy thành phần combo",
                    detail: $"Mã SKU thành phần '{componentSku}' không tồn tại trong danh mục.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            if (target.Type == ProductType.Combo)
            {
                throw new DomainException(
                    errorCode: "INVALID_COMBO_COMPONENT_TYPE",
                    title: "Không thể lồng combo trong combo",
                    detail: $"Thành phần '{target.Sku}' phải là Túi lẻ hoặc Bơm hút.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            resolved.Add((target.Sku, quantity));
        }

        return resolved;
    }

    private static AdminProductSummaryDto ToProductSummaryDto(
        Product product,
        IReadOnlyDictionary<string, Product>? catalogBySku = null)
    {
        var effectiveStock = catalogBySku is not null
            ? InventoryStockCalculator.ComputeEffectiveStock(product, catalogBySku).AvailableStock
            : product.StockQuantity;
        var isPurchasable = InventoryStockCalculator.IsEffectivePurchasable(product, effectiveStock);

        IReadOnlyList<AdminComboComponentDto>? comboComponents = null;
        if (product.Type == ProductType.Combo && product.ComboComponents.Count > 0)
        {
            comboComponents = product.ComboComponents
                .OrderBy(c => c.SortOrder)
                .Select(c =>
                {
                    Product? component = null;
                    if (catalogBySku is not null)
                    {
                        catalogBySku.TryGetValue(c.ComponentSku, out component);
                    }
                    component ??= c.ComponentProduct;

                    return new AdminComboComponentDto(
                        Sku: c.ComponentSku,
                        Slug: component?.Slug ?? string.Empty,
                        Name: component?.Name ?? c.ComponentSku,
                        Type: component?.Type ?? ProductType.SingleBag,
                        DimensionsLabel: component?.DimensionsLabel,
                        Quantity: c.Quantity,
                        SortOrder: c.SortOrder);
                })
                .ToList();
        }

        return new AdminProductSummaryDto(
            Id: product.Id,
            Sku: product.Sku,
            Slug: product.Slug,
            Name: product.Name,
            Type: product.Type,
            DimensionsLabel: product.DimensionsLabel,
            PriceVnd: product.PriceVnd,
            IsSamplePrice: product.IsSamplePrice,
            SaleStatus: product.SaleStatus,
            IsPurchasable: isPurchasable,
            DisplayOrder: product.DisplayOrder,
            UpdatedAtUtc: product.UpdatedAtUtc,
            PrimaryImageUrl: product.Images
                .OrderByDescending(i => i.IsPrimary)
                .ThenBy(i => i.SortOrder)
                .Select(i => i.ImageUrl)
                .FirstOrDefault(),
            StockQuantity: effectiveStock,
            LowStockThreshold: product.LowStockThreshold,
            ShortDescription: product.ShortDescription,
            UsageNeeds: product.UsageNeeds,
            ComboComponents: comboComponents);
    }

    private static AdminProductDetailDto ToProductDetailDto(
        Product product,
        IReadOnlyDictionary<string, Product>? catalogBySku = null)
    {
        var effectiveStock = catalogBySku is not null
            ? InventoryStockCalculator.ComputeEffectiveStock(product, catalogBySku).AvailableStock
            : product.StockQuantity;
        var isPurchasable = InventoryStockCalculator.IsEffectivePurchasable(product, effectiveStock);

        return new AdminProductDetailDto(
            Id: product.Id,
            Sku: product.Sku,
            Slug: product.Slug,
            Name: product.Name,
            Type: product.Type,
            UsageNeeds: product.UsageNeeds,
            DimensionsLabel: product.DimensionsLabel,
            ShortDescription: product.ShortDescription,
            Description: product.Description,
            UsageGuide: product.UsageGuide,
            WarrantyInfo: product.WarrantyInfo,
            PriceVnd: product.PriceVnd,
            IsSamplePrice: product.IsSamplePrice,
            SaleStatus: product.SaleStatus,
            IsPurchasable: isPurchasable,
            DisplayOrder: product.DisplayOrder,
            CreatedAtUtc: product.CreatedAtUtc,
            UpdatedAtUtc: product.UpdatedAtUtc,
            Images: product.Images
                .OrderBy(i => i.SortOrder)
                .Select(i => new AdminProductImageDto(
                    Id: i.Id,
                    ImageUrl: i.ImageUrl,
                    AltText: i.AltText,
                    SortOrder: i.SortOrder,
                    IsPrimary: i.IsPrimary))
                .ToList(),
            ComboComponents: product.ComboComponents
                .OrderBy(c => c.SortOrder)
                .Select(c => new AdminComboComponentDto(
                    Sku: c.ComponentSku,
                    Slug: c.ComponentProduct.Slug,
                    Name: c.ComponentProduct.Name,
                    Type: c.ComponentProduct.Type,
                    DimensionsLabel: c.ComponentProduct.DimensionsLabel,
                    Quantity: c.Quantity,
                    SortOrder: c.SortOrder))
                .ToList(),
            StockQuantity: effectiveStock,
            LowStockThreshold: product.LowStockThreshold,
            SuitableItems: CmsJson.ParseSuitableItems(product.SuitableItemsJson),
            DetailTabs: CmsJson.ParseDetailTabs(product.DetailTabsJson));
    }

    private sealed record ValidatedProductInput(
        string Sku,
        string Slug,
        string Name,
        ProductType Type,
        string[] UsageNeeds,
        string? DimensionsLabel,
        string? ShortDescription,
        string? Description,
        string? UsageGuide,
        string? WarrantyInfo,
        long? PriceVnd,
        bool IsSamplePrice,
        ProductSaleStatus SaleStatus,
        int DisplayOrder,
        int? StockQuantity,
        int? LowStockThreshold,
        IReadOnlyList<ProductSuitableItemDto> SuitableItems,
        IReadOnlyList<ProductDetailTabDto> DetailTabs);
}
