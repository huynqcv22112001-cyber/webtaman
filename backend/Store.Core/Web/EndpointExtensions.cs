using System.Reflection;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace Store.Core.Web;

public static class EndpointExtensions
{
    public static IServiceCollection AddStoreEndpoints(this IServiceCollection services, Assembly assembly)
    {
        ArgumentNullException.ThrowIfNull(assembly);

        var endpointTypes = assembly
            .DefinedTypes
            .Where(type => type is { IsAbstract: false, IsInterface: false }
                && typeof(IEndpoint).IsAssignableFrom(type));

        foreach (var endpointType in endpointTypes)
        {
            services.AddTransient(typeof(IEndpoint), endpointType);
        }

        return services;
    }

    public static IEndpointRouteBuilder MapStoreEndpoints(this IEndpointRouteBuilder app, Assembly? assembly = null)
    {
        var endpoints = app.ServiceProvider.GetServices<IEndpoint>().ToList();

        if (endpoints.Count == 0 && assembly is not null)
        {
            endpoints = assembly
                .DefinedTypes
                .Where(type => type is { IsAbstract: false, IsInterface: false }
                    && typeof(IEndpoint).IsAssignableFrom(type))
                .Select(type => (IEndpoint)ActivatorUtilities.CreateInstance(app.ServiceProvider, type))
                .ToList();
        }

        foreach (var endpoint in endpoints)
        {
            endpoint.MapEndpoints(app);
        }

        return app;
    }
}
