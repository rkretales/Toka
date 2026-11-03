namespace Toka.Api.Features.Floor;

public static class BillRules
{
    /// <summary>
    /// R25: a Tatami Room's Minimum Spend is measured excluding VAT; a bill below it is topped up by
    /// a line whose net is the shortfall, charged at the given VAT rate. Null when nothing is owed.
    /// </summary>
    public static decimal? MinimumSpendShortfallGross(decimal billNet, decimal minimumNet, decimal ratePercent) =>
        billNet >= minimumNet ? null : Math.Round((minimumNet - billNet) * (1 + (ratePercent / 100m)), 2, MidpointRounding.AwayFromZero);
}
