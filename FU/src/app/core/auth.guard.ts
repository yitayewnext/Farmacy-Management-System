import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthStore } from './auth';
import type { Permission } from './staff';

function loginTree(router: Router, url: string) {
  return router.createUrlTree(['/login'], { queryParams: { returnUrl: url } });
}

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  if (!auth.ensureValid()) return loginTree(router, state.url);
  return true;
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  return auth.ensureValid() ? router.createUrlTree(['/home']) : true;
};

export const permissionGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  if (!auth.ensureValid()) return loginTree(router, state.url);

  const required = (route.data?.['permissions'] as Permission[] | undefined) ?? [];
  if (auth.canAny(required)) {
    return true;
  }
  return router.createUrlTree(['/forbidden'], {
    queryParams: { from: state.url }
  });
};
