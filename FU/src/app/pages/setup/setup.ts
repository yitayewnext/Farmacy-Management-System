import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthLayoutComponent } from '../../layout/auth-layout/auth-layout';
import { InputComponent } from '../../shared/components/input/input';
import { ButtonComponent } from '../../shared/components/button/button';
import { AuthStore } from '../../core/auth';

type Field =
  | 'pharmacyLegalName'
  | 'branchName'
  | 'branchCode'
  | 'adminName'
  | 'adminEmail'
  | 'adminPassword'
  | 'confirmPassword';

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

@Component({
  selector: 'app-setup',
  standalone: true,
  imports: [FormsModule, RouterLink, AuthLayoutComponent, InputComponent, ButtonComponent],
  templateUrl: './setup.html',
  styleUrl: './setup.scss'
})
export class SetupComponent {
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  pharmacyLegalName = '';
  pharmacyTradingName = '';
  branchName = '';
  branchCode = '';
  city = '';
  address = '';
  phone = '';
  tin = '';
  licenseNumber = '';
  adminName = '';
  adminEmail = '';
  adminPassword = '';
  confirmPassword = '';

  readonly attempted = signal(false);
  readonly submitting = signal(false);
  readonly error = signal('');
  readonly done = signal(false);

  errors(): Record<Field, string> {
    return {
      pharmacyLegalName: this.pharmacyLegalName.trim() ? '' : 'Enter your pharmacy name.',
      branchName: this.branchName.trim() ? '' : 'Enter a branch name.',
      branchCode: this.branchCode.trim() ? '' : 'Enter a short branch code.',
      adminName: this.adminName.trim() ? '' : 'Enter the administrator’s name.',
      adminEmail: EMAIL_PATTERN.test(this.adminEmail.trim())
        ? ''
        : 'Enter a valid email address.',
      adminPassword:
        this.adminPassword.length >= 8 ? '' : 'Use at least 8 characters.',
      confirmPassword:
        this.confirmPassword === this.adminPassword ? '' : 'Passwords do not match.'
    };
  }

  async submit(): Promise<void> {
    if (this.submitting()) return;

    this.attempted.set(true);
    this.error.set('');
    if (Object.values(this.errors()).some(Boolean)) return;

    this.submitting.set(true);
    const result = await firstValueFrom(
      this.auth.bootstrap({
        pharmacyLegalName: this.pharmacyLegalName.trim(),
        pharmacyTradingName: this.pharmacyTradingName.trim(),
        tin: this.tin.trim(),
        licenseNumber: this.licenseNumber.trim(),
        phone: this.phone.trim(),
        email: this.adminEmail.trim(),
        address: this.address.trim(),
        branchName: this.branchName.trim(),
        branchCode: this.branchCode.trim(),
        city: this.city.trim(),
        adminName: this.adminName.trim(),
        adminEmail: this.adminEmail.trim(),
        adminPassword: this.adminPassword
      })
    );
    this.submitting.set(false);

    if (!result.ok) {
      this.error.set(result.message);
      return;
    }

    await this.router.navigateByUrl('/home');
  }

  readonly emailPattern = EMAIL_PATTERN;
}
