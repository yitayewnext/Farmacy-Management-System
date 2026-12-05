import { Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-brand',
  standalone: true,
  imports: [RouterLink],
  template: `
    <a class="brand" [routerLink]="link">
      <img class="brand__logo" src="/images/logo11.png" alt="NTY logo" />
    </a>
  `,
  styles: `
    .brand {
      display: inline-flex;
      align-items: center;
      text-decoration: none;
    }

    .brand__logo {
      display: block;
      width: 64px;
      height: 64px;
      object-fit: contain;
    }
  `
})
export class BrandComponent {
  @Input() link = '/home';
}
