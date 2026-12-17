using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Store.Core.Domain.Entities;
using Store.Core.Domain.Enums;
using Store.Core.Web;

namespace Store.Api.Features.Marketing;

public sealed record BrowserMatch(string? Fbp, string? Fbc, string? SourceUrl);
public sealed record MetaInput(string Name, Guid Id, MetaData Data, string? Fbp, string? Fbc, string? SourceUrl);
public sealed record MetaData(string[]? Content_ids, string? Content_name, string? Content_type, int? Num_items, long? Value, string? Currency);
public sealed class MetaEvents(IConfiguration config, IHttpClientFactory clients)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };
    public bool Enabled => !string.IsNullOrWhiteSpace(config["META_PIXEL_ID"]) && !string.IsNullOrWhiteSpace(config["META_CAPI_ACCESS_TOKEN"]);
    private static string? Short(string? value, int max) => value is { Length: > 0 } && value.Length <= max ? value : null;

    public static string? Attribution(Dictionary<string,string>? campaign)
    {
        if (campaign == null) return null;
        var safe = campaign.Where(pair => pair.Key is "utm_source" or "utm_medium" or "utm_campaign" or "utm_content" or "utm_term" or "fbclid")
            .Where(pair => Short(pair.Value, 500) != null).ToDictionary();
        return safe.Count == 0 ? null : JsonSerializer.Serialize(safe);
    }
    private static object Build(string name, Guid id, BrowserMatch? match, HttpContext http, object data, Order? order = null)
    {
        var user = new Dictionary<string, object?>();
        void Add(string key, string? value) { if (!string.IsNullOrWhiteSpace(value)) user[key] = value; }
        Add("client_user_agent", Short(http.Request.Headers.UserAgent.ToString(), 1024));
        Add("client_ip_address", http.Connection.RemoteIpAddress?.ToString());
        Add("fbp", Short(match?.Fbp, 255));
        Add("fbc", Short(match?.Fbc, 600));
        if (order != null)
        {
            static string Hash(string s) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(s.Trim().ToLowerInvariant())));
            var names = order.RecipientName.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            Add("ph", Hash("84" + order.RecipientPhone.TrimStart('0')));
            Add("fn", Hash(names[^1])); Add("ln", Hash(names[0]));
            Add("st", Hash(order.ProvinceName.Replace(" ", ""))); Add("country", Hash("vn"));
        }
        var source = Uri.TryCreate(match?.SourceUrl, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http" && uri.UserInfo.Length == 0
            ? uri.GetLeftPart(UriPartial.Path) : $"{http.Request.Scheme}://{http.Request.Host}/";
        return new { event_name = name, event_id = id, event_time = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
            action_source = "website", event_source_url = source, user_data = user, custom_data = data };
    }
    public string BrowserEvent(MetaInput input, HttpContext http) => JsonSerializer.Serialize(
        Build(input.Name, input.Id, new(input.Fbp, input.Fbc, input.SourceUrl), http, input.Data), Json);

    public void PreparePurchase(Order order, BrowserMatch? match, HttpContext http)
    {
        if (!Enabled) return;
        var lines = order.Items.Where(l => l.LineType == OrderItemLineType.Purchase).ToList();
        var data = new { order_id = order.PublicOrderCode, content_ids = lines.Select(l => l.ProductSku),
            num_items = lines.Sum(l => l.Quantity), value = order.TotalVnd, currency = "VND" };
        order.MetaPurchasePayload = JsonSerializer.Serialize(Build("Purchase", order.Id, match, http, data, order), Json);
        order.MetaNextAttemptUtc = DateTimeOffset.UtcNow;
    }
    public async Task<bool> Send(string json, CancellationToken ct)
    {
        var version = config["META_GRAPH_VERSION"] ?? "v25.0";
        using var client = clients.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(8);
        using var payload = JsonDocument.Parse(json);
        using var request = new HttpRequestMessage(HttpMethod.Post, $"https://graph.facebook.com/{version}/{config["META_PIXEL_ID"]}/events");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", config["META_CAPI_ACCESS_TOKEN"]);
        request.Content = JsonContent.Create(new { data = new[] { payload.RootElement }, test_event_code = Short(config["META_TEST_EVENT_CODE"], 100) }, options: Json);
        using var response = await client.SendAsync(request, ct);
        return response.IsSuccessStatusCode;
    }
}
public sealed class MetaEndpoints : IEndpoint
{
    public void MapEndpoints(IEndpointRouteBuilder app)
    {
        app.MapPost("/api/meta/events", async (MetaInput input, MetaEvents meta, HttpContext http, CancellationToken ct) =>
        {
            if (input.Name is not ("PageView" or "ViewContent" or "AddToCart" or "InitiateCheckout") || input.Id == Guid.Empty ||
                input.Data == null || input.Data.Content_ids is { Length: > 150 } || input.Data.Content_ids?.Any(s => s == null || s.Length > 100) == true ||
                input.Data.Content_name?.Length > 250 || input.SourceUrl?.Length > 2000 || input.Data.Value < 0)
                return Results.BadRequest();
            if (!meta.Enabled) return Results.NoContent();
            return await meta.Send(meta.BrowserEvent(input, http), ct) ? Results.NoContent() : Results.StatusCode(502);
        }).RequireRateLimiting("meta");
    }
}
