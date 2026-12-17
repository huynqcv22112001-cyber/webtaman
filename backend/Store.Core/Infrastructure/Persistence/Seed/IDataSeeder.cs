namespace Store.Core.Infrastructure.Persistence.Seed;

public interface IDataSeeder
{
    Task SeedAsync(CancellationToken cancellationToken = default);
}
