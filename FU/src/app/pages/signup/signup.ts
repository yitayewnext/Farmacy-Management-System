import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LucidePhone, LucideUser } from '@lucide/angular';
import { AuthLayoutComponent } from '../../layout/auth-layout/auth-layout';
import { InputComponent } from '../../shared/components/input/input';
import { ButtonComponent } from '../../shared/components/button/button';
import { AuthStore } from '../../core/auth';
import { ApiProblem } from '../../core/api/api-problem';

const NETWORK_MESSAGE = 'We could not reach the server. Check your connection and try again.';

type FieldErrors = Record<'fullName' | 'email' | 'password' | 'phone' | 'agreed', string>;

@Component({
  selector: 'app-signup',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    AuthLayoutComponent,
    InputComponent,
    ButtonComponent,
    LucideUser,
    LucidePhone
  ],
  templateUrl: './signup.html',
  styleUrl: './signup.scss'
})
export class SignupComponent {
  private readonly auth = inject(AuthStore);

  fullName = '';
  email = '';
  password = '';
  phone = '';
  agreed = false;

  readonly attempted = signal(false);
  readonly requested = signal(false);
  readonly submitting = signal(false);
  readonly serverError = signal('');
  /** Field-level messages returned by the API (e.g. duplicate email). */
  readonly serverFields = signal<Partial<FieldErrors>>({});

  errors(): FieldErrors {
    return {
      fullName: this.fullName.trim() ? '' : 'Enter your full name.',
      email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.email.trim())
        ? ''
        : 'Enter a valid email address.',
      password: this.password.length >= 8 ? '' : 'Use at least 8 characters.',
      phone: this.phone.trim() ? '' : 'Enter a phone number.',
      agreed: this.agreed ? '' : 'Accept the terms to continue.'
    };
  }

  /** Local validation wins; otherwise fall back to anything the API flagged. */
  errorFor(field: keyof FieldErrors): string {
    return this.errors()[field] || this.serverFields()[field] || '';
  }

  submit(): void {
    if (this.submitting()) return;

    this.attempted.set(true);
    this.serverError.set('');
    this.serverFields.set({});

    if (Object.values(this.errors()).some(Boolean)) return;

    this.submitting.set(true);
    this.auth
      .submitRegistration({
        fullName: this.fullName.trim(),
        email: this.email.trim(),
        phone: this.phone.trim(),
        password: this.password
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.requested.set(true);
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.handleFailure(error);
        }
      });
  }

  private handleFailure(error: unknown): void {
    if (!(error instanceof ApiProblem)) {
      this.serverError.set(NETWORK_MESSAGE);
      return;
    }

    const fields: Partial<FieldErrors> = {};
    for (const field of ['fullName', 'email', 'password', 'phone'] as const) {
      const message = error.fieldMessage(field);
      if (message) fields[field] = message;
    }

    this.serverFields.set(fields);
    this.attempted.set(true);

    // A duplicate email has no field in the payload, so surface it on the email row.
    if (error.status === 409 && !fields.email) {
      fields.email = error.text();
      this.serverFields.set(fields);
      return;
    }

    if (Object.keys(fields).length === 0) {
      this.serverError.set(error.text());
    }
  }
}
