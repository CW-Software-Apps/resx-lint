using Microsoft.AspNetCore.Http;

namespace ResxLint.Web;

/// <summary>
/// Lets only the tool's own page call its local server. The API reads and writes files on this computer and can
/// install updates, and any website open in the browser can send requests to localhost, so each request is checked:
/// <list type="bullet">
/// <item>the Host must be a loopback name, which stops a site that points its own domain at 127.0.0.1;</item>
/// <item>the Origin, when the browser sends one, must be this same server;</item>
/// <item>Sec-Fetch-Site, when sent, must not say the request came from another site or another local port.</item>
/// </list>
/// Tools such as curl send neither Origin nor Sec-Fetch-Site and keep working.
/// </summary>
static class LocalRequestGuard
{
    public static bool IsAllowed(HostString host, string? origin, string? fetchSite, bool isApi)
    {
        if (host.Host.ToLowerInvariant() is not ("localhost" or "127.0.0.1" or "[::1]")) return false;

        if (!string.IsNullOrEmpty(origin) &&
            !string.Equals(origin, $"http://{host.Value}", StringComparison.OrdinalIgnoreCase)) return false;

        // Following a link to the page itself is fine; only API and hub calls must come from the page.
        return !isApi || string.IsNullOrEmpty(fetchSite) || fetchSite is "same-origin" or "none";
    }

    public static Task Invoke(HttpContext context, RequestDelegate next)
    {
        var request = context.Request;
        var isApi = request.Path.StartsWithSegments("/api") || request.Path.StartsWithSegments("/hubs");

        if (IsAllowed(request.Host, request.Headers.Origin, request.Headers["Sec-Fetch-Site"], isApi))
            return next(context);

        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return context.Response.WriteAsync("resx-lint only accepts requests from its own page.");
    }
}
