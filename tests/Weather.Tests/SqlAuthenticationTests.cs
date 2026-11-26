using Microsoft.Data.SqlClient;
using Xunit;

namespace Weather.Tests;

public sealed class SqlAuthenticationTests
{
    [Theory]
    [InlineData(SqlAuthenticationMethod.ActiveDirectoryManagedIdentity)]
    [InlineData(SqlAuthenticationMethod.ActiveDirectoryDefault)]
    public void AzureAuthenticationProviderIsAvailable(SqlAuthenticationMethod method)
    {
        // SqlClient 7 separates Entra authentication into an optional package.
        // Resolve the provider without contacting Azure or reading credentials.
        var provider = SqlAuthenticationProvider.GetProvider(method);

        Assert.NotNull(provider);
        Assert.True(provider.IsSupported(method));
    }
}
