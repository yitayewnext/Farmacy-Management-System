import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthStore } from './auth';

/**
 * Sends first-run visitors to /setup when the workspace has no users yet, and
 * keeps /setup hidden once an administrator exists.
 */
export const bootstrapGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  const router = inject(Router);

  if (auth.hasSession()) return true;

  return auth.bootstrapStatus().pipe(
    map((status) => {
      if (!status.ok) return true;
      return status.initialized ? true : router.createUrlTree(['/setup']);
    })
  );
};

export const setupGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  const router = inject(Router);

  if (auth.hasSession()) return router.createUrlTree(['/home']);

  return auth.bootstrapStatus().pipe(
    map((status) => {
      // Fail closed: if we cannot confirm the workspace is empty, stay on login.
      if (!status.ok) return router.createUrlTree(['/login']);
      return status.initialized ? router.createUrlTree(['/login']) : true;
    })
  );
};
