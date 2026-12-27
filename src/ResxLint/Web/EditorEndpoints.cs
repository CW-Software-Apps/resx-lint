using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using ResxLint.Models;
using ResxLint.Services;

namespace ResxLint.Web;

record NewLanguageRequest(string ResxFile, string Code);

/// <summary>
/// API used only by the web editor: folder picker, new language, new key and where each key is used.
/// Errors come back as <c>{ error }</c> with status 400, the format js/api.js shows to the user.
/// </summary>
static class EditorEndpoints
{
    public static void MapEditorEndpoints(this IEndpointRouteBuilder api)
    {
        api.MapGet("/project/folders", (string? path) => Try(() => FolderBrowser.List(path)));

        api.MapGet("/project/usages", (string projectDir, string resxFile) =>
            Try(() => KeyUsageScanner.UsagesByKey(projectDir, resxFile)));

        api.MapPost("/translate/language", (NewLanguageRequest req) =>
            Try(() => new { code = LanguageFileService.Create(req.ResxFile, req.Code) }));

        // Same service as the add-key command, so a key that differs only in casing is refused here too.
        api.MapPost("/translate/key", (AddKeyRequest req) =>
            Try(() =>
            {
                var result = AddKeyService.Run(req);
                return result.Success ? result : throw new ArgumentException(result.Error);
            }));
    }

    static IResult Try<T>(Func<T> action)
    {
        try
        {
            return Results.Ok(action());
        }
        catch (Exception ex) when (ex is ArgumentException or IOException or UnauthorizedAccessException
            or InvalidDataException or NotSupportedException or System.Xml.XmlException)
        {
            return Results.BadRequest(new { error = ex.Message });
        }
    }
}
