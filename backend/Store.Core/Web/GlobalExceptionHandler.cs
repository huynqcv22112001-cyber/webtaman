using System.Text.Json;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Store.Core.Domain.Exceptions;

namespace Store.Core.Web;

public sealed class GlobalExceptionHandler : IExceptionHandler
{
    private readonly IProblemDetailsService _problemDetailsService;
    private readonly IHostEnvironment _environment;
    private readonly ILogger<GlobalExceptionHandler> _logger;

    public GlobalExceptionHandler(
        IProblemDetailsService problemDetailsService,
        IHostEnvironment environment,
        ILogger<GlobalExceptionHandler> logger)
    {
        _problemDetailsService = problemDetailsService;
        _environment = environment;
        _logger = logger;
    }

    public async ValueTask<bool> TryHandleAsync(
        HttpContext httpContext,
        Exception exception,
        CancellationToken cancellationToken)
    {
        ProblemDetails problemDetails;

        switch (exception)
        {
            case DomainException domainException:
                _logger.LogWarning(
                    domainException,
                    "Domain error {ErrorCode} ({StatusCode}) on {Method} {Path}",
                    domainException.ErrorCode,
                    domainException.StatusCode,
                    httpContext.Request.Method,
                    httpContext.Request.Path);

                problemDetails = new ProblemDetails
                {
                    Status = domainException.StatusCode,
                    Title = domainException.Title,
                    Detail = domainException.Message,
                    Type = $"https://taman.vn/errors/{domainException.ErrorCode.ToLowerInvariant().Replace('_', '-')}",
                    Instance = httpContext.Request.Path
                };
                problemDetails.Extensions["errorCode"] = domainException.ErrorCode;
                problemDetails.Extensions["traceId"] = httpContext.TraceIdentifier;

                if (domainException.Extensions is not null)
                {
                    foreach (var (key, value) in domainException.Extensions)
                    {
                        problemDetails.Extensions[key] = value;
                    }
                }
                break;

            case BadHttpRequestException badRequestException:
                _logger.LogWarning(
                    badRequestException,
                    "Invalid HTTP request ({StatusCode}) on {Method} {Path}",
                    badRequestException.StatusCode,
                    httpContext.Request.Method,
                    httpContext.Request.Path);

                problemDetails = new ProblemDetails
                {
                    Status = badRequestException.StatusCode,
                    Title = "Dữ liệu yêu cầu không hợp lệ",
                    Detail = _environment.IsDevelopment()
                        ? badRequestException.Message
                        : "Nội dung yêu cầu không đúng định dạng.",
                    Type = "https://taman.vn/errors/invalid-request",
                    Instance = httpContext.Request.Path
                };
                problemDetails.Extensions["errorCode"] = "INVALID_REQUEST";
                problemDetails.Extensions["traceId"] = httpContext.TraceIdentifier;
                break;

            default:
                _logger.LogError(
                    exception,
                    "Unhandled exception on {Method} {Path}",
                    httpContext.Request.Method,
                    httpContext.Request.Path);

                problemDetails = new ProblemDetails
                {
                    Status = StatusCodes.Status500InternalServerError,
                    Title = "Đã xảy ra lỗi hệ thống",
                    Detail = _environment.IsDevelopment()
                        ? exception.Message
                        : "Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau.",
                    Type = "https://taman.vn/errors/internal-server-error",
                    Instance = httpContext.Request.Path
                };
                problemDetails.Extensions["errorCode"] = "INTERNAL_SERVER_ERROR";
                problemDetails.Extensions["traceId"] = httpContext.TraceIdentifier;
                break;
        }

        httpContext.Response.StatusCode = problemDetails.Status ?? StatusCodes.Status500InternalServerError;

        var wrote = await _problemDetailsService.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            ProblemDetails = problemDetails,
            Exception = exception
        });

        if (!wrote)
        {
            await httpContext.Response.WriteAsJsonAsync<ProblemDetails>(
                problemDetails,
                options: (JsonSerializerOptions?)null,
                contentType: "application/problem+json",
                cancellationToken: cancellationToken);
        }

        return true;
    }
}
