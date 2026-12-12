import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { LoginHistoryComponent } from './login-history';

describe('LoginHistoryComponent', () => {
  it('shows attempts and drops the previous person when the path changes', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(LoginHistoryComponent);
    const page: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('path', 'staff/a/login-events');
    fixture.detectChanges();
    const first = http.expectOne((request) => request.url === '/api/v1/staff/a/login-events');

    fixture.componentRef.setInput('path', 'staff/b/login-events');
    fixture.detectChanges();
    expect(first.cancelled).toBe(true);
    http.expectOne((request) => request.url === '/api/v1/staff/b/login-events').flush({
      success: true,
      data: {
        page: 1, pageSize: 10, total: 1, hasNext: false,
        items: [{
          id: '1', occurredAt: '2026-12-11T08:00:00Z', succeeded: false, failureReason: 'Bad password',
          ipAddress: '10.0.0.5', userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36'
        }]
      }
    });
    fixture.detectChanges();
    expect(page.textContent).toContain('Bad password');
    expect(page.textContent).toContain('Chrome on Windows · 10.0.0.5');
  });
});
