using FFS.Implementation.DTOs.Dispensing;
using FFS.Implementation.Services.Dispensing;
using FluentAssertions;

namespace FFS.UnitTests;

public sealed class DrugInteractionCatalogTests
{
    private static readonly DrugInteractionCatalog Shipped =
        new(Path.Combine(AppContext.BaseDirectory, "drug-interactions.json"));

    private static List<InteractionWarningDto> Check(DrugInteractionCatalog catalog, params string[] generics) =>
        catalog.Check(generics.Select((generic, index) => new PrescribedDrug($"SKU-{index}", generic))).ToList();

    private static DrugInteractionCatalog Load(string json)
    {
        var path = Path.GetTempFileName();
        try
        {
            File.WriteAllText(path, json);
            return new DrugInteractionCatalog(path);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Theory]
    [InlineData("Warfarin sodium", "Ibuprofen", "danger")]
    [InlineData("ISOSORBIDE DINITRATE", "Sildenafil (citrate)", "danger")]
    [InlineData("Amoxicillin", "Sulfamethoxazole/Trimethoprim", null)]
    [InlineData("Methotrexate", "Sulfamethoxazole/Trimethoprim", "danger")]
    [InlineData("Levothyroxine", "Spironolactone", null)]
    [InlineData("Ciprofloxacin", "Atorvastatin calcium", null)]
    [InlineData("Ciprofloxacin", "Calcium carbonate", "warning")]
    [InlineData("Ibuprofen 200mg", "Ibuprofen 400mg", null)]
    [InlineData("Ibuprofen", "Diclofenac", "warning")]
    public void Shipped_list_matches_whole_ingredient_names(string first, string second, string? level)
    {
        foreach (var warnings in new[] { Check(Shipped, first, second), Check(Shipped, second, first) })
        {
            var found = warnings.Where(x => x.Title.StartsWith("Interaction: ")).ToList();
            found.Select(x => x.Level).Should().Equal(level is null ? [] : [level]);
            warnings.Should().ContainSingle(x => x.Title == "Limited interaction check",
                "silence must not look like an all-clear");
        }
    }

    [Fact]
    public void Several_rules_for_one_pair_become_one_warning_at_the_highest_level()
    {
        // Both prolong QT (warning), and the pair also has its own danger rule.
        var found = Check(Shipped, "Domperidone", "Clarithromycin").Where(x => x.Title.StartsWith("Interaction: "));

        var only = found.Should().ContainSingle().Subject;
        only.Level.Should().Be("danger");
        only.Detail.Should().StartWith("Risk of a dangerous heart rhythm.").And.Contain("QT prolongation");
    }

    [Fact]
    public void One_medicine_needs_no_check_and_no_file_says_so()
    {
        Check(Shipped, "Warfarin").Should().BeEmpty();
        Check(new DrugInteractionCatalog(null), "Warfarin", "Ibuprofen")
            .Should().ContainSingle(x => x.Title == "Interaction dataset unavailable");
    }

    [Fact]
    public void A_file_mapped_to_skus_still_works()
    {
        var catalog = Load("""
            {"source":"Own","version":"1","pairs":[
              {"firstSku":"sku-1","secondSku":"SKU-0","severity":"danger","detail":"Avoid."}]}
            """);

        Check(catalog, "A", "B").Should().ContainSingle().Which.Detail.Should().Be("Avoid. Source: Own (1).");
    }

    [Theory]
    [InlineData("""{"first":"a","second":"@missing","severity":"danger","detail":"x"}""")]
    [InlineData("""{"first":"a","second":"a","severity":"danger","detail":"x"}""")]
    [InlineData("""{"first":"a","second":"b","severity":"high","detail":"x"}""")]
    [InlineData("""{"first":"a","secondSku":"b","severity":"danger","detail":"x"}""")]
    [InlineData("""{"first":"a","second":"b","severity":"danger","detail":"x"},{"first":"B","second":"A","severity":"danger","detail":"x"}""")]
    public void A_broken_file_is_refused(string pairs)
    {
        var load = () => Load($$"""{"source":"Own","version":"1","pairs":[{{pairs}}]}""");

        load.Should().Throw<InvalidOperationException>();
    }
}
