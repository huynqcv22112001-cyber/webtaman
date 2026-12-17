using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Store.Core.Infrastructure.Options;

namespace Store.Core.Web;

public static class LocalStorageExtensions
{
    public static IServiceCollection AddLocalFileStorage(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services.Configure<LocalStorageOptions>(configuration.GetSection(LocalStorageOptions.SectionName));
        return services;
    }

    public static string ResolveLocalStorageRootPath(
        IHostEnvironment environment,
        LocalStorageOptions options)
    {
        var configured = string.IsNullOrWhiteSpace(options.RootPath)
            ? "storage/uploads"
            : options.RootPath.Trim();

        return Path.IsPathRooted(configured)
            ? Path.GetFullPath(configured)
            : Path.GetFullPath(Path.Combine(environment.ContentRootPath, configured));
    }

    public static string NormalizeRequestPath(LocalStorageOptions options)
    {
        var path = string.IsNullOrWhiteSpace(options.RequestPath)
            ? "/uploads"
            : options.RequestPath.Trim();

        if (!path.StartsWith('/'))
        {
            path = "/" + path;
        }

        return path.TrimEnd('/');
    }

    public static WebApplication UseLocalFileStorage(this WebApplication app)
    {
        var options = app.Services.GetRequiredService<IOptions<LocalStorageOptions>>().Value;
        var rootPath = ResolveLocalStorageRootPath(app.Environment, options);
        if (!Directory.Exists(rootPath))
        {
            Directory.CreateDirectory(rootPath);
        }

        var productsPath = Path.Combine(rootPath, "products");
        if (!Directory.Exists(productsPath))
        {
            try
            {
                Directory.CreateDirectory(productsPath);
            }
            catch (IOException)
            {
                // Read-only mount; directory creation is handled by writer service.
            }
            catch (UnauthorizedAccessException)
            {
                // Read-only mount; directory creation is handled by writer service.
            }
        }

        var requestPath = NormalizeRequestPath(options);

        app.UseStaticFiles(new StaticFileOptions
        {
            FileProvider = new PhysicalFileProvider(rootPath),
            RequestPath = new PathString(requestPath),
            OnPrepareResponse = context =>
            {
                context.Context.Response.Headers.CacheControl = "public, max-age=604800";
            }
        });

        return app;
    }
}
