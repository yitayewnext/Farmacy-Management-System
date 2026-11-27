using System.Globalization;
using FFS.Implementation.DTOs.Platform;
using FFS.Infrastructure.Models.Billing;
using FFS.Infrastructure.Models.Dispensing;
using FFS.Infrastructure.Models.Inventory;
using FFS.Shared.Constants;

namespace FFS.Implementation.Services.Platform;

internal static class PlatformMapper
{
    public static MedicineRefDto Medicine(Medicine medicine, int onHand) => new()
    {
        Id = medicine.Id,
        Generic = medicine.Generic,
        Brand = medicine.Brand,
        Form = medicine.Form,
        Strength = medicine.Strength,
        Category = medicine.Category,
        Schedule = medicine.Schedule,
        ControlledSchedule = medicine.ControlledSchedule,
        Sku = medicine.Sku,
        Barcode = medicine.Barcode,
        UnitPrice = medicine.UnitPrice,
        CostPrice = medicine.CostPrice,
        ReorderMin = medicine.ReorderMin,
        ReorderMax = medicine.ReorderMax,
        OnHand = onHand,
        StockState = StockState(onHand, medicine.ReorderMin)
    };

    public static string StockState(int onHand, int reorderMin)
    {
        if (onHand <= 0) return "out";
        return onHand <= reorderMin ? "low" : "in-stock";
    }

    public static string InvoiceStatus(Invoice invoice, DateOnly today) =>
        InvoiceStatus(
            invoice.PatientDue,
            invoice.Paid,
            invoice.DueAt,
            invoice.OnAccount,
            invoice.VoidedAt is not null,
            today);

    public static string InvoiceStatus(
        decimal patientDue,
        decimal paid,
        DateOnly dueAt,
        bool onAccount,
        bool voided,
        DateOnly today)
    {
        if (voided) return "Void";
        if (patientDue == 0m) return "Covered";
        if (paid >= patientDue) return "Paid";
        if (dueAt < today) return "Overdue";
        if (onAccount) return paid > 0m ? "Part paid" : "On account";
        return paid > 0m ? "Part paid" : "Outstanding";
    }

    public static string InvoiceTone(string status) => status switch
    {
        "Paid" or "Covered" => "success",
        "Part paid" => "warning",
        "Overdue" or "Void" => "danger",
        "On account" => "info",
        _ => "neutral"
    };

    public static string ClaimTone(string status) => status switch
    {
        "Paid" or "Approved" => "success",
        ClaimStatuses.PartiallyApproved => "warning",
        ClaimStatuses.Rejected => "danger",
        ClaimStatuses.InReview => "info",
        ClaimStatuses.Submitted => "primary",
        _ => "neutral"
    };

    public static string PrescriptionTone(string status) => status switch
    {
        PrescriptionStatuses.Dispensed => "success",
        PrescriptionStatuses.Partial => "info",
        PrescriptionStatuses.Pending => "warning",
        _ => "neutral"
    };

    public static string PrescriptionStatusLabel(string status) => status switch
    {
        PrescriptionStatuses.Pending => "Awaiting dispensing",
        PrescriptionStatuses.Partial => "Partially dispensed",
        PrescriptionStatuses.Dispensed => "Dispensed",
        _ => "Cancelled"
    };

    public static string TransferTone(string status) => status switch
    {
        TransferStatuses.Requested => "warning",
        TransferStatuses.Approved => "info",
        TransferStatuses.InTransit => "primary",
        TransferStatuses.Received => "success",
        _ => "neutral"
    };

    public static string RequisitionTone(string status) => status switch
    {
        RequisitionStatuses.Approved => "info",
        RequisitionStatuses.Fulfilled => "success",
        RequisitionStatuses.Rejected => "neutral",
        _ => "warning"
    };

    public static string OrderLabel(PurchaseOrderStatusView order) => order.Status switch
    {
        PurchaseOrderStatuses.Sent => "Awaiting delivery",
        PurchaseOrderStatuses.Partial => "Partially received",
        PurchaseOrderStatuses.Received => "Received",
        PurchaseOrderStatuses.Cancelled => "Cancelled",
        _ => "Draft"
    };

    public static string OrderTone(PurchaseOrderStatusView order) => order.Status switch
    {
        PurchaseOrderStatuses.Received => "success",
        PurchaseOrderStatuses.Partial => "warning",
        PurchaseOrderStatuses.Sent => order.Overdue ? "danger" : "info",
        _ => "neutral"
    };

    public static string CreditState(decimal balance, decimal creditLimit)
    {
        if (creditLimit <= 0m) return balance > 0m ? "over" : "ok";
        var used = balance / creditLimit;
        if (used >= 1m) return "over";
        return used >= 0.8m ? "near" : "ok";
    }

    public static decimal ClaimDue(Claim claim) =>
        claim.Approved > 0m ? claim.Approved : claim.Claimed;

    public static string Money(decimal value) =>
        value.ToString("0.00", CultureInfo.InvariantCulture);

    public static string Date(DateOnly date) =>
        date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    public static PatientRefDto? Patient(Patient? patient) => patient is null
        ? null
        : new PatientRefDto
        {
            Id = patient.Id,
            Code = patient.Code,
            Name = patient.Name,
            Phone = patient.Phone
        };
}

internal sealed record PurchaseOrderStatusView(string Status, bool Overdue);
