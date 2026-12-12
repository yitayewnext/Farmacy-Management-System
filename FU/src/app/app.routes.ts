import { Routes } from '@angular/router';
import { AdminLayoutComponent } from './layout/admin-layout/admin-layout';
import { REPORT_PERMISSIONS, SECTION_PERMISSIONS } from './core/access';
import { authGuard, guestGuard, permissionGuard } from './core/auth.guard';
import { bootstrapGuard, setupGuard } from './core/bootstrap.guard';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full'
  },
  {
    path: 'login',
    canActivate: [bootstrapGuard, guestGuard],
    loadComponent: () => import('./pages/login/login').then((m) => m.LoginComponent)
  },
  {
    path: 'signup',
    canActivate: [bootstrapGuard, guestGuard],
    loadComponent: () => import('./pages/signup/signup').then((m) => m.SignupComponent)
  },
  {
    path: 'reset-password',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./pages/login/password-reset').then((m) => m.PasswordResetComponent)
  },
  {
    path: 'activate',
    canActivate: [guestGuard],
    data: { activation: true },
    loadComponent: () =>
      import('./pages/login/password-reset').then((m) => m.PasswordResetComponent)
  },
  {
    path: 'setup',
    canActivate: [setupGuard],
    loadComponent: () => import('./pages/setup/setup').then((m) => m.SetupComponent)
  },
  {
    path: '',
    component: AdminLayoutComponent,
    canActivate: [authGuard],
    children: [
      {
        path: 'home',
        loadComponent: () => import('./pages/home/home').then((m) => m.HomeComponent)
      },
      {
        path: 'inventory',
        canActivate: [permissionGuard],
        data: { permissions: SECTION_PERMISSIONS.inventory },
        loadComponent: () =>
          import('./pages/inventory/inventory').then((m) => m.InventoryComponent),
        children: [
          { path: '', redirectTo: 'catalog', pathMatch: 'full' },
          {
            path: 'catalog',
            loadComponent: () =>
              import('./pages/inventory/catalog/catalog').then(
                (m) => m.InventoryCatalogComponent
              )
          },
          {
            path: 'batches',
            loadComponent: () =>
              import('./pages/inventory/batches/batches').then(
                (m) => m.InventoryBatchesComponent
              )
          },
          {
            path: 'stock-counts',
            canActivate: [permissionGuard],
            data: { permissions: ['stock.audit'] },
            loadComponent: () => import('./pages/inventory/stock-counts/stock-counts').then((m) => m.StockCountsComponent)
          },
          {
            path: 'reorder',
            loadComponent: () =>
              import('./pages/inventory/reorder/reorder').then(
                (m) => m.InventoryReorderComponent
              )
          }
        ]
      },
      {
        path: 'branches',
        canActivate: [permissionGuard],
        data: { permissions: SECTION_PERMISSIONS.branches },
        loadComponent: () =>
          import('./pages/branches/branches').then((m) => m.BranchesComponent),
        children: [
          { path: '', redirectTo: 'locations', pathMatch: 'full' },
          {
            path: 'locations',
            loadComponent: () =>
              import('./pages/branches/locations/locations').then(
                (m) => m.BranchesLocationsComponent
              )
          },
          {
            path: 'transfers',
            loadComponent: () =>
              import('./pages/branches/transfers/transfers').then(
                (m) => m.BranchesTransfersComponent
              )
          },
          {
            path: 'requisitions',
            loadComponent: () =>
              import('./pages/branches/requisitions/requisitions').then(
                (m) => m.BranchesRequisitionsComponent
              )
          }
        ]
      },
      {
        path: 'procurement',
        canActivate: [permissionGuard],
        data: { permissions: SECTION_PERMISSIONS.procurement },
        loadComponent: () =>
          import('./pages/procurement/procurement').then((m) => m.ProcurementComponent),
        children: [
          { path: '', redirectTo: 'suppliers', pathMatch: 'full' },
          {
            path: 'suppliers',
            loadComponent: () =>
              import('./pages/procurement/suppliers/suppliers').then(
                (m) => m.ProcurementSuppliersComponent
              )
          },
          {
            path: 'purchase-orders',
            loadComponent: () =>
              import('./pages/procurement/purchase-orders/purchase-orders').then(
                (m) => m.ProcurementOrdersComponent
              )
          },
          {
            path: 'receiving',
            loadComponent: () =>
              import('./pages/procurement/receiving/receiving').then(
                (m) => m.ProcurementReceivingComponent
              )
          },
          {
            path: 'returns',
            loadComponent: () =>
              import('./pages/procurement/returns/returns').then(
                (m) => m.ProcurementReturnsComponent
              )
          }
        ]
      },
      {
        path: 'dispensing',
        canActivate: [permissionGuard],
        data: { permissions: SECTION_PERMISSIONS.dispensing },
        loadComponent: () =>
          import('./pages/dispensing/dispensing').then((m) => m.DispensingComponent),
        children: [
          { path: '', redirectTo: 'prescriptions', pathMatch: 'full' },
          {
            path: 'prescriptions',
            loadComponent: () =>
              import('./pages/dispensing/prescriptions/prescriptions').then(
                (m) => m.DispensingPrescriptionsComponent
              )
          },
          {
            path: 'patients',
            loadComponent: () =>
              import('./pages/dispensing/patients/patients').then(
                (m) => m.DispensingPatientsComponent
              )
          },
          {
            path: 'register',
            canActivate: [permissionGuard],
            data: { permissions: ['controlled.oversee'] },
            loadComponent: () =>
              import('./pages/dispensing/register/register').then(
                (m) => m.DispensingRegisterComponent
              )
          },
          {
            path: 'returns',
            loadComponent: () =>
              import('./pages/dispensing/returns/returns').then(
                (m) => m.DispensingReturnsComponent
              )
          },
          {
            path: 'shifts',
            canActivate: [permissionGuard],
            data: { permissions: ['drawer.manage'] },
            loadComponent: () =>
              import('./pages/staff/shifts/shifts').then((m) => m.StaffShiftsComponent)
          }
        ]
      },
      {
        path: 'billing',
        canActivate: [permissionGuard],
        data: { permissions: SECTION_PERMISSIONS.billing },
        loadComponent: () =>
          import('./pages/billing/billing').then((m) => m.BillingComponent),
        children: [
          { path: '', redirectTo: 'invoices', pathMatch: 'full' },
          {
            path: 'invoices',
            loadComponent: () =>
              import('./pages/billing/invoices/invoices').then(
                (m) => m.BillingInvoicesComponent
              )
          },
          {
            path: 'insurance',
            loadComponent: () =>
              import('./pages/billing/insurance/insurance').then(
                (m) => m.BillingInsuranceComponent
              )
          },
          {
            path: 'claims',
            loadComponent: () =>
              import('./pages/billing/claims/claims').then((m) => m.BillingClaimsComponent)
          },
          {
            path: 'accounts',
            loadComponent: () =>
              import('./pages/billing/accounts/accounts').then(
                (m) => m.BillingAccountsComponent
              )
          },
          {
            path: 'close',
            canActivate: [permissionGuard],
            data: { permissions: ['reports.financial'] },
            loadComponent: () =>
              import('./pages/billing/close/close').then((m) => m.BillingCloseComponent)
          },
          {
            path: 'expenses',
            canActivate: [permissionGuard],
            data: { permissions: ['reports.financial'] },
            loadComponent: () =>
              import('./pages/billing/expenses/expenses').then(
                (m) => m.BillingExpensesComponent
              )
          },
          {
            path: 'payables',
            canActivate: [permissionGuard],
            data: { permissions: ['reports.financial'] },
            loadComponent: () =>
              import('./pages/billing/payables/payables').then(
                (m) => m.BillingPayablesComponent
              )
          }
        ]
      },
      {
        path: 'staff',
        canActivate: [permissionGuard],
        data: { permissions: SECTION_PERMISSIONS.staff },
        loadComponent: () =>
          import('./pages/staff/staff').then((m) => m.StaffComponent),
        children: [
          { path: '', redirectTo: 'directory', pathMatch: 'full' },
          {
            path: 'directory',
            loadComponent: () =>
              import('./pages/staff/directory/directory').then(
                (m) => m.StaffDirectoryComponent
              )
          },
          {
            path: 'roles',
            loadComponent: () =>
              import('./pages/staff/roles/roles').then((m) => m.StaffRolesComponent)
          },
          {
            path: 'shifts',
            loadComponent: () =>
              import('./pages/staff/shifts/shifts').then((m) => m.StaffShiftsComponent)
          },
          {
            path: 'credentials',
            loadComponent: () =>
              import('./pages/staff/credentials/credentials').then(
                (m) => m.StaffCredentialsComponent
              )
          },
          {
            path: 'registrations',
            loadComponent: () =>
              import('./pages/staff/registrations/registrations').then(
                (m) => m.StaffRegistrationsComponent
              )
          }
        ]
      },
      {
        path: 'data-import',
        canActivate: [permissionGuard],
        data: { permissions: ['drugs.add', 'grn.receive', 'prescriptions.verify'] },
        loadComponent: () =>
          import('./pages/data-import/data-import').then((m) => m.DataImportComponent)
      },
      {
        path: 'analytics',
        canActivate: [permissionGuard],
        data: { permissions: SECTION_PERMISSIONS.analytics },
        loadComponent: () =>
          import('./pages/analytics/analytics').then((m) => m.AnalyticsComponent)
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./pages/notifications/notifications').then(
            (m) => m.NotificationsComponent
          )
      },
      {
        path: 'reports',
        canActivate: [permissionGuard],
        data: { permissions: SECTION_PERMISSIONS.reports },
        loadComponent: () => import('./pages/reports/reports').then((m) => m.ReportsComponent),
        children: [
          { path: '', redirectTo: 'expiry', pathMatch: 'full' },
          {
            path: 'expiry',
            loadComponent: () =>
              import('./pages/reports/expiry/expiry').then((m) => m.ReportExpiryComponent)
          },
          {
            path: 'movement',
            loadComponent: () =>
              import('./pages/reports/movement/movement').then(
                (m) => m.ReportMovementComponent
              )
          },
          {
            path: 'margin',
            canActivate: [permissionGuard],
            data: { permissions: REPORT_PERMISSIONS.margin },
            loadComponent: () =>
              import('./pages/reports/margin/margin').then((m) => m.ReportMarginComponent)
          },
          {
            path: 'controlled',
            canActivate: [permissionGuard],
            data: { permissions: REPORT_PERMISSIONS.controlled },
            loadComponent: () =>
              import('./pages/reports/controlled/controlled').then(
                (m) => m.ReportControlledComponent
              )
          },
          {
            path: 'recall',
            loadComponent: () =>
              import('./pages/reports/recall/recall').then((m) => m.ReportRecallComponent)
          },
          {
            path: 'audit',
            canActivate: [permissionGuard],
            data: { permissions: REPORT_PERMISSIONS.audit },
            loadComponent: () =>
              import('./pages/reports/audit/audit').then((m) => m.ReportAuditComponent)
          }
        ]
      },
      {
        path: 'setting',
        canActivate: [permissionGuard],
        data: { permissions: SECTION_PERMISSIONS.setting },
        loadComponent: () =>
          import('./pages/settings/settings').then((m) => m.SettingsComponent)
      },
      {
        path: 'forbidden',
        loadComponent: () =>
          import('./pages/forbidden/forbidden').then((m) => m.ForbiddenComponent)
      }
    ]
  },
  {
    path: '**',
    redirectTo: 'home'
  }
];
