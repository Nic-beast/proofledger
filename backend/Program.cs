using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using ProofLedger.Api.Data;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.WithOrigins("http://localhost:5173")
              .AllowAnyHeader()
              .AllowAnyMethod());
});

var authority = builder.Configuration["Supabase:Authority"]?.TrimEnd('/');
var jwksUrl = builder.Configuration["Supabase:JwksUrl"];
var jwtSecret = builder.Configuration["Supabase:JwtSecret"];
var validIssuer = !string.IsNullOrWhiteSpace(authority) ? authority : null;
var validAudience = builder.Configuration["Supabase:Audience"] ?? "authenticated";

JsonWebKeySet? cachedJwks = null;
DateTime jwksFetchedAt = DateTime.MinValue;
var jwksLock = new object();

builder.Services
    .AddAuthentication("Bearer")
    .AddJwtBearer("Bearer", options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = validIssuer is not null,
            ValidIssuer = validIssuer,
            ValidateAudience = true,
            ValidAudience = validAudience,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            NameClaimType = "sub",
            RoleClaimType = "role",
            IssuerSigningKeyResolver = (token, securityToken, kid, parameters) =>
            {
                var keys = new List<SecurityKey>();

                if (!string.IsNullOrWhiteSpace(jwtSecret))
                {
                    keys.Add(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)));
                }

                var resolvedJwksUrl = !string.IsNullOrWhiteSpace(jwksUrl)
                    ? jwksUrl
                    : (!string.IsNullOrWhiteSpace(authority) ? $"{authority}/.well-known/jwks.json" : null);

                if (!string.IsNullOrWhiteSpace(resolvedJwksUrl))
                {
                    lock (jwksLock)
                    {
                        if (cachedJwks is null || (DateTime.UtcNow - jwksFetchedAt) > TimeSpan.FromHours(1))
                        {
                            using var http = new HttpClient();
                            var json = http.GetStringAsync(resolvedJwksUrl).GetAwaiter().GetResult();
                            cachedJwks = new JsonWebKeySet(json);
                            jwksFetchedAt = DateTime.UtcNow;
                        }
                        keys.AddRange(cachedJwks.GetSigningKeys());
                    }
                }

                return keys;
            }
        };
    });

builder.Services.AddAuthorization();

var app = builder.Build();

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();