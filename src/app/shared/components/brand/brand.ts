import { Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-brand',
  standalone: true,
  imports: [RouterLink],
  template: `
    <a class="brand" [routerLink]="link">
      <span class="brand__mark" aria-hidden="true">
        <span></span>
        <span></span>
        <span></span>
      </span>
      Dashboard
    </a>
  `,
  styles: `
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      font-size: 18px;
      font-weight: 700;
      color: #141414;
      letter-spacing: -0.01em;
      text-decoration: none;
    }

    .brand__mark {
      display: flex;
      align-items: flex-end;
      gap: 3px;
      height: 22px;
    }

    .brand__mark span {
      width: 4px;
      border-radius: 2px;
      background: #f89e24;
    }

    .brand__mark span:nth-child(1) { height: 10px; }
    .brand__mark span:nth-child(2) { height: 16px; }
    .brand__mark span:nth-child(3) { height: 22px; }
  `
})
export class BrandComponent {
  @Input() link = '/home';
}
