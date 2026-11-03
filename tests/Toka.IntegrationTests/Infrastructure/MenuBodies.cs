namespace Toka.IntegrationTests.Infrastructure;

public sealed record MoneyBody(decimal Amount, string Currency);

public sealed record TextBody(string En, string Ja);

public sealed record SectionBody(Guid Id, TextBody Name, string Kind);

public sealed record DishBody(
    Guid Id,
    Guid SectionId,
    TextBody Name,
    TextBody Description,
    MoneyBody GrossPrice,
    MoneyBody NetPrice,
    string VatCategory,
    List<string> Allergens,
    List<string> Channels,
    bool IsArchived);
