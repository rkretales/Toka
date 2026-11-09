using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Toka.Api.Common;
using Toka.Api.Features.Staff;
using Toka.Api.Platform.Data;
using Toka.Api.Platform.Errors;
using static Toka.Api.Features.Menu.MenuEndpoints;

namespace Toka.Api.Features.Menu;

public static class SetMenuEndpoints
{
    public sealed record CourseRequest(Guid DishId, TextDto? CourseName);

    public sealed record SetMenuRequest(
        [property: Required] TextDto Name,
        DescriptionDto? Description,
        SetMenuKind Kind,
        [property: Range(typeof(decimal), "0.01", "100000")] decimal GrossPricePerGuest,
        [property: Required, MinLength(1)] CourseRequest[] Courses,
        string? VatCategory = null);

    public sealed record CourseResponse(int Position, LocalizedText? CourseName, DishResponse Dish);

    public sealed record SetMenuResponse(
        Guid Id,
        LocalizedText Name,
        LocalizedText Description,
        SetMenuKind Kind,
        Money GrossPricePerGuest,
        Money NetPricePerGuest,
        string VatCategory,
        IReadOnlyList<string> Allergens,
        IReadOnlyList<CourseResponse> Courses);

    public static IEndpointRouteBuilder MapSetMenuEndpoints(this IEndpointRouteBuilder routes)
    {
        var setMenus = routes.MapGroup("/api/staff/menu/set-menus").WithTags("Menu").RequireAuthorization(StaffPolicies.Manage);

        setMenus.MapGet("/", ListAsync);
        setMenus.MapPost("/", CreateAsync);
        setMenus.MapPut("/{id:guid}", UpdateAsync);
        setMenus.MapDelete("/{id:guid}", ArchiveAsync);

        return routes;
    }

    private static async Task<Ok<List<SetMenuResponse>>> ListAsync(TokaDbContext db, CancellationToken ct)
    {
        var setMenus = await db.SetMenus.AsNoTracking().Where(s => !s.IsArchived).OrderBy(s => s.GrossPricePerGuest).ToListAsync(ct);
        return TypedResults.Ok(await ToResponsesAsync(setMenus, db, ct));
    }

    private static async Task<IResult> CreateAsync(SetMenuRequest request, TokaDbContext db, MenuChanges changes, CancellationToken ct)
    {
        var setMenu = new SetMenu { Name = request.Name.ToText(), Description = LocalizedText.Empty };
        if (await ApplyAsync(setMenu, request, db, ct) is { } invalid)
        {
            return invalid;
        }

        db.SetMenus.Add(setMenu);
        await db.SaveChangesAsync(ct);
        await changes.PublishAsync(ct);
        var response = (await ToResponsesAsync([setMenu], db, ct)).Single();
        return TypedResults.Created($"/api/staff/menu/set-menus/{setMenu.Id}", response);
    }

    private static async Task<IResult> UpdateAsync(Guid id, SetMenuRequest request, TokaDbContext db, MenuChanges changes, CancellationToken ct)
    {
        var setMenu = await db.SetMenus.SingleOrDefaultAsync(s => s.Id == id, ct);
        if (setMenu is null)
        {
            return Problems.NotFound("menu.set_menu_not_found", "There is no set menu with that id.");
        }

        if (await ApplyAsync(setMenu, request, db, ct) is { } invalid)
        {
            return invalid;
        }

        await db.SaveChangesAsync(ct);
        await changes.PublishAsync(ct);
        return TypedResults.Ok((await ToResponsesAsync([setMenu], db, ct)).Single());
    }

    private static async Task<IResult> ArchiveAsync(Guid id, TokaDbContext db, MenuChanges changes, CancellationToken ct)
    {
        var archived = await db.SetMenus.Where(s => s.Id == id).ExecuteUpdateAsync(s => s.SetProperty(m => m.IsArchived, true), ct);
        if (archived == 0)
        {
            return Problems.NotFound("menu.set_menu_not_found", "There is no set menu with that id.");
        }

        await changes.PublishAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<IResult?> ApplyAsync(SetMenu setMenu, SetMenuRequest request, TokaDbContext db, CancellationToken ct)
    {
        var dishIds = request.Courses.Select(c => c.DishId).Distinct().ToList();
        var available = await db.Dishes.Where(d => dishIds.Contains(d.Id) && !d.IsArchived).Select(d => d.Id).ToListAsync(ct);
        var missing = dishIds.Except(available).ToList();
        if (missing.Count > 0)
        {
            return Problems.Validation("courses", "Every course must be served by a dish that is on the menu.");
        }

        // Unsaid, a set menu keeps its category (food when new); a pairing menu may be sold as alcohol.
        if (request.VatCategory is { } vat && !await db.VatCategories.AnyAsync(c => c.Code == vat, ct))
        {
            return Problems.Validation("vatCategory", $"'{vat}' is not a VAT category.");
        }

        if (request.VatCategory is { } category)
        {
            setMenu.VatCategoryCode = category;
        }

        setMenu.Name = request.Name.ToText();
        setMenu.Description = request.Description?.ToText() ?? LocalizedText.Empty;
        setMenu.Kind = request.Kind;
        setMenu.GrossPricePerGuest = request.GrossPricePerGuest;
        setMenu.ReplaceCourses(request.Courses.Select(c => (c.DishId, c.CourseName?.ToText())));
        return null;
    }

    private static async Task<List<SetMenuResponse>> ToResponsesAsync(IReadOnlyCollection<SetMenu> setMenus, TokaDbContext db, CancellationToken ct)
    {
        var pricing = await DishPricing.LoadAsync(db, ct);
        var dishIds = setMenus.SelectMany(s => s.Courses).Select(c => c.DishId).Distinct().ToList();
        var dishes = await db.Dishes.AsNoTracking().Where(d => dishIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, ct);

        return [.. setMenus.Select(setMenu =>
        {
            var price = pricing.Price(setMenu.GrossPricePerGuest, setMenu.VatCategoryCode);
            var courseDishes = setMenu.Courses.Select(c => dishes[c.DishId]).ToList();
            return new SetMenuResponse(
                setMenu.Id,
                setMenu.Name,
                setMenu.Description,
                setMenu.Kind,
                price.Gross,
                price.Net,
                setMenu.VatCategoryCode,
                SetMenu.AllergensOf(courseDishes).ToCodes(),
                [.. setMenu.Courses.Select(c => new CourseResponse(c.Position, c.CourseName, pricing.ToResponse(dishes[c.DishId])))]);
        })];
    }
}
