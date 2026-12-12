using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace FFS.Api.IntegrationTests;

public sealed class ImportTests(FFSApiFactory factory) : IClassFixture<FFSApiFactory>
{
    private const string Api = "/api/v1/";
    private static readonly DateOnly Expiry = DateOnly.FromDateTime(DateTime.Today).AddYears(1);

    [Fact]
    public async Task A_file_is_saved_whole_or_not_at_all()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var id = NewId();

        var refused = await Errors(await Import(admin, "medicines",
            Medicine($"IMP-{id}-1"), Medicine($"IMP-{id}-2"), Medicine($"IMP-{id}-1")));
        refused.Should().Equal("rows[2]");
        (await Find(admin, $"IMP-{id}-2")).StatusCode.Should().Be(HttpStatusCode.NotFound, "nothing may be kept");

        (await Errors(await Import(admin, "medicines",
            Medicine($"IMP-{id}-1"), Medicine(new string('X', 41)), Medicine(""))))
            .Should().BeEquivalentTo("rows[1].sku", "rows[2].sku");

        (await Data(await Import(admin, "medicines", Medicine($"IMP-{id}-1"), Medicine($"IMP-{id}-2"))))
            .GetProperty("imported").GetInt32().Should().Be(2);
        (await Find(admin, $"IMP-{id}-2")).StatusCode.Should().Be(HttpStatusCode.OK);

        (await Errors(await Import(admin, "medicines", Medicine($"IMP-{id}-1"), Medicine($"IMP-{id}-2"))))
            .Should().Equal("rows[0]", "rows[1]");
    }

    [Fact]
    public async Task Stock_is_added_by_sku_and_every_bad_row_is_named()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var id = NewId();
        var sku = $"STK-{id}";
        await Data(await Import(admin, "medicines", Medicine(sku)));

        (await Errors(await Import(admin, "batches",
            Batch(sku, "A"), Batch("MISSING-" + id, "A"), Batch(sku, "B", DateOnly.FromDateTime(DateTime.Today).AddDays(-2)),
            Batch(sku, " A "))))
            .Should().Equal("rows[1].sku", "rows[2].expiry", "rows[3]");
        (await OnHand(admin, sku)).Should().Be(0);

        await Data(await Import(admin, "batches", Batch(sku.ToLowerInvariant(), "A"), Batch(sku, "B")));
        (await OnHand(admin, sku)).Should().Be(20);
    }

    [Fact]
    public async Task Sending_the_same_patients_twice_does_not_register_them_twice()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var patient = new { name = $"Imported {NewId()}", age = 40, sex = "Female", phone = "0911000000" };

        await Data(await Import(admin, "patients", patient));
        (await Errors(await Import(admin, "patients", patient))).Should().Equal("rows[0]");
    }

    [Fact]
    public async Task Size_and_permissions_are_checked_before_any_row()
    {
        await factory.PrepareAsync();
        using var guest = factory.CreateClient();
        using var staff = factory.CreateAuthorizedClient(factory.StaffToken);
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);

        (await Import(guest, "patients")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await Import(staff, "medicines", Medicine("NO-" + NewId()))).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await Errors(await Import(admin, "medicines"))).Should().Equal("rows");
        (await Errors(await Import(admin, "medicines",
            Enumerable.Range(0, 501).Select(_ => Medicine("")).ToArray()))).Should().Equal("rows");
    }

    [Fact]
    public async Task A_scan_finds_the_active_medicine_by_barcode_pack_code_or_sku()
    {
        await factory.PrepareAsync();
        using var staff = factory.CreateAuthorizedClient(factory.StaffToken);
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var sku = $"SC/{NewId()}";
        var barcode = "590" + Random.Shared.NextInt64(1_000_000_000, 9_999_999_999);
        var id = (await Data(await admin.PostAsJsonAsync(Api + "inventory/medicines", Medicine(sku, barcode))))
            .GetProperty("id").GetGuid();

        foreach (var code in new[] { barcode, "0" + barcode, $"]d2010{barcode}1728013110LOT7", sku.ToLowerInvariant() })
        {
            (await Data(await Find(staff, code))).GetProperty("medicine").GetProperty("id").GetGuid()
                .Should().Be(id, code);
        }

        (await Find(staff, "nothing-has-this")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await admin.DeleteAsync(Api + $"inventory/medicines/{id}")).EnsureSuccessStatusCode();
        (await Find(staff, barcode)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task A_prescription_is_checked_against_the_shipped_interaction_list()
    {
        await factory.PrepareAsync();
        using var admin = factory.CreateAuthorizedClient(factory.AdminToken);
        var id = NewId();
        async Task<Guid> Add(string path, object body) =>
            (await Data(await admin.PostAsJsonAsync(Api + path, body))).GetProperty("id").GetGuid();

        var warfarin = await Add("inventory/medicines", Medicine($"W-{id}", generic: "Warfarin sodium"));
        var ibuprofen = await Add("inventory/medicines", Medicine($"I-{id}", generic: "Ibuprofen"));
        var prescription = await Add("dispensing/prescriptions", new
        {
            patientId = await Add("dispensing/patients", new { name = "Interaction patient", age = 60, sex = "Male" }),
            doctorId = await Add("dispensing/doctors", new { name = "Prescriber", specialty = "General", licence = $"L-{id}" }),
            issuedAt = DateOnly.FromDateTime(DateTime.Today),
            lines = new[] { new { medicineId = warfarin, quantity = 1 }, new { medicineId = ibuprofen, quantity = 1 } }
        });

        var warnings = await Data(await admin.GetAsync(Api + $"dispensing/prescriptions/{prescription}/interactions"));
        warnings.EnumerateArray().Should().Contain(x =>
            x.GetProperty("level").GetString() == "danger" &&
            x.GetProperty("title").GetString()!.StartsWith("Interaction: "));
    }

    private static string NewId() => Guid.NewGuid().ToString("N")[..8];

    private static object Medicine(string sku, string barcode = "", string generic = "Imported medicine") => new
    {
        generic, form = "Tablet", strength = "10 mg", schedule = "OTC", sku, barcode, unitPrice = 10m, costPrice = 4m
    };

    private static object Batch(string sku, string batchNo, DateOnly? expiry = null) =>
        new { sku, batchNo, expiry = expiry ?? Expiry, quantity = 10, unitCost = 4m, location = "A1" };

    private static Task<HttpResponseMessage> Import(HttpClient client, string kind, params object[] rows) =>
        client.PostAsJsonAsync(Api + "import/" + kind, new { rows });

    private static Task<HttpResponseMessage> Find(HttpClient client, string code) =>
        client.GetAsync(Api + "inventory/medicines/by-barcode?code=" + Uri.EscapeDataString(code));

    private static async Task<int> OnHand(HttpClient client, string sku) =>
        (await Data(await Find(client, sku))).GetProperty("medicine").GetProperty("onHand").GetInt32();

    private static async Task<string[]> Errors(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest, body);
        using var json = JsonDocument.Parse(body);
        return json.RootElement.GetProperty("errors").EnumerateArray()
            .Select(x => x.GetProperty("field").GetString()!).ToArray();
    }

    private static async Task<JsonElement> Data(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue("{0}: {1}", response.StatusCode, body);
        using var json = JsonDocument.Parse(body);
        return json.RootElement.GetProperty("data").Clone();
    }
}
