import { Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrandComponent } from '../../shared/components/brand/brand';

@Component({
  selector: 'app-auth-layout',
  standalone: true,
  imports: [RouterLink, BrandComponent],
  templateUrl: './auth-layout.html',
  styleUrl: './auth-layout.scss'
})
export class AuthLayoutComponent {
  @Input() highlight = 'Account';
  @Input() subtitle = 'smart insights, better decisions.';
  @Input() footerText = "Don't have account";
  @Input() footerLink = '/signup';
  @Input() footerLinkText = 'Sign Up →';
}