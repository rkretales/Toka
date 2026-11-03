namespace Toka.Api.Features.Bookings;

/// <summary>Tōka's room: the Tables and Tatami Rooms, with where they sit on the floor plan.</summary>
public static class Floor
{
    public static readonly Resource[] Resources =
    [
        Table("T1", 2, 6, 6), Table("T2", 2, 6, 20), Table("T3", 2, 6, 34), Table("T4", 2, 6, 48),
        Table("T5", 4, 24, 6), Table("T6", 4, 24, 22), Table("T7", 4, 40, 6), Table("T8", 4, 40, 22),
        Table("T9", 6, 24, 40), Table("T10", 6, 44, 40),
        Room("Ume", 10, 64, 4), Room("Matsu", 10, 64, 32),
    ];

    private static Resource Table(string code, int seats, int x, int y) => new()
    {
        Id = IdFor(code),
        Code = code,
        Area = Area.DiningRoom,
        Seats = seats,
        X = x,
        Y = y,
        Width = seats == 2 ? 8 : seats == 4 ? 12 : 16,
        Height = 8,
    };

    private static Resource Room(string code, int seats, int x, int y) => new()
    {
        Id = IdFor(code),
        Code = code,
        Area = Area.TatamiRoom,
        Seats = seats,
        X = x,
        Y = y,
        Width = 32,
        Height = 24,
    };

    /// <summary>Stable ids so the seeded floor is identical in every database.</summary>
    private static Guid IdFor(string code)
    {
        Span<byte> bytes = stackalloc byte[16];
        System.Text.Encoding.ASCII.GetBytes(code.PadRight(16, '.'), bytes);
        return new Guid(bytes);
    }
}
