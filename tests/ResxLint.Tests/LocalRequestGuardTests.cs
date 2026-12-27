using Microsoft.AspNetCore.Http;
using ResxLint.Web;

namespace ResxLint.Tests;

/// <summary>A website open in the same browser must not be able to use the local server.</summary>
public class LocalRequestGuardTests
{
    [Theory]
    [InlineData("localhost:7950", null, null, true)]
    [InlineData("127.0.0.1:7950", null, "none", true)]
    [InlineData("[::1]:7950", null, null, true)]
    [InlineData("localhost:7950", "http://localhost:7950", "same-origin", true)]
    [InlineData("localhost:7950", "https://evil.example", null, false)]
    [InlineData("localhost:7950", "http://localhost:3000", null, false)]
    [InlineData("localhost:7950", "null", null, false)]
    [InlineData("localhost:7950", null, "cross-site", false)]
    [InlineData("evil.example:7950", null, null, false)]
    [InlineData("evil.example:7950", "http://evil.example:7950", "same-origin", false)]
    public void Only_the_own_page_reaches_the_api(string host, string? origin, string? fetchSite, bool allowed) =>
        Assert.Equal(allowed, LocalRequestGuard.IsAllowed(new HostString(host), origin, fetchSite, isApi: true));

    [Fact]
    public void Page_itself_opens_from_a_link_on_another_site() =>
        Assert.True(LocalRequestGuard.IsAllowed(new HostString("localhost:7950"), null, "cross-site", isApi: false));
}
