import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideArrowLeft, LucideShieldAlert } from '@lucide/angular';
import { AuthStore } from '../../core/auth';

@Component({
  selector: 'app-forbidden',
  standalone: true,
  imports: [RouterLink, LucideArrowLeft, LucideShieldAlert],
  templateUrl: './forbidden.html',
  styleUrl: './forbidden.scss'
})
export class ForbiddenComponent {
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthStore);
  readonly from = this.route.snapshot.queryParamMap.get('from') ?? '';
}
