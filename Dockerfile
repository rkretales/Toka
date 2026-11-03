# syntax=docker/dockerfile:1
# One image for guests, staff and the API (ADR 0010): the API serves the built web app.
#   docker build -t toka .                          → the API with the web app (default target)
#   docker build -t toka-migrations --target migrations .   → applies migrations, seeds demo data when Demo__Enabled=true

FROM node:24-alpine AS web
WORKDIR /web
COPY src/toka.web/package.json src/toka.web/package-lock.json ./
RUN npm ci
COPY src/toka.web/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
# global.json is left out: the image pins the SDK.
COPY Directory.Build.props Directory.Packages.props .editorconfig ./
COPY src/Toka.ServiceDefaults/Toka.ServiceDefaults.csproj src/Toka.ServiceDefaults/
COPY src/Toka.Api/Toka.Api.csproj src/Toka.Api/
COPY src/Toka.MigrationService/Toka.MigrationService.csproj src/Toka.MigrationService/
RUN dotnet restore src/Toka.MigrationService/Toka.MigrationService.csproj
COPY src/Toka.ServiceDefaults/ src/Toka.ServiceDefaults/
COPY src/Toka.Api/ src/Toka.Api/
COPY src/Toka.MigrationService/ src/Toka.MigrationService/
RUN dotnet publish src/Toka.Api/Toka.Api.csproj -c Release -o /out/api --no-restore \
 && dotnet publish src/Toka.MigrationService/Toka.MigrationService.csproj -c Release -o /out/migrations --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS migrations
WORKDIR /app
COPY --from=build /out/migrations ./
USER $APP_UID
ENTRYPOINT ["dotnet", "Toka.MigrationService.dll"]

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS api
WORKDIR /app
COPY --from=build /out/api ./
COPY --from=web /web/dist ./wwwroot
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "Toka.Api.dll"]
