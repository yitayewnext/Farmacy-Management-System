import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-stat-card',
  standalone: true,
  template: `
    <article class="stat">
      <p class="stat__label">{{ label }}</p>
      <h3 class="stat__value">{{ value }}</h3>
      <p class="stat__change">↑ {{ change }}</p>
    </article>
  `,
  styles: `
    .stat {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 16px 18px;
      border: 1px solid #d0d0d0;
      border-radius: 14px;
      background: #ffffff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
      min-height: 115px;
    }

    .stat__label {
      color: #d98a1e;
      font-size: 12px;
      font-weight: 500;
    }

    .stat__value {
      margin: 5px 0 5px;
      color: #141414;
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.15;
    }

    .stat__change {
      color: #22c55e;
      font-size: 12px;
      font-weight: 600;
    }
  `
})
export class StatCardComponent {
  @Input({ required: true }) label = '';
  @Input({ required: true }) value = '';
  @Input({ required: true }) change = '';
}
