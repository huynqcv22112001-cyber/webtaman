using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Exceptions;
using Store.Core.Infrastructure.Options;

namespace Store.Core.Infrastructure.Shipping;

public sealed record NhanhCreateWaybillCommand(
    string ExternalOrderId,
    string PublicOrderCode,
    string RecipientName,
    string RecipientPhone,
    string ProvinceName,
    string DistrictName,
    string WardName,
    string StreetAddress,
    int? CarrierId,
    string CarrierName,
    int? CarrierServiceId,
    string? CarrierServiceName,
    int WeightGrams,
    int LengthCm,
    int WidthCm,
    int HeightCm,
    long CodAmountVnd,
    long OrderTotalVnd,
    string? CustomerNote,
    IReadOnlyList<NhanhOrderItemPayload> Items);

public sealed record NhanhOrderItemPayload(
    string Sku,
    string Name,
    int Quantity,
    long PriceVnd);

public sealed record NhanhWaybillResult(
    string NhanhOrderId,
    string CarrierCode,
    string CarrierName,
    int? CarrierId,
    string? CarrierServiceName,
    long ShippingFeeVnd,
    string? RawStatusCode,
    string? LabelPrintUrl,
    bool IsSimulated);

public interface INhanhVnClient
{
    Task<NhanhWaybillResult?> FindOrderByExternalIdAsync(string externalOrderId, CancellationToken cancellationToken = default);
    Task<NhanhWaybillResult> CreateWaybillAsync(NhanhCreateWaybillCommand command, CancellationToken cancellationToken = default);
    bool VerifyWebhookToken(string? providedToken);
}

