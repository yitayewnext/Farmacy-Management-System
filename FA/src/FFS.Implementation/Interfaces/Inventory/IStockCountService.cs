using FFS.Implementation.DTOs.Inventory;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Inventory;

public interface IStockCountService
{
    Task<PagedResult<StockCountDto>> ListAsync(PageRequest page, Guid? branchId, CancellationToken cancellationToken);
    Task<StockCountDto> GetAsync(Guid id, CancellationToken cancellationToken);
    Task<StockCountDto> StartAsync(StartStockCountRequest request, CancellationToken cancellationToken);
    Task<StockCountDto> SaveLinesAsync(Guid id, SaveStockCountLinesRequest request, CancellationToken cancellationToken);
    Task<StockCountDto> SubmitAsync(Guid id, SubmitStockCountRequest request, CancellationToken cancellationToken);
    Task<StockCountDto> ApproveAsync(Guid id, CancellationToken cancellationToken);
    Task<StockCountDto> CancelAsync(Guid id, CancellationToken cancellationToken);
}
