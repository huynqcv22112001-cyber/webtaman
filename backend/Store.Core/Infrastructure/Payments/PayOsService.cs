using System.Globalization;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Store.Core.Domain.Entities;
using Store.Core.Infrastructure.Options;

namespace Store.Core.Infrastructure.Payments;

public sealed record PayOsPaymentLinkResult(
    long OrderCode,
    string? PaymentLinkId,
    string? CheckoutUrl,
    string? QrCode,
    bool IsLivePayOs);

public sealed record PayOsWebhookData(
    long OrderCode,
    long Amount,
    string? Description,
    string? AccountNumber,
    string? Reference,
    string? TransactionDateTime,
    string? Currency,
    string? PaymentLinkId,
    string? Code,
    string? Desc,
    string? CounterAccountBankId,
    string? CounterAccountBankName,
    string? CounterAccountName,
    string? CounterAccountNumber,
    string? VirtualAccountName,
    string? VirtualAccountNumber);

public sealed record PayOsWebhookPayload(
    string? Code,
    string? Desc,
    bool Success,
    PayOsWebhookData? Data,
    string? Signature);

public interface IPayOsService
{
    long GeneratePayOsOrderCode(Order order);
    Task<PayOsPaymentLinkResult?> CreatePaymentLinkAsync(Order order, CancellationToken cancellationToken = default);
    bool VerifyWebhookSignature(PayOsWebhookPayload payload);
}

