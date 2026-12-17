FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY Store.Core/Store.Core.csproj Store.Core/
COPY Store.Api/Store.Api.csproj Store.Api/
RUN dotnet restore Store.Api/Store.Api.csproj

COPY Store.Core/ Store.Core/
COPY Store.Api/ Store.Api/
COPY --from=wholesale_catalog sample-catalog.json /frontend/src/features/wholesale/sample-catalog.json
RUN dotnet publish Store.Api/Store.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

ENV ASPNETCORE_URLS=http://+:5000 \
    DOTNET_EnableDiagnostics=0 \
    TZ=Asia/Ho_Chi_Minh

RUN mkdir -p /app/storage/uploads/products && chown -R app:app /app

COPY --from=build --chown=app:app /app/publish ./

USER app
EXPOSE 5000

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=10 \
  CMD bash -c 'exec 3<>/dev/tcp/127.0.0.1/5000 && printf "GET /api/health/ready HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n" >&3 && grep -q "200 OK" <&3'

ENTRYPOINT ["dotnet", "Store.Api.dll"]
