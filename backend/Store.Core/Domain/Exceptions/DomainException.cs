namespace Store.Core.Domain.Exceptions;

public sealed class DomainException : Exception
{
    public string ErrorCode { get; }
    public int StatusCode { get; }
    public string Title { get; }
    public IReadOnlyDictionary<string, object?>? Extensions { get; }

    public DomainException(
        string errorCode,
        string title,
        string detail,
        int statusCode = 400,
        IReadOnlyDictionary<string, object?>? extensions = null)
        : base(detail)
    {
        ErrorCode = errorCode;
        Title = title;
        StatusCode = statusCode;
        Extensions = extensions;
    }
}
