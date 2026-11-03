namespace Toka.Api.Features.Bookings;

/// <summary>Chooses which free Tables to push together for a large party (R13, staff only).</summary>
public static class TableCombinations
{
    /// <summary>The set seating the party with the fewest empty seats, then the fewest Tables; null if none can.</summary>
    public static IReadOnlyList<Guid>? Best(IReadOnlyList<(Guid Id, int Seats)> freeTables, int partySize)
    {
        IReadOnlyList<Guid>? best = null;
        (int Spare, int Count) bestScore = (int.MaxValue, int.MaxValue);

        // A restaurant floor has a dozen Tables, so trying every subset (at most 4,096) is instant.
        var count = Math.Min(freeTables.Count, 12);
        for (var mask = 1; mask < 1 << count; mask++)
        {
            var seats = 0;
            var tables = 0;
            for (var i = 0; i < count; i++)
            {
                if ((mask & (1 << i)) != 0)
                {
                    seats += freeTables[i].Seats;
                    tables++;
                }
            }

            var score = (seats - partySize, tables);
            if (seats >= partySize && score.CompareTo(bestScore) < 0)
            {
                bestScore = score;
                best = [.. Enumerable.Range(0, count).Where(i => (mask & (1 << i)) != 0).Select(i => freeTables[i].Id)];
            }
        }

        return best;
    }
}
