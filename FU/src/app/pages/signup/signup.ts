import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LucidePhone, LucideUser } from '@lucide/angular';
import { AuthLayoutComponent } from '../../layout/auth-layout/auth-layout';
import { InputComponent } from '../../shared/components/input/input';
import { ButtonComponent } from '../../shared/components/button/button';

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
  fullName = '';
  email = '';
  password = '';
  phone = '';
  agreed = false;

  readonly attempted = signal(false);
  readonly requested = signal(false);

  errors(): Record<'fullName' | 'email' | 'password' | 'phone' | 'agreed', string> {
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

  submit(): void {
    this.attempted.set(true);
    if (Object.values(this.errors()).some(Boolean)) return;
    this.requested.set(true);
  }
}
