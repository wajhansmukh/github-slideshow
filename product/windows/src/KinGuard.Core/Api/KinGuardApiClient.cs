using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using KinGuard.Core.Contract;
using KinGuard.Core.Time;

namespace KinGuard.Core.Api;

public class KinGuardApiException : Exception
{
    public HttpStatusCode? Status { get; }
    public KinGuardApiException(string message, HttpStatusCode? status = null, Exception? inner = null) : base(message, inner) => Status = status;
}

/// <summary>The device token was rejected (device removed by parent, or token revoked). Agent should re-pair.</summary>
public sealed class DeviceUnauthorizedException : KinGuardApiException
{
    public DeviceUnauthorizedException() : base("device token rejected", HttpStatusCode.Unauthorized) { }
}

/// <summary>REST client for the device endpoints in CONTRACT.md (prefix /v1).</summary>
public sealed class KinGuardApiClient
{
    private readonly HttpClient _http;
    private readonly Uri _base;
    private readonly Func<string?> _token;
    private readonly ClockGuard? _clock;

    /// <summary>Raised when a server Date header shows the wall clock is off (→ tamper clock_changed).</summary>
    public event Action<ClockAnomaly>? ClockAnomaly;

    /// <param name="baseUrl">e.g. https://api.kinguard.example/ — "/v1/..." is appended.</param>
    public KinGuardApiClient(HttpClient http, Uri baseUrl, Func<string?> deviceToken, ClockGuard? clock = null)
    {
        _http = http;
        _base = baseUrl.AbsoluteUri.EndsWith('/') ? baseUrl : new Uri(baseUrl.AbsoluteUri + "/");
        _token = deviceToken;
        _clock = clock;
    }

    public Uri BaseUrl => _base;

    public Task<PairResponse> PairAsync(PairRequest request, CancellationToken ct = default) =>
        SendAsync<PairResponse>(HttpMethod.Post, "v1/devices/pair", request, authenticated: false, ct);

    public async Task<int> PostEventsAsync(IReadOnlyList<Event> events, CancellationToken ct = default) =>
        (await SendAsync<EventsAccepted>(HttpMethod.Post, "v1/devices/events", new EventsBatch(events), authenticated: true, ct)).Accepted;

    public Task<Policy> GetPolicyAsync(CancellationToken ct = default) =>
        SendAsync<Policy>(HttpMethod.Get, "v1/devices/policy", null, authenticated: true, ct);

    /// <summary>wss://host/v1/devices/ws?token=… (https→wss, http→ws).</summary>
    public Uri DeviceWebSocketUri(string token)
    {
        var b = new UriBuilder(new Uri(_base, "v1/devices/ws"))
        {
            Scheme = _base.Scheme == Uri.UriSchemeHttp ? "ws" : "wss",
            Query = "token=" + Uri.EscapeDataString(token),
        };
        if (b.Uri.IsDefaultPort) b.Port = -1;
        return b.Uri;
    }

    private async Task<T> SendAsync<T>(HttpMethod method, string path, object? body, bool authenticated, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(method, new Uri(_base, path));
        if (authenticated)
        {
            var token = _token() ?? throw new DeviceUnauthorizedException();
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }
        if (body is not null) req.Content = JsonContent.Create(body, body.GetType(), options: KinGuardJson.Options);
        req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));

        var sw = Stopwatch.StartNew();
        HttpResponseMessage resp;
        try { resp = await _http.SendAsync(req, ct).ConfigureAwait(false); }
        catch (HttpRequestException e) { throw new KinGuardApiException($"{method} {path} failed: {e.Message}", null, e); }

        using (resp)
        {
            if (_clock is not null && resp.Headers.Date is { } date)
            {
                var anomaly = _clock.OnServerTime(date, sw.Elapsed);
                if (anomaly is not null) ClockAnomaly?.Invoke(anomaly);
            }

            if (resp.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden && authenticated)
                throw new DeviceUnauthorizedException();
            if (!resp.IsSuccessStatusCode)
            {
                var text = await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
                throw new KinGuardApiException($"{method} {path} → {(int)resp.StatusCode}: {Truncate(text, 300)}", resp.StatusCode);
            }
            var result = await resp.Content.ReadFromJsonAsync<T>(KinGuardJson.Options, ct).ConfigureAwait(false);
            return result ?? throw new KinGuardApiException($"{method} {path}: empty body", resp.StatusCode);
        }
    }

    private static string Truncate(string s, int n) => s.Length <= n ? s : s[..n] + "…";
}
