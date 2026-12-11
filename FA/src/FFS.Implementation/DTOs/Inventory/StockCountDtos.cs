using System.ComponentModel.DataAnnotations;

namespace FFS.Implementation.DTOs.Inventory;

public sealed record StartStockCountRequest(
    Guid? BranchId,
    [MinLength(1), MaxLength(200)] IReadOnlyList<Guid> BatchIds,
    [MaxLength(500)] string? Note);

public sealed record StockCountQuantity(Guid BatchId, [Range(0, int.MaxValue)] int Counted);
public sealed record StockCountProgress(Guid BatchId, [Range(0, int.MaxValue)] int? Counted);
public sealed record SaveStockCountLinesRequest([MinLength(1), MaxLength(200)] IReadOnlyList<StockCountProgress> Lines);

public sealed record SubmitStockCountRequest([MinLength(1), MaxLength(200)] IReadOnlyList<StockCountQuantity> Lines);

public sealed record StockCountLineDto(Guid BatchId, string BatchNo, string MedicineName, int Expected, int? Counted);

public sealed record StockCountDto(
    Guid Id, string Number, Guid BranchId, string BranchName, string Status, string Note,
    DateTimeOffset StartedAt, DateTimeOffset? SubmittedAt, DateTimeOffset? ApprovedAt,
    IReadOnlyList<StockCountLineDto> Lines);
