using Toka.Api.Features.Guests;
using Toka.Api.Features.Menu;

namespace Toka.UnitTests.Guests;

public sealed class GuestProfileTests
{
    [Theory]
    [InlineData(4, false)]
    [InlineData(5, true)]
    public void Five_visits_in_a_year_make_a_regular(int visits, bool regular)
    {
        GuestStats.IsRegular(visits).ShouldBe(regular);
    }

    [Fact]
    public void Absorbing_a_duplicate_keeps_everything_staff_knew_within_the_column_limits()
    {
        var kept = new GuestProfile { Name = "Mio", Allergies = Allergens.Milk, Notes = new string('a', 1500), Tags = GuestTags.Vip };
        var duplicate = new GuestProfile { Name = "Mio", Allergies = Allergens.Sesame, Notes = new string('b', 1500), Tags = GuestTags.Press, Phone = "+00 1" };

        kept.Absorb(duplicate);

        kept.Allergies.ShouldBe(Allergens.Milk | Allergens.Sesame);
        kept.Tags.ShouldBe(GuestTags.Vip | GuestTags.Press);
        kept.Notes.Length.ShouldBe(GuestProfile.NotesLength);
        kept.Phone.ShouldBe("+00 1");
    }

    [Fact]
    public void An_anonymised_profile_holds_nothing_personal()
    {
        var guest = new GuestProfile { Name = "Mio", Email = "mio@example.com", Phone = "+00 1", Notes = "Window", Allergies = Allergens.Fish, Tags = GuestTags.Vip };

        guest.Anonymise(DateTimeOffset.UnixEpoch);

        (guest.Name, guest.Email, guest.Phone, guest.Notes, guest.Allergies, guest.Tags).ShouldBe((GuestProfile.AnonymisedName, (string?)null, "", "", Allergens.None, GuestTags.None));
    }
}