public sealed class PayOsService : IPayOsService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IOptionsMonitor<PayOsOptions> _options;
    private readonly ILogger<PayOsService> _logger;

    public PayOsService(
        IHttpClientFactory httpClientFactory,
        IOptionsMonitor<PayOsOptions> options,
        ILogger<PayOsService> logger)
    {
        _httpClientFactory = httpClientFactory;
        _options = options;
        _logger = logger;
    }

    public long GeneratePayOsOrderCode(Order order)
    {
        if (order.PayOsOrderCode.HasValue && order.PayOsOrderCode.Value > 0)
        {
            return order.PayOsOrderCode.Value;
        }

        // PayOS requires a positive safe integer (<= 9,007,199,254,740,991).
        var epochSeconds = order.CreatedAtUtc.ToUnixTimeSeconds();
        var hashBytes = SHA256.HashData(Encoding.UTF8.GetBytes(order.PublicOrderCode));
        var suffix = BitConverter.ToUInt32(hashBytes, 0) % 100_000;
        return (epochSeconds * 100_000L) + suffix;
    }

    public async Task<PayOsPaymentLinkResult?> CreatePaymentLinkAsync(
        Order order,
        CancellationToken cancellationToken = default)
    {
        var cfg = _options.CurrentValue;
        var orderCode = GeneratePayOsOrderCode(order);

        if (!cfg.IsConfigured)
        {
            return new PayOsPaymentLinkResult(
                OrderCode: orderCode,
                PaymentLinkId: null,
                CheckoutUrl: null,
                QrCode: null,
                IsLivePayOs: false);
        }

        var description = order.PublicOrderCode.Length <= 25
            ? order.PublicOrderCode
            : order.PublicOrderCode[..25];

        var returnUrl = BuildRedirectUrl(cfg.ReturnUrl, order.PublicOrderCode);
        var cancelUrl = BuildRedirectUrl(cfg.CancelUrl, order.PublicOrderCode);

        var signature = ComputeHmacSha256(
            new SortedDictionary<string, string>(StringComparer.Ordinal)
            {
                ["amount"] = order.TotalVnd.ToString(CultureInfo.InvariantCulture),
                ["cancelUrl"] = cancelUrl,
                ["description"] = description,
                ["orderCode"] = orderCode.ToString(CultureInfo.InvariantCulture),
                ["returnUrl"] = returnUrl
            },
            cfg.ChecksumKey);

        var requestBody = new
        {
            orderCode,
            amount = order.TotalVnd,
            description,
            buyerName = order.RecipientName,
            buyerPhone = order.RecipientPhone,
            buyerAddress = $"{order.StreetAddress}, {order.WardName}, {order.DistrictName}, {order.ProvinceName}",
            returnUrl,
            cancelUrl,
            signature
        };

        try
        {
            var client = _httpClientFactory.CreateClient("payos");
            client.BaseAddress = new Uri(cfg.BaseUrl.TrimEnd('/') + "/");

            using var request = new HttpRequestMessage(HttpMethod.Post, "v2/payment-requests");
            request.Headers.Add("x-client-id", cfg.ClientId);
            request.Headers.Add("x-api-key", cfg.ApiKey);
            request.Content = JsonContent.Create(requestBody);

            using var response = await client.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                var body = await response.Content.ReadAsStringAsync(cancellationToken);
                _logger.LogWarning(
                    "PayOS create payment link failed for order {OrderCode}: HTTP {StatusCode} - {Body}",
                    order.PublicOrderCode,
                    (int)response.StatusCode,
                    body);
                return new PayOsPaymentLinkResult(orderCode, null, null, null, IsLivePayOs: false);
            }

            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));
            var root = doc.RootElement;
            if (!root.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object)
            {
                return new PayOsPaymentLinkResult(orderCode, null, null, null, IsLivePayOs: false);
            }

            return new PayOsPaymentLinkResult(
                OrderCode: orderCode,
                PaymentLinkId: data.TryGetProperty("paymentLinkId", out var linkId) ? linkId.GetString() : null,
                CheckoutUrl: data.TryGetProperty("checkoutUrl", out var checkoutUrl) ? checkoutUrl.GetString() : null,
                QrCode: data.TryGetProperty("qrCode", out var qrCode) ? qrCode.GetString() : null,
                IsLivePayOs: true);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "PayOS create payment link threw an exception for order {OrderCode}; falling back to VietQR.", order.PublicOrderCode);
            return new PayOsPaymentLinkResult(orderCode, null, null, null, IsLivePayOs: false);
        }
    }

    public bool VerifyWebhookSignature(PayOsWebhookPayload payload)
    {
        if (payload.Data is null || string.IsNullOrWhiteSpace(payload.Signature))
        {
            return false;
        }

        var checksumKey = _options.CurrentValue.ChecksumKey;
        if (string.IsNullOrWhiteSpace(checksumKey))
        {
            return false;
        }

        var expected = ComputeWebhookDataSignature(payload.Data, checksumKey);
        return FixedTimeEqualsHex(expected, payload.Signature.Trim());
    }

    public static string ComputeWebhookDataSignature(PayOsWebhookData data, string checksumKey)
    {
        var fields = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["accountNumber"] = data.AccountNumber ?? string.Empty,
            ["amount"] = data.Amount.ToString(CultureInfo.InvariantCulture),
            ["code"] = data.Code ?? string.Empty,
            ["counterAccountBankId"] = data.CounterAccountBankId ?? string.Empty,
            ["counterAccountBankName"] = data.CounterAccountBankName ?? string.Empty,
            ["counterAccountName"] = data.CounterAccountName ?? string.Empty,
            ["counterAccountNumber"] = data.CounterAccountNumber ?? string.Empty,
            ["currency"] = data.Currency ?? string.Empty,
            ["desc"] = data.Desc ?? string.Empty,
            ["description"] = data.Description ?? string.Empty,
            ["orderCode"] = data.OrderCode.ToString(CultureInfo.InvariantCulture),
            ["paymentLinkId"] = data.PaymentLinkId ?? string.Empty,
            ["reference"] = data.Reference ?? string.Empty,
            ["transactionDateTime"] = data.TransactionDateTime ?? string.Empty,
            ["virtualAccountName"] = data.VirtualAccountName ?? string.Empty,
            ["virtualAccountNumber"] = data.VirtualAccountNumber ?? string.Empty
        };

        return ComputeHmacSha256(fields, checksumKey);
    }

    public static string ComputeHmacSha256(IDictionary<string, string> sortedFields, string checksumKey)
    {
        var ordered = sortedFields
            .OrderBy(kv => kv.Key, StringComparer.Ordinal)
            .Select(kv => $"{kv.Key}={kv.Value ?? string.Empty}");
        var raw = string.Join('&', ordered);

        var keyBytes = Encoding.UTF8.GetBytes(checksumKey);
        var dataBytes = Encoding.UTF8.GetBytes(raw);
        var hash = HMACSHA256.HashData(keyBytes, dataBytes);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    private static bool FixedTimeEqualsHex(string expectedHex, string providedHex)
    {
        var a = Encoding.UTF8.GetBytes(expectedHex.ToLowerInvariant());
        var b = Encoding.UTF8.GetBytes(providedHex.ToLowerInvariant());
        return a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);
    }

    private static string BuildRedirectUrl(string baseUrl, string publicOrderCode)
    {
        if (string.IsNullOrWhiteSpace(baseUrl))
        {
            return $"http://localhost:5173/tra-cuu-don?code={Uri.EscapeDataString(publicOrderCode)}";
        }

        var separator = baseUrl.Contains('?', StringComparison.Ordinal) ? "&" : "?";
        return $"{baseUrl}{separator}code={Uri.EscapeDataString(publicOrderCode)}";
    }
}
