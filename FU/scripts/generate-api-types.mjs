import { readFile, writeFile } from 'node:fs/promises';

const source = process.argv[2] ?? 'http://localhost:1645/openapi/v1.json';
const document = /^https?:\/\//.test(source)
  ? await fetch(source).then((response) => {
      if (!response.ok) throw new Error(`OpenAPI download failed (${response.status}).`);
      return response.json();
    })
  : JSON.parse(await readFile(source, 'utf8'));

const schemas = document.components.schemas;
const roots = [
  'SupplierDto',
  'SupplierRequest',
  'SetSupplierStatusRequest',
  'PurchaseOrderDto',
  'CreatePurchaseOrderRequest',
  'CancelPurchaseOrderRequest',
  'GoodsReceiptDto',
  'CreateGoodsReceiptRequest',
  'PurchaseReturnDto',
  'CreatePurchaseReturnRequest',
  'CreditPurchaseReturnRequest',
  'ProcurementKpiDto',
  'DoctorDto',
  'DoctorRequest',
  'PatientDto',
  'PatientRequest',
  'PrescriptionDto',
  'CreatePrescriptionRequest',
  'DispenseDto',
  'CreateDispenseRequest',
  'ControlledEntryDto',
  'DispenseReturnDto',
  'CreateDispenseReturnRequest',
  'ReturnableItemDto',
  'InteractionWarningDto',
  'StoredFileDto',
  'PayerDto',
  'PayerRequest',
  'PolicyDto',
  'PolicyRequest',
  'ClaimDto',
  'InvoiceDto',
  'CreateInvoiceRequest',
  'PaymentDto',
  'RecordPaymentRequest',
  'RefundPaymentRequest',
  'CreateInvoiceReturnRequest',
  'InvoiceReturnDto',
  'CustomerAccountDto',
  'CustomerAccountRequest',
  'ChronicMedicationDto',
  'ChronicMedicationRequest',
  'TransferDto',
  'CreateTransferRequest',
  'RequisitionDto',
  'CreateRequisitionRequest',
  'ExpenseDto',
  'ExpenseRequest',
  'SupplierPaymentDto',
  'SupplierPaymentRequest',
  'SupplierLedgerDto',
  'DayCloseDto',
  'CloseDayRequest',
  'ReopenDayRequest',
  'AuditEntryDto',
  'NotificationInboxDto',
  'NotificationActionResult',
  'SearchGroupDto',
  'RecallResultDto',
  'BatchMatchDto',
  'QuarantineResultDto',
  'SalesSummaryDto',
  'MedicineSaleDto',
  'DashboardSummaryDto',
  'MovementRowDto',
  'ControlledReportDto',
  'MarginReportDto',
  'MedicineMarginRowDto',
  'ExpiryReportDto',
  'StockCountDto',
  'StartStockCountRequest',
  'SubmitStockCountRequest',
  'SaveStockCountLinesRequest',
  'UpdateBatchRequest',
  'CancelPurchaseReturnRequest',
  'BackupPreviewDto', 'RestoreResultDto', 'LoginEventDto', 'JobBoardDto', 'OrganizationSettingsDto', 'SupportContactDto', 'NotificationPreferencesDto',
  'UpdatePharmacyRequest', 'UpdateFinanceRequest', 'UpdatePreferencesRequest',
  'UpdateMyProfileRequest', 'UserProfileDto', 'BranchDto', 'BranchRequest',
  'SetBranchStateRequest', 'RoleDto', 'SetRolePermissionsRequest', 'StaffDto',
  'StaffCreatedDto', 'CreateStaffRequest', 'UpdateStaffRequest', 'SetStaffStatusRequest',
  'ShiftDto', 'OpenShiftRequest', 'CloseShiftRequest', 'MedicineDto', 'MedicineDetailDto', 'BatchDto',
  'MedicineImportRequest', 'BatchImportRequest', 'PatientImportRequest', 'ImportResultDto',
  'StockAdjustmentDto', 'InventoryKpiDto', 'ReorderSuggestionDto',
  'CreateMedicineRequest', 'MedicineRequest', 'CreateBatchRequest', 'CreateAdjustmentRequest'
];
const declarations = new Map();

function declare(name) {
  if (declarations.has(name)) return;
  if (!schemas[name]) throw new Error(`Missing OpenAPI schema ${name}.`);
  declarations.set(name, '');
  declarations.set(name, `export type ${name} = ${typescript(schemas[name])};`);
}

function typescript(schema) {
  if (schema.$ref) {
    const name = schema.$ref.split('/').at(-1);
    declare(name);
    return name;
  }
  if (schema.allOf) return schema.allOf.map(typescript).join(' & ');
  if (schema.anyOf || schema.oneOf) return (schema.anyOf ?? schema.oneOf).map(typescript).join(' | ');
  if (schema.enum) return schema.enum.map((value) => JSON.stringify(value)).join(' | ');
  if (Array.isArray(schema.type)) {
    // ASP.NET accepts JSON strings for numbers. Requests and responses here use JSON numbers.
    const types = schema.type.some((type) => type === 'integer' || type === 'number')
      ? schema.type.filter((type) => type !== 'string')
      : schema.type;
    return types.map((type) => typescript({ ...schema, type })).join(' | ');
  }
  if (schema.type === 'integer' || schema.type === 'number') return 'number';
  if (schema.type === 'string' || schema.type === 'boolean' || schema.type === 'null') return schema.type;
  if (schema.type === 'array') return `Array<${typescript(schema.items)}>`;
  if (schema.properties) {
    const fields = Object.entries(schema.properties).map(
      ([name, field]) => `  ${JSON.stringify(name)}: ${typescript(field)};`
    );
    return `{\n${fields.join('\n')}\n}`;
  }
  if (schema.additionalProperties) {
    return `Record<string, ${schema.additionalProperties === true ? 'unknown' : typescript(schema.additionalProperties)}>`;
  }
  throw new Error(`Unsupported OpenAPI schema: ${JSON.stringify(schema)}`);
}

roots.forEach(declare);
const types = [...declarations].sort(([left], [right]) => left.localeCompare(right, 'en'));
const output = new URL('../src/app/core/api/generated.models.ts', import.meta.url);
await writeFile(output, `// Generated by npm run generate:api.\n\n${types.map(([, type]) => type).join('\n\n')}\n`);
