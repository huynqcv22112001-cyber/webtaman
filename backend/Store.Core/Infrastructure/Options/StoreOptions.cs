namespace Store.Core.Infrastructure.Options;

public sealed class GiftRuleOptions
{
    public const string SectionName = "Store:GiftRule";

    public int SingleBagThreshold { get; set; } = 6;
    public string GiftProductSku { get; set; } = "PUMP-HAND";
    public bool AllowMultipleGifts { get; set; } = false;
}

public sealed class ShippingOptions
{
    public const string SectionName = "Store:Shipping";

    public long FlatFeeVnd { get; set; } = 30_000;
    public bool IsSampleFee { get; set; } = true;
}

public sealed class PaymentMethodsOptions
{
    public const string SectionName = "Store:Payments";

    public bool EnableCod { get; set; } = true;
    public bool EnableVietQr { get; set; } = true;
}

public sealed class VietQrOptions
{
    public const string SectionName = "Store:VietQr";

    public string BankBin { get; set; } = string.Empty;
    public string BankName { get; set; } = string.Empty;
    public string AccountNumber { get; set; } = string.Empty;
    public string AccountName { get; set; } = string.Empty;
    public string ImageBaseUrl { get; set; } = "https://img.vietqr.io/image";
    public string Template { get; set; } = "compact2";
}

public sealed class CorsOptions
{
    public const string SectionName = "Cors";

    public string[] AllowedOrigins { get; set; } = [];
}

public sealed class AdminAuthOptions
{
    public const string SectionName = "Store:AdminAuth";

    public string CookieName { get; set; } = "taman_admin_session";
    public int SessionHours { get; set; } = 12;
    public string SeedUsername { get; set; } = string.Empty;
    public string SeedDisplayName { get; set; } = "Quản trị viên Tâm An";
    public string SeedPassword { get; set; } = string.Empty;
}

public sealed class LocalStorageOptions
{
    public const string SectionName = "Storage:Local";

    public string RootPath { get; set; } = "storage/uploads";
    public string RequestPath { get; set; } = "/uploads";
    public long MaxFileSizeBytes { get; set; } = 10 * 1024 * 1024;
}

public sealed class PayOsOptions
{
    public const string SectionName = "Store:PayOs";

    public bool Enabled { get; set; } = false;
    public string ClientId { get; set; } = string.Empty;
    public string ApiKey { get; set; } = string.Empty;
    public string ChecksumKey { get; set; } = string.Empty;
    public string BaseUrl { get; set; } = "https://api-merchant.payos.vn";
    public string ReturnUrl { get; set; } = "http://localhost:5173/tra-cuu-don";
    public string CancelUrl { get; set; } = "http://localhost:5173/tra-cuu-don";

    public bool IsConfigured =>
        Enabled
        && !string.IsNullOrWhiteSpace(ClientId)
        && !string.IsNullOrWhiteSpace(ApiKey)
        && !string.IsNullOrWhiteSpace(ChecksumKey);
}

public sealed class NhanhVnOptions
{
    public const string SectionName = "Store:NhanhVn";

    public bool Enabled { get; set; } = true;
    public string AppId { get; set; } = string.Empty;
    public string BusinessId { get; set; } = string.Empty;
    public string AccessToken { get; set; } = string.Empty;
    public string SecretKey { get; set; } = string.Empty;
    public string DepotId { get; set; } = string.Empty;
    public string BaseUrl { get; set; } = "https://open.nhanh.vn";
    public string ApiVersion { get; set; } = "2.0";
    public bool UseSandboxSimulation { get; set; } = true;
    public string DefaultReconciliationSource { get; set; } = "NhanhVn";

    public bool IsLiveConfigured =>
        Enabled
        && !string.IsNullOrWhiteSpace(AppId)
        && !string.IsNullOrWhiteSpace(BusinessId)
        && !string.IsNullOrWhiteSpace(AccessToken);
}