public sealed class NhanhVnClient : INhanhVnClient
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IOptionsMonitor<NhanhVnOptions> _options;
    private readonly ILogger<NhanhVnClient> _logger;

    public NhanhVnClient(
        IHttpClientFactory httpClientFactory,
        IOptionsMonitor<NhanhVnOptions> options,
        ILogger<NhanhVnClient> logger)
    {
        _httpClientFactory = httpClientFactory;
        _options = options;
        _logger = logger;
    }

    public bool VerifyWebhookToken(string? providedToken)
    {
        var secret = _options.CurrentValue.SecretKey;
        if (string.IsNullOrWhiteSpace(secret))
        {
            // When SecretKey is not configured in local dev, allow unsigned local testing webhooks.
            return true;
        }

        if (string.IsNullOrWhiteSpace(providedToken))
        {
            return false;
        }

        var a = Encoding.UTF8.GetBytes(secret.Trim());
        var b = Encoding.UTF8.GetBytes(providedToken.Trim());
        return a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);
    }

    public async Task<NhanhWaybillResult?> FindOrderByExternalIdAsync(
        string externalOrderId,
        CancellationToken cancellationToken = default)
    {
        var cfg = _options.CurrentValue;
        if (!cfg.IsLiveConfigured)
        {
            // In local simulation mode, persistence in StoreDbContext is the source of truth.
            return null;
        }

        var dataJson = JsonSerializer.Serialize(new { id = externalOrderId });
        using var responseDoc = await PostNhanhFormAsync("api/order/index", dataJson, cfg, cancellationToken);
        if (responseDoc is null)
        {
            return null;
        }

        var root = responseDoc.RootElement;
        if (!IsSuccessCode(root))
        {
            return null;
        }

        if (!root.TryGetProperty("data", out var data)
            || !data.TryGetProperty("orders", out var orders)
            || orders.ValueKind != JsonValueKind.Object)
        {
            return null;
        }

        foreach (var prop in orders.EnumerateObject())
        {
            var orderEl = prop.Value;
            var carrierCode = TryGetString(orderEl, "carrierCode");
            if (string.IsNullOrWhiteSpace(carrierCode))
            {
                continue;
            }

            var nhanhOrderId = TryGetString(orderEl, "id") ?? prop.Name;
            var carrierName = TryGetString(orderEl, "carrierName") ?? "Hãng vận chuyển";
            var carrierId = TryGetInt(orderEl, "carrierId");
            var serviceName = TryGetString(orderEl, "serviceName");
            var shipFee = TryGetLong(orderEl, "shipFee") ?? 0L;
            var statusCode = TryGetString(orderEl, "statusCode");

            return new NhanhWaybillResult(
                NhanhOrderId: nhanhOrderId,
                CarrierCode: carrierCode,
                CarrierName: carrierName,
                CarrierId: carrierId,
                CarrierServiceName: serviceName,
                ShippingFeeVnd: shipFee,
                RawStatusCode: statusCode,
                LabelPrintUrl: null,
                IsSimulated: false);
        }

        return null;
    }

    public async Task<NhanhWaybillResult> CreateWaybillAsync(
        NhanhCreateWaybillCommand command,
        CancellationToken cancellationToken = default)
    {
        var cfg = _options.CurrentValue;

        if (!cfg.IsLiveConfigured)
        {
            if (!cfg.UseSandboxSimulation)
            {
                throw new DomainException(
                    errorCode: "NHANHVN_NOT_CONFIGURED",
                    title: "Chưa cấu hình kết nối Nhanh.vn",
                    detail: "Vui lòng cấu hình Store:NhanhVn (AppId, BusinessId, AccessToken) hoặc bật UseSandboxSimulation cho môi trường thử nghiệm.",
                    statusCode: 503);
            }

            return BuildSimulatedWaybill(command);
        }

        var payload = new Dictionary<string, object?>
        {
            ["id"] = command.ExternalOrderId,
            ["depotId"] = int.TryParse(cfg.DepotId, out var depotId) ? depotId : null,
            ["type"] = "Shipping",
            ["customerName"] = command.RecipientName,
            ["customerMobile"] = command.RecipientPhone,
            ["customerAddress"] = command.StreetAddress,
            ["customerCityName"] = command.ProvinceName,
            ["customerDistrictName"] = command.DistrictName,
            ["customerWardLocationName"] = command.WardName,
            // For prepaid VietQR (CodAmountVnd == 0), send moneyTransfer = OrderTotalVnd so carrier COD = 0đ.
            ["moneyTransfer"] = command.CodAmountVnd == 0 ? command.OrderTotalVnd : 0L,
            ["cod"] = command.CodAmountVnd,
            ["carrierId"] = command.CarrierId,
            ["carrierServiceId"] = command.CarrierServiceId,
            ["weight"] = command.WeightGrams,
            ["length"] = command.LengthCm,
            ["width"] = command.WidthCm,
            ["height"] = command.HeightCm,
            ["autoSend"] = 1,
            ["description"] = command.CustomerNote ?? $"Đơn Tâm An {command.PublicOrderCode}",
            ["productList"] = command.Items.Select(i => new
            {
                id = i.Sku,
                code = i.Sku,
                name = i.Name,
                quantity = i.Quantity,
                price = i.PriceVnd
            }).ToArray()
        };

        var dataJson = JsonSerializer.Serialize(payload);
        using var responseDoc = await PostNhanhFormAsync("api/order/add", dataJson, cfg, cancellationToken);
        if (responseDoc is null)
        {
            throw new DomainException(
                errorCode: "NHANHVN_UPSTREAM_UNAVAILABLE",
                title: "Không nhận được phản hồi từ Nhanh.vn",
                detail: "Kết nối tới Nhanh.vn bị gián đoạn. Vui lòng bấm tạo lại — hệ thống sẽ tự tra cứu mã đơn trên Nhanh.vn để tránh tạo trùng vận đơn.",
                statusCode: 502);
        }

        var root = responseDoc.RootElement;
        if (!IsSuccessCode(root))
        {
            var errMsg = ExtractNhanhErrors(root);
            throw new DomainException(
                errorCode: "NHANHVN_CREATE_WAYBILL_FAILED",
                title: "Nhanh.vn từ chối tạo vận đơn",
                detail: string.IsNullOrWhiteSpace(errMsg)
                    ? "Nhanh.vn không thể tạo vận đơn với hãng vận chuyển đã chọn."
                    : errMsg,
                statusCode: 502);
        }

        var data = root.GetProperty("data");
        var nhanhOrderId = TryGetString(data, "orderId")
            ?? TryGetString(data, "id")
            ?? command.ExternalOrderId;
        var carrierCode = TryGetString(data, "carrierCode");

        if (string.IsNullOrWhiteSpace(carrierCode))
        {
            // Sometimes carrierCode is returned via order lookup immediately after creation.
            var lookedUp = await FindOrderByExternalIdAsync(command.ExternalOrderId, cancellationToken);
            if (lookedUp is not null)
            {
                return lookedUp;
            }

            throw new DomainException(
                errorCode: "NHANHVN_MISSING_CARRIER_CODE",
                title: "Nhanh.vn chưa trả mã vận đơn (carrierCode)",
                detail: $"Nhanh.vn đã nhận đơn {nhanhOrderId} nhưng chưa trả mã vận đơn từ hãng. Vui lòng thử lại để hệ thống tra cứu lại mã đơn.",
                statusCode: 502);
        }

        return new NhanhWaybillResult(
            NhanhOrderId: nhanhOrderId,
            CarrierCode: carrierCode,
            CarrierName: TryGetString(data, "carrierName") ?? command.CarrierName,
            CarrierId: TryGetInt(data, "carrierId") ?? command.CarrierId,
            CarrierServiceName: command.CarrierServiceName,
            ShippingFeeVnd: TryGetLong(data, "shipFee") ?? 0L,
            RawStatusCode: "New",
            LabelPrintUrl: TryGetString(data, "printUrl"),
            IsSimulated: false);
    }

    private async Task<JsonDocument?> PostNhanhFormAsync(
        string relativePath,
        string dataJson,
        NhanhVnOptions cfg,
        CancellationToken cancellationToken)
    {
        try
        {
            var client = _httpClientFactory.CreateClient("nhanhvn");
            client.BaseAddress = new Uri(cfg.BaseUrl.TrimEnd('/') + "/");

            using var content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["version"] = string.IsNullOrWhiteSpace(cfg.ApiVersion) ? "2.0" : cfg.ApiVersion,
                ["appId"] = cfg.AppId,
                ["businessId"] = cfg.BusinessId,
                ["accessToken"] = cfg.AccessToken,
                ["data"] = dataJson
            });

            using var response = await client.PostAsync(relativePath, content, cancellationToken);
            var rawBody = await response.Content.ReadAsStringAsync(cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("Nhanh.vn {Path} failed HTTP {Status}: {Body}", relativePath, (int)response.StatusCode, rawBody);
                return null;
            }

            return JsonDocument.Parse(rawBody);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "Nhanh.vn {Path} request threw exception.", relativePath);
            return null;
        }
    }

    private static NhanhWaybillResult BuildSimulatedWaybill(NhanhCreateWaybillCommand command)
    {
        var prefix = ResolveCarrierPrefix(command.CarrierName, command.CarrierId);
        // Deterministic hash from ExternalOrderId so even simulated retries produce the exact same carrierCode.
        var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes($"{prefix}:{command.ExternalOrderId}"));
        var numericCode = BitConverter.ToUInt64(hashBytes, 0) % 100_000_000UL;
        var carrierCode = $"{prefix}{numericCode:D8}VN";
        var nhanhId = $"NH{BitConverter.ToUInt32(hashBytes, 8) % 10_000_000U:D7}";

        return new NhanhWaybillResult(
            NhanhOrderId: nhanhId,
            CarrierCode: carrierCode,
            CarrierName: command.CarrierName,
            CarrierId: command.CarrierId,
            CarrierServiceName: command.CarrierServiceName ?? "Chuẩn",
            ShippingFeeVnd: 30_000L,
            RawStatusCode: "WaybillCreated",
            LabelPrintUrl: null,
            IsSimulated: true);
    }

    private static string ResolveCarrierPrefix(string carrierName, int? carrierId)
    {
        var lower = carrierName.ToLowerInvariant();
        if (lower.Contains("ghtk") || lower.Contains("tiết kiệm") || carrierId == 5)
        {
            return "GHTK";
        }
        if (lower.Contains("j&t") || lower.Contains("jt") || carrierId == 18)
        {
            return "JT";
        }
        if (lower.Contains("viettel") || lower.Contains("vtp") || carrierId == 8)
        {
            return "VTP";
        }
        return "GHN";
    }

    private static bool IsSuccessCode(JsonElement root) =>
        root.TryGetProperty("code", out var codeEl)
        && ((codeEl.ValueKind == JsonValueKind.Number && codeEl.GetInt32() == 1)
            || (codeEl.ValueKind == JsonValueKind.String && codeEl.GetString() == "1"));

    private static string ExtractNhanhErrors(JsonElement root)
    {
        if (!root.TryGetProperty("messages", out var messages))
        {
            return string.Empty;
        }

        if (messages.ValueKind == JsonValueKind.Array)
        {
            return string.Join("; ", messages.EnumerateArray().Select(e => e.GetString()).Where(s => !string.IsNullOrWhiteSpace(s)));
        }

        if (messages.ValueKind == JsonValueKind.String)
        {
            return messages.GetString() ?? string.Empty;
        }

        return messages.ToString();
    }

    private static string? TryGetString(JsonElement el, string propName)
    {
        if (!el.TryGetProperty(propName, out var prop))
        {
            return null;
        }

        return prop.ValueKind switch
        {
            JsonValueKind.String => prop.GetString(),
            JsonValueKind.Number => prop.GetRawText(),
            _ => null
        };
    }

    private static int? TryGetInt(JsonElement el, string propName)
    {
        if (!el.TryGetProperty(propName, out var prop))
        {
            return null;
        }

        if (prop.ValueKind == JsonValueKind.Number && prop.TryGetInt32(out var val))
        {
            return val;
        }

        if (prop.ValueKind == JsonValueKind.String && int.TryParse(prop.GetString(), out val))
        {
            return val;
        }

        return null;
    }

    private static long? TryGetLong(JsonElement el, string propName)
    {
        if (!el.TryGetProperty(propName, out var prop))
        {
            return null;
        }

        if (prop.ValueKind == JsonValueKind.Number && prop.TryGetInt64(out var val))
        {
            return val;
        }

        if (prop.ValueKind == JsonValueKind.String && long.TryParse(prop.GetString(), out val))
        {
            return val;
        }

        return null;
    }
}
