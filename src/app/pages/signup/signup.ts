import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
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
  private readonly router = inject(Router);

  fullName = '';
  email = '';
  password = '';
  phone = '';
  agreed = true;

  submit(): void {
    this.router.navigateByUrl('/home');
  }
}
