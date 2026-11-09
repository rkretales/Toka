namespace Toka.Api.Features.Menu;

public enum SetMenuKind
{
    Kaiseki,
    Omakase,
}

/// <summary>A fixed sequence of Courses sold at one price per guest (R4).</summary>
public sealed class SetMenu
{
    private readonly List<Course> _courses = [];

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public required LocalizedText Name { get; set; }

    public required LocalizedText Description { get; set; }

    public SetMenuKind Kind { get; set; }

    public decimal GrossPricePerGuest { get; set; }

    public string VatCategoryCode { get; set; } = Settings.VatCategory.Food;

    public bool IsArchived { get; set; }

    /// <summary>In serving order: a database returns the rows of a collection in no promised order.</summary>
    public IReadOnlyList<Course> Courses => [.. _courses.OrderBy(c => c.Position)];

    /// <summary>Replaces the Courses with these Dishes, numbered from 1 in the order given.</summary>
    public void ReplaceCourses(IEnumerable<(Guid DishId, LocalizedText? CourseName)> courses)
    {
        _courses.Clear();
        _courses.AddRange(courses.Select((c, index) => new Course { Position = index + 1, DishId = c.DishId, CourseName = c.CourseName }));
    }

    /// <summary>A Set Menu contains every Allergen of every Dish that serves one of its Courses.</summary>
    public static Allergens AllergensOf(IEnumerable<Dish> courseDishes) =>
        courseDishes.Aggregate(Allergens.None, (all, dish) => all | dish.Allergens);
}

/// <summary>One position in a Set Menu, served by one Dish.</summary>
public sealed class Course
{
    public int Position { get; init; }

    public Guid DishId { get; init; }

    /// <summary>The traditional course name, such as 先付 (appetiser) or 向付 (sashimi).</summary>
    public LocalizedText? CourseName { get; init; }
}
