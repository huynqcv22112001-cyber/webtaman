using Microsoft.AspNetCore.Routing;

namespace Store.Core.Web;

public interface IEndpoint
{
    void MapEndpoints(IEndpointRouteBuilder app);
}
