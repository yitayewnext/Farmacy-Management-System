import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ApiClient } from '../api/api-client';
import { signInAs } from './sign-in';

export function mockWorkspace() {
  const api = {
    allPages: vi.fn().mockReturnValue(of([])),
    get: vi.fn().mockReturnValue(of([])),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    download: vi.fn().mockReturnValue(of(undefined))
  };
  TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
  const session = signInAs();
  return { api, session };
}
