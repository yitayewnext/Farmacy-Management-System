import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthLayoutComponent } from '../../layout/auth-layout/auth-layout';
import { InputComponent } from '../../shared/components/input/input';
import { ButtonComponent } from '../../shared/components/button/button';
import { AuthStore } from '../../core/auth';
import { SESSION_EXPIRED_PARAM } from '../../core/api/api.interceptors';
import { ERROR_COPY } from '../../core/api/error-copy';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    AuthLayoutComponent,
    InputComponent,
    ButtonComponent
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss'
})
export class LoginComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthStore);

  readonly error = signal('');
  readonly info = signal('');
  readonly step = signal<'credentials' | 'code'>('credentials');
  readonly verifying = signal(false);
  readonly submitting = signal(false);

  email = '';
  password = '';
  code = '';
  remember = true;

  constructor() {
    if (this.route.snapshot.queryParamMap.has(SESSION_EXPIRED_PARAM)) {
      this.info.set(ERROR_COPY.unauthorized.en);
    }
  }

  async submit(): Promise<void> {
    if (this.step() === 'code') {
      await this.verifyCode();
      return;
    }

    if (this.submitting()) return;

    this.error.set('');
    if (!this.email.trim() || !this.password) {
      this.error.set('Enter your email and password.');
      return;
    }

    this.submitting.set(true);
    const result = await firstValueFrom(
      this.auth.login(this.email, this.password, this.remember)
    );
    this.submitting.set(false);

    if (!result.ok) {
      if (result.twoFactor) {
        this.password = '';
        this.code = '';
        this.info.set(result.message);
        this.step.set('code');
        return;
      }
      this.error.set(result.message);
      this.password = '';
      return;
    }

    this.router.navigateByUrl(this.returnUrl());
  }

  async verifyCode(): Promise<void> {
    if (this.verifying()) return;

    this.error.set('');
    if (!this.code.trim()) {
      this.error.set('Enter the 6-digit code from your authenticator app.');
      return;
    }

    this.verifying.set(true);
    const result = await firstValueFrom(this.auth.verifyTwoFactor(this.code));
    this.verifying.set(false);

    if (!result.ok) {
      this.error.set(result.message);
      this.code = '';
      return;
    }

    this.router.navigateByUrl(this.returnUrl());
  }

  backToCredentials(): void {
    this.auth.cancelTwoFactor();
    this.step.set('credentials');
    this.info.set('');
    this.error.set('');
    this.code = '';
  }

  private returnUrl(): string {
    const url = this.route.snapshot.queryParamMap.get('returnUrl');
    return url && url.startsWith('/') && !url.startsWith('//') ? url : '/home';
  }
}
