using Microsoft.AspNetCore.Http;

namespace Store.Core.Web;

public static class ApiStubResults
{
    public const string FeatureNotImplementedCode = "FEATURE_NOT_IMPLEMENTED";

    public static IResult NotImplemented(string featureName, string endpointDescription)
    {
        return TypedResults.Problem(
            title: "Tính năng chưa được triển khai",
            detail: $"{endpointDescription} đang ở khung nền (scaffold) và sẽ được hoàn thiện ở giai đoạn triển khai tính năng.",
            statusCode: StatusCodes.Status501NotImplemented,
            type: "https://taman.vn/errors/feature-not-implemented",
            extensions: new Dictionary<string, object?>
            {
                ["errorCode"] = FeatureNotImplementedCode,
                ["feature"] = featureName
            });
    }
}
