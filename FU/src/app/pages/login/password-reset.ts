import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { ApiProblem } from '../../core/api/api-problem';
import { AuthLayoutComponent } from '../../layout/auth-layout/auth-layout';
import { ButtonComponent } from '../../shared/components/button/button';
import { InputComponent } from '../../shared/components/input/input';

@Component({
  selector: 'app-password-reset',
  imports: [FormsModule, AuthLayoutComponent, ButtonComponent, InputComponent],
  template: `
    <app-auth-layout [highlight]="activation ? 'Welcome to FFS' : 'Account recovery'"
      [subtitle]="activation ? 'Choose a password to open your account.' : 'Recover access to your pharmacy workspace.'"
      footerText="Return to" footerLink="/login" footerLinkText="Log in">
      <form class="recovery" (ngSubmit)="submit()">
        <h1>{{ activation ? 'Activate your account' : token ? 'Set a new password' : 'Reset your password' }}</h1>
        @if (message()) {
          <p role="status">{{ message() }}</p>
        } @else if (activation && !token) {
          <p role="alert">This link is incomplete. Open the full link from your invitation email, or ask an administrator for a new one.</p>
        } @else {
          @if (token) {
            <app-input label="New password" name="password" type="password" autocomplete="new-password"
              [required]="true" [disabled]="busy()" [(value)]="password" />
            <app-input label="Confirm new password" name="confirmation" type="password" autocomplete="new-password"
              [required]="true" [disabled]="busy()" [(value)]="confirmation" />
          } @else {
            <app-input label="Email address" name="email" type="email" autocomplete="email" [required]="true"
              [disabled]="busy()" [(value)]="email" />
          }
          @if (error()) { <p role="alert">{{ error() }}</p> }
          <app-button type="submit" [disabled]="busy()">
            {{ activation ? 'Activate account' : token ? 'Save new password' : 'Email recovery link' }}
          </app-button>
        }
      </form>
    </app-auth-layout>
  `,
  styles: `
    .recovery { display: grid; gap: 1rem; }
    h1 { margin: 0; }
  `
})
export class PasswordResetComponent {
  private readonly api = inject(ApiClient);
  private readonly route = inject(ActivatedRoute).snapshot;
  readonly token = this.route.fragment;
  readonly activation = this.route.data['activation'] === true;
  readonly busy = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  email = '';
  password = '';
  confirmation = '';

  async submit(): Promise<void> {
    if (this.busy() || this.message()) return;
    this.error.set('');
    if (this.token && (this.password.length < 8 || this.password !== this.confirmation)) {
      this.error.set('Enter matching passwords with at least eight characters.');
      return;
    }
    if (!this.token && !this.email.trim()) {
      this.error.set('Enter your email address.');
      return;
    }

    this.busy.set(true);
    try {
      const options = { skipAuth: true };
      if (this.token) {
        await firstValueFrom(this.api.execute(this.activation ? 'auth/activation' : 'auth/password-reset/confirm', {
          token: this.token, newPassword: this.password
        }, options));
        this.password = '';
        this.confirmation = '';
        this.message.set(this.activation
          ? 'Account activated. Log in with your email and new password.'
          : 'Password reset. Log in with your new password.');
      } else {
        await firstValueFrom(this.api.execute('auth/password-reset/request', { email: this.email.trim() }, options));
        this.message.set('If an active account uses this address, a recovery link will be sent.');
      }
    } catch (error) {
      this.error.set(error instanceof ApiProblem ? error.errors[0]?.message ?? error.message :
        this.activation ? 'Could not activate your account.' : 'Could not reset your password.');
    } finally {
      this.busy.set(false);
    }
  }
}
