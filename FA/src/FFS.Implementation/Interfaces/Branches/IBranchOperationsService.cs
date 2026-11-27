using FFS.Implementation.DTOs.Branches;
using FFS.Shared.Api;

namespace FFS.Implementation.Interfaces.Branches;

public interface IBranchOperationsService
{
    Task<PagedResult<TransferDto>> ListTransfersAsync(
        PageRequest page,
        string? status,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<TransferDto> GetTransferAsync(Guid id, CancellationToken cancellationToken);

    Task<TransferDto> CreateTransferAsync(
        CreateTransferRequest request,
        CancellationToken cancellationToken);

    Task<TransferDto> ApproveTransferAsync(Guid id, CancellationToken cancellationToken);

    Task<TransferDto> DispatchTransferAsync(Guid id, CancellationToken cancellationToken);

    Task<TransferDto> ReceiveTransferAsync(Guid id, CancellationToken cancellationToken);

    Task<TransferDto> DeclineTransferAsync(
        Guid id,
        DeclineTransferRequest request,
        CancellationToken cancellationToken);

    Task<PagedResult<RequisitionDto>> ListRequisitionsAsync(
        PageRequest page,
        string? status,
        Guid? branchId,
        CancellationToken cancellationToken);

    Task<RequisitionDto> CreateRequisitionAsync(
        CreateRequisitionRequest request,
        CancellationToken cancellationToken);

    Task<RequisitionDto> ApproveRequisitionAsync(Guid id, CancellationToken cancellationToken);

    Task<RequisitionDto> RejectRequisitionAsync(
        Guid id,
        RequisitionDecisionRequest request,
        CancellationToken cancellationToken);
}
