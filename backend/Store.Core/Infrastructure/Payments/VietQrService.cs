using Microsoft.Extensions.Options;
using Store.Core.Infrastructure.Options;

namespace Store.Core.Infrastructure.Payments;

public sealed record VietQrInstruction(
    string BankBin,
    string BankName,
    string AccountNumber,
    string AccountName,
    long AmountVnd,
    string TransferContent,
    string? QrImageUrl,
    bool IsConfigured);

public interface IVietQrService
{
    VietQrInstruction BuildInstruction(string publicOrderCode, long amountVnd);
}

public sealed class VietQrService : IVietQrService
{
    private readonly IOptionsMonitor<VietQrOptions> _options;

    public VietQrService(IOptionsMonitor<VietQrOptions> options)
    {
        _options = options;
    }

    public VietQrInstruction BuildInstruction(string publicOrderCode, long amountVnd)
    {
        var cfg = _options.CurrentValue;
        var isConfigured =
            !string.IsNullOrWhiteSpace(cfg.BankBin)
            && !string.IsNullOrWhiteSpace(cfg.AccountNumber)
            && !string.IsNullOrWhiteSpace(cfg.AccountName);

        string? qrImageUrl = null;
        if (isConfigured)
        {
            var encodedInfo = Uri.EscapeDataString(publicOrderCode);
            var encodedName = Uri.EscapeDataString(cfg.AccountName);
            var baseUrl = cfg.ImageBaseUrl.TrimEnd('/');
            qrImageUrl = $"{baseUrl}/{cfg.BankBin}-{cfg.AccountNumber}-{cfg.Template}.png?amount={amountVnd}&addInfo={encodedInfo}&accountName={encodedName}";
        }

        return new VietQrInstruction(
            BankBin: cfg.BankBin,
            BankName: cfg.BankName,
            AccountNumber: cfg.AccountNumber,
            AccountName: cfg.AccountName,
            AmountVnd: amountVnd,
            TransferContent: publicOrderCode,
            QrImageUrl: qrImageUrl,
            IsConfigured: isConfigured);
    }
}
