import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { PasswordResetComponent } from './password-reset';

function open(fragment: string | null, activation: boolean) {
  TestBed.configureTestingModule({
    imports: [PasswordResetComponent],
    providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { snapshot: { fragment, data: activation ? { activation } : {} } } }
    ]
  });
  const fixture = TestBed.createComponent(PasswordResetComponent);
  fixture.detectChanges();
  return { fixture, page: fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController) };
}

describe('PasswordResetComponent', () => {
  it.each([
    { activation: true, url: '/api/v1/auth/activation', done: 'Account activated' },
    { activation: false, url: '/api/v1/auth/password-reset/confirm', done: 'Password reset' }
  ])('sends the token from the link to $url', async ({ activation, url, done }) => {
    const { fixture, page, http } = open('link-token', activation);
    fixture.componentInstance.password = 'Chosen@12345';
    fixture.componentInstance.confirmation = 'Chosen@12345';
    const saved = fixture.componentInstance.submit();
    const request = http.expectOne(url);
    expect(request.request.body).toEqual({ token: 'link-token', newPassword: 'Chosen@12345' });
    request.flush({ success: true, data: null });
    await saved;
    fixture.detectChanges();
    expect(page.textContent).toContain(done);
  });

  it('explains an invitation link that lost its token instead of asking for an email', () => {
    const { page } = open(null, true);
    expect(page.textContent).toContain('This link is incomplete');
    expect(page.querySelector('input')).toBeNull();
  });
});
