using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Store.Api.Features.Checkout;
using Store.Api.Features.Marketing;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Domain.Exceptions;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Options;
using Store.Core.Infrastructure.Payments;
using Store.Core.Infrastructure.Persistence;
using Store.Core.Web;

namespace Store.Api.Features.Orders;

public sealed class OrdersEndpoints : IEndpoint
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);
    private const string OrderCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/orders")
            .WithTags("Orders");

        group.MapPost(string.Empty, HandleCreateOrderAsync)
            .WithName("CreateOrder")
            .WithSummary("Create a new retail order with server-side repricing, idempotency protection, and payment instructions.")
            .Produces<CreateOrderResponse>(StatusCodes.Status201Created)
            .Produces<CreateOrderResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status409Conflict);
    }

    private static async Task<IResult> HandleCreateOrderAsync(
        CreateOrderRequest request,
        HttpContext http,
        MetaEvents meta,
        StoreDbContext dbContext,
        IOrderPricingService pricingService,
        IVietQrService vietQrService,
        IPayOsService payOsService,
        IOptionsMonitor<PaymentMethodsOptions> paymentOptions,
        CancellationToken cancellationToken)
    {
        var idempotencyKey = NormalizeRequired(request.IdempotencyKey, 128, "Khóa chống gửi trùng (idempotencyKey)");
        var recipientName = NormalizeRequired(request.RecipientName, 150, "Họ và tên người nhận");
        var normalizedPhone = NormalizeAndValidateVietnamesePhone(request.RecipientPhone);

        if (request.ShippingAddress is null)
        {
            throw new DomainException(
                errorCode: "SHIPPING_ADDRESS_REQUIRED",
                title: "Thiếu địa chỉ nhận hàng",
                detail: "Vui lòng nhập đầy đủ địa chỉ nhận hàng trước khi đặt đơn.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var provinceName = NormalizeRequired(request.ShippingAddress.ProvinceName, 120, "Tỉnh / Thành phố");
        var districtName = NormalizeRequired(request.ShippingAddress.DistrictName, 120, "Quận / Huyện");
        var wardName = NormalizeRequired(request.ShippingAddress.WardName, 120, "Phường / Xã");
        var streetAddress = NormalizeRequired(request.ShippingAddress.StreetAddress, 300, "Số nhà, tên đường");

        var provinceCode = NormalizeCode(request.ShippingAddress.ProvinceCode, provinceName, 32);
        var districtCode = NormalizeCode(request.ShippingAddress.DistrictCode, districtName, 32);
        var wardCode = NormalizeCode(request.ShippingAddress.WardCode, wardName, 32);

        var note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim();
        if (note is not null && note.Length > 1000)
        {
            throw new DomainException(
                errorCode: "VALIDATION_ERROR",
                title: "Ghi chú quá dài",
                detail: "Ghi chú đơn hàng tối đa 1000 ký tự.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (!Enum.IsDefined(request.PaymentMethod))
        {
            throw new DomainException(
                errorCode: "INVALID_PAYMENT_METHOD",
                title: "Phương thức thanh toán không hợp lệ",
                detail: "Chỉ hỗ trợ thanh toán COD hoặc chuyển khoản VietQR.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var payments = paymentOptions.CurrentValue;
        if ((request.PaymentMethod == PaymentMethod.Cod && !payments.EnableCod)
            || (request.PaymentMethod == PaymentMethod.VietQr && !payments.EnableVietQr))
        {
            throw new DomainException(
                errorCode: "PAYMENT_METHOD_DISABLED",
                title: "Phương thức thanh toán đang tạm khóa",
                detail: "Phương thức thanh toán bạn chọn hiện chưa mở. Vui lòng chọn phương thức khác.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var requestedItems = (request.Items ?? [])
            .Select(i => new PricingRequestItem(i.Sku ?? string.Empty, i.Quantity))
            .ToList();

        if (requestedItems.Count == 0)
        {
            throw new DomainException(
                errorCode: "CART_EMPTY",
                title: "Giỏ hàng đang trống",
                detail: "Vui lòng chọn ít nhất một sản phẩm để đặt hàng.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var requestHash = ComputeRequestHash(
            requestedItems,
            recipientName,
            normalizedPhone,
            provinceCode,
            provinceName,
            districtCode,
            districtName,
            wardCode,
            wardName,
            streetAddress,
            note,
            request.PaymentMethod,
            request.ConfirmedTotalVnd);

        // Idempotency replay protection
        var existingOrder = await dbContext.Orders
            .AsNoTracking()
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.IdempotencyKey == idempotencyKey, cancellationToken);

        if (existingOrder is not null)
        {
            if (!string.Equals(existingOrder.RequestHash, requestHash, StringComparison.Ordinal))
            {
                throw new DomainException(
                    errorCode: "IDEMPOTENCY_CONFLICT",
                    title: "Xung đột khóa chống gửi trùng",
                    detail: "Đơn hàng vừa có thay đổi so với lần gửi trước. Vui lòng xem lại giỏ hàng và xác nhận lại.",
                    statusCode: StatusCodes.Status409Conflict);
            }

            return TypedResults.Ok(ToCreateOrderResponse(existingOrder, vietQrService, isIdempotentReplay: true));
        }

        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);

        // Lock catalog rows deterministically inside the transaction to prevent concurrent overselling.
        List<Product> catalogProducts;
        if (dbContext.Database.IsNpgsql())
        {
            catalogProducts = await dbContext.Products
                .FromSqlRaw("SELECT * FROM products ORDER BY sku FOR UPDATE")
                .ToListAsync(cancellationToken);
        }
        else
        {
            catalogProducts = await dbContext.Products.ToListAsync(cancellationToken);
        }

        // Load combo recipes so EF fixup wires ComboComponents onto tracked combo products.
        await dbContext.ComboItems.ToListAsync(cancellationToken);

        var catalogBySku = catalogProducts.ToDictionary(
            p => p.Sku,
            p => p,
            StringComparer.OrdinalIgnoreCase);

        var destination = new ShippingDestination(provinceCode, districtCode, wardCode);
        var pricing = pricingService.Calculate(requestedItems, catalogBySku, destination);

        if (!pricing.ShippingFeeVnd.HasValue || !pricing.TotalVnd.HasValue)
        {
            throw new DomainException(
                errorCode: "SHIPPING_FEE_UNAVAILABLE",
                title: "Chưa thể tính phí giao hàng",
                detail: "Vui lòng cung cấp đầy đủ Tỉnh/Thành phố, Quận/Huyện và Phường/Xã.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (pricing.TotalVnd.Value != request.ConfirmedTotalVnd)
        {
            throw new DomainException(
                errorCode: "ORDER_TOTAL_CHANGED",
                title: "Tổng tiền đơn hàng vừa thay đổi",
                detail: $"Tổng tiền mới là {pricing.TotalVnd.Value:N0} ₫ (trước đó: {request.ConfirmedTotalVnd:N0} ₫). Vui lòng xem lại và xác nhận trước khi đặt hàng.",
                statusCode: StatusCodes.Status409Conflict,
                extensions: new Dictionary<string, object?>
                {
                    ["expectedTotalVnd"] = pricing.TotalVnd.Value,
                    ["subtotalVnd"] = pricing.SubtotalVnd,
                    ["shippingFeeVnd"] = pricing.ShippingFeeVnd.Value
                });
        }

        var utcNow = DateTimeOffset.UtcNow;
        var publicOrderCode = await GenerateUniquePublicOrderCodeAsync(dbContext, utcNow, cancellationToken);
        var initialPaymentStatus = OrderStatusTransitions.GetInitialPaymentStatus(request.PaymentMethod);

        // Expand all purchase + gift lines (including Combos) into physical SKU deductions.
        var allOrderLines = pricing.PurchaseLines
            .Concat(pricing.GiftLines)
            .Select(l => (Product: catalogBySku[l.Sku], l.Quantity, l.LineType))
            .ToList();

        var physicalDeductions = InventoryStockCalculator.ExpandPhysicalDemand(allOrderLines, catalogBySku);

        foreach (var demand in physicalDeductions.Values)
        {
            var product = demand.PhysicalProduct;
            if (product.StockQuantity < demand.TotalRequiredQuantity)
            {
                throw new DomainException(
                    errorCode: "INSUFFICIENT_STOCK",
                    title: "Số lượng vượt quá tồn kho linh kiện",
                    detail: $"Linh kiện '{product.Name}' ({product.Sku}) hiện chỉ còn {product.StockQuantity} trong kho, không đủ cho tổng yêu cầu {demand.TotalRequiredQuantity}.",
                    statusCode: StatusCodes.Status409Conflict,
                    extensions: new Dictionary<string, object?>
                    {
                        ["sku"] = product.Sku,
                        ["availableStock"] = product.StockQuantity,
                        ["requestedQuantity"] = demand.TotalRequiredQuantity
                    });
            }

            var stockBefore = product.StockQuantity;
            product.StockQuantity = stockBefore - demand.TotalRequiredQuantity;
            if (product.StockQuantity == 0 && product.SaleStatus == ProductSaleStatus.Available)
            {
                product.SaleStatus = ProductSaleStatus.OutOfStock;
            }
            product.UpdatedAtUtc = utcNow;

            var sourceSummary = string.Join(
                " + ",
                demand.Sources.Select(s =>
                    s.LineType == OrderItemLineType.Gift
                        ? $"{s.SourceQuantity} × {s.SourceSku} (Quà tặng)"
                        : $"{s.SourceQuantity} × {s.SourceSku}"));

            var movementNote = $"Trừ kho đơn {publicOrderCode} ({sourceSummary})";
            if (movementNote.Length > 500)
            {
                movementNote = movementNote[..500];
            }

            dbContext.InventoryMovements.Add(new InventoryMovement
            {
                Id = Guid.NewGuid(),
                ProductId = product.Id,
                ProductSku = product.Sku,
                MovementType = InventoryMovementType.OrderDeduction,
                QuantityDelta = -demand.TotalRequiredQuantity,
                StockBefore = stockBefore,
                StockAfter = product.StockQuantity,
                ReferenceCode = publicOrderCode,
                Note = movementNote,
                CreatedBySource = "storefront",
                CreatedAtUtc = utcNow
            });
        }

        var order = new Order
        {
            Id = Guid.NewGuid(),
            PublicOrderCode = publicOrderCode,
            IdempotencyKey = idempotencyKey,
            RequestHash = requestHash,
            RecipientName = recipientName,
            RecipientPhone = normalizedPhone,
            ProvinceCode = provinceCode,
            ProvinceName = provinceName,
            DistrictCode = districtCode,
            DistrictName = districtName,
            WardCode = wardCode,
            WardName = wardName,
            StreetAddress = streetAddress,
            Note = note,
            PaymentMethod = request.PaymentMethod,
            SubtotalVnd = pricing.SubtotalVnd,
            ShippingFeeVnd = pricing.ShippingFeeVnd.Value,
            TotalVnd = pricing.TotalVnd.Value,
            OperationalStatus = OrderOperationalStatus.New,
            PaymentStatus = initialPaymentStatus,
            CreatedAtUtc = utcNow,
            UpdatedAtUtc = utcNow
        };

        foreach (var line in pricing.PurchaseLines.Concat(pricing.GiftLines))
        {
            order.Items.Add(new OrderItem
            {
                Id = Guid.NewGuid(),
                OrderId = order.Id,
                ProductSku = line.Sku,
                ProductNameSnapshot = line.ProductName,
                UnitPriceVnd = line.UnitPriceVnd,
                Quantity = line.Quantity,
                LineType = line.LineType,
                LineTotalVnd = line.LineTotalVnd
            });
        }

        order.StatusHistory.Add(new OrderStatusHistory
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            Status = OrderOperationalStatus.New,
            RecordedAtUtc = utcNow,
            UpdatedBySource = "storefront",
            Note = request.PaymentMethod == PaymentMethod.VietQr
                ? "Khách hàng tạo đơn trực tuyến (chờ xác nhận chuyển khoản VietQR)"
                : "Khách hàng tạo đơn trực tuyến (COD)"
        });

        order.AdAttributionJson = MetaEvents.Attribution(request.Campaign);
        meta.PreparePurchase(order, request.BrowserMatch, http);

        if (order.PaymentMethod == PaymentMethod.VietQr)
        {
            order.PayOsOrderCode = payOsService.GeneratePayOsOrderCode(order);
        }

        dbContext.Orders.Add(order);
        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        // Create PayOS payment link outside the DB transaction so external latency doesn't hold catalog locks.
        if (order.PaymentMethod == PaymentMethod.VietQr)
        {
            var payOsLink = await payOsService.CreatePaymentLinkAsync(order, cancellationToken);
            if (payOsLink is not null && payOsLink.IsLivePayOs)
            {
                order.PayOsOrderCode = payOsLink.OrderCode;
                order.PayOsPaymentLinkId = payOsLink.PaymentLinkId;
                order.PayOsCheckoutUrl = payOsLink.CheckoutUrl;
                order.PayOsQrCode = payOsLink.QrCode;
                order.UpdatedAtUtc = DateTimeOffset.UtcNow;
                await dbContext.SaveChangesAsync(cancellationToken);
            }
        }

        return TypedResults.Created(
            $"/api/orders/{order.PublicOrderCode}",
            ToCreateOrderResponse(order, vietQrService, isIdempotentReplay: false));
    }

    private static async Task<string> GenerateUniquePublicOrderCodeAsync(
        StoreDbContext dbContext,
        DateTimeOffset utcNow,
        CancellationToken cancellationToken)
    {
        var datePrefix = utcNow.ToOffset(VietnamOffset).ToString("yyyyMMdd");

        for (var attempt = 0; attempt < 10; attempt++)
        {
            var suffixChars = new char[4];
            for (var i = 0; i < suffixChars.Length; i++)
            {
                suffixChars[i] = OrderCodeAlphabet[RandomNumberGenerator.GetInt32(OrderCodeAlphabet.Length)];
            }

            var candidate = $"TA-{datePrefix}-{new string(suffixChars)}";
            var exists = await dbContext.Orders
                .AsNoTracking()
                .AnyAsync(o => o.PublicOrderCode == candidate, cancellationToken);

            if (!exists)
            {
                return candidate;
            }
        }

        return $"TA-{datePrefix}-{Guid.NewGuid():N}"[..20].ToUpperInvariant();
    }

    internal static string NormalizeAndValidateVietnamesePhone(string? rawPhone)
    {
        var digits = Regex.Replace(rawPhone ?? string.Empty, @"\D", string.Empty);
        if (digits.StartsWith("84", StringComparison.Ordinal) && digits.Length == 11)
        {
            digits = "0" + digits[2..];
        }

        if (digits.Length != 10 || !digits.StartsWith('0'))
        {
            throw new DomainException(
                errorCode: "INVALID_PHONE_NUMBER",
                title: "Số điện thoại không hợp lệ",
                detail: "Vui lòng nhập số điện thoại Việt Nam gồm 10 chữ số (ví dụ: 0901234567).",
                statusCode: StatusCodes.Status400BadRequest);
        }

        return digits;
    }

    private static string NormalizeRequired(string? value, int maxLength, string fieldLabel)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(trimmed))
        {
            throw new DomainException(
                errorCode: "VALIDATION_ERROR",
                title: "Thiếu thông tin bắt buộc",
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

    private static string NormalizeCode(string? code, string fallbackName, int maxLength)
    {
        var raw = !string.IsNullOrWhiteSpace(code) ? code.Trim() : fallbackName.Trim();
        var slug = Regex.Replace(raw.ToLowerInvariant(), @"[^a-z0-9]+", "-").Trim('-');
        if (string.IsNullOrEmpty(slug))
        {
            slug = "vn";
        }
        return slug.Length <= maxLength ? slug : slug[..maxLength];
    }

    private static string ComputeRequestHash(
        IReadOnlyList<PricingRequestItem> items,
        string recipientName,
        string recipientPhone,
        string provinceCode,
        string provinceName,
        string districtCode,
        string districtName,
        string wardCode,
        string wardName,
        string streetAddress,
        string? note,
        PaymentMethod paymentMethod,
        long confirmedTotalVnd)
    {
        var canonicalItems = items
            .GroupBy(i => i.Sku.Trim().ToUpperInvariant())
            .OrderBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => new { sku = g.Key, quantity = g.Sum(x => x.Quantity) })
            .ToArray();

        var canonical = new
        {
            items = canonicalItems,
            recipientName,
            recipientPhone,
            provinceCode,
            provinceName,
            districtCode,
            districtName,
            wardCode,
            wardName,
            streetAddress,
            note = note ?? string.Empty,
            paymentMethod = paymentMethod.ToString(),
            confirmedTotalVnd
        };

        var json = JsonSerializer.Serialize(canonical);
        var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes(json));
        return Convert.ToHexString(hashBytes).ToLowerInvariant();
    }

    private static CreateOrderResponse ToCreateOrderResponse(
        Order order,
        IVietQrService vietQrService,
        bool isIdempotentReplay)
    {
        var purchaseLines = order.Items
            .Where(i => i.LineType == OrderItemLineType.Purchase)
            .Select(i => new QuoteLineItemDto(
                Sku: i.ProductSku,
                ProductName: i.ProductNameSnapshot,
                UnitPriceVnd: i.UnitPriceVnd,
                Quantity: i.Quantity,
                LineType: i.LineType,
                LineTotalVnd: i.LineTotalVnd,
                IsSamplePrice: false))
            .ToList();

        var giftLines = order.Items
            .Where(i => i.LineType == OrderItemLineType.Gift)
            .Select(i => new QuoteLineItemDto(
                Sku: i.ProductSku,
                ProductName: i.ProductNameSnapshot,
                UnitPriceVnd: i.UnitPriceVnd,
                Quantity: i.Quantity,
                LineType: i.LineType,
                LineTotalVnd: i.LineTotalVnd,
                IsSamplePrice: false))
            .ToList();

        VietQrInstructionDto? vietQr = null;
        if (order.PaymentMethod == PaymentMethod.VietQr)
        {
            var instruction = vietQrService.BuildInstruction(order.PublicOrderCode, order.TotalVnd);
            vietQr = new VietQrInstructionDto(
                BankBin: instruction.BankBin,
                BankName: instruction.BankName,
                AccountNumber: instruction.AccountNumber,
                AccountName: instruction.AccountName,
                AmountVnd: instruction.AmountVnd,
                TransferContent: instruction.TransferContent,
                QrImageUrl: instruction.QrImageUrl,
                IsConfigured: instruction.IsConfigured,
                PayOsOrderCode: order.PayOsOrderCode,
                PayOsCheckoutUrl: order.PayOsCheckoutUrl,
                PayOsQrCode: order.PayOsQrCode);
        }

        return new CreateOrderResponse(
            PublicOrderCode: order.PublicOrderCode,
            PaymentMethod: order.PaymentMethod,
            OperationalStatus: order.OperationalStatus,
            PaymentStatus: order.PaymentStatus,
            SubtotalVnd: order.SubtotalVnd,
            ShippingFeeVnd: order.ShippingFeeVnd,
            TotalVnd: order.TotalVnd,
            PurchaseLines: purchaseLines,
            GiftLines: giftLines,
            VietQr: vietQr,
            CreatedAtUtc: order.CreatedAtUtc,
            IsIdempotentReplay: isIdempotentReplay,
            PurchaseEventId: order.Id);
    }
}
