using Microsoft.Extensions.Options;
using Store.Core.Domain.Rules;
using Store.Core.Infrastructure.Options;

namespace Store.Core.Infrastructure.Services;

public sealed class DefaultShippingFeeCalculator : IShippingFeeCalculator
{
    private readonly IOptionsMonitor<ShippingOptions> _options;

    public DefaultShippingFeeCalculator(IOptionsMonitor<ShippingOptions> options)
    {
        _options = options;
    }

    public (long? FeeVnd, bool IsSampleFee) Calculate(ShippingDestination? destination, long subtotalVnd)
    {
        if (destination is null || !destination.IsComplete)
        {
            return (null, _options.CurrentValue.IsSampleFee);
        }

        var current = _options.CurrentValue;
        return (current.FlatFeeVnd, current.IsSampleFee);
    }
}
