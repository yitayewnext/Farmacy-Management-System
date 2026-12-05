FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY Directory.Build.props ./
COPY src/FFS.Api/FFS.Api.csproj src/FFS.Api/
COPY src/FFS.Implementation/FFS.Implementation.csproj src/FFS.Implementation/
COPY src/FFS.Infrastructure/FFS.Infrastructure.csproj src/FFS.Infrastructure/
COPY src/FFS.Shared/FFS.Shared.csproj src/FFS.Shared/
RUN dotnet restore src/FFS.Api/FFS.Api.csproj

COPY src/ src/
RUN dotnet publish src/FFS.Api/FFS.Api.csproj \
    --configuration Release \
    --output /app/publish \
    --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
COPY --from=build --chown=$APP_UID:$APP_UID /app/publish .
RUN mkdir -p logs App_Data/uploads && chown -R $APP_UID:$APP_UID logs App_Data

ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "FFS.Api.dll"]
