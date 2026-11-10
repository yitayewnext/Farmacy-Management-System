import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthLayoutComponent } from '../../layout/auth-layout/auth-layout';
import { InputComponent } from '../../shared/components/input/input';
import { ButtonComponent } from '../../shared/components/button/button';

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

  email = '';
  password = '';
  remember = true;

  submit(): void {
    if (!this.email || !this.password) return;
    this.router.navigateByUrl('/home');
  }

  loginWithGoogle(): void {
    this.router.navigateByUrl('/home');
  }
}