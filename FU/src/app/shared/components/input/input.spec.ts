import { TestBed } from '@angular/core/testing';
import { InputComponent } from './input';

function createInput(setup: (input: InputComponent) => void) {
  const fixture = TestBed.createComponent(InputComponent);
  setup(fixture.componentInstance);
  fixture.detectChanges();
  return fixture;
}

describe('InputComponent accessibility', () => {
  it('links a visible label to the input', () => {
    const fixture = createInput((input) => {
      input.inputId = 'login-email';
      input.label = 'Email address';
    });

    const label = fixture.nativeElement.querySelector('label') as HTMLLabelElement;
    const field = fixture.nativeElement.querySelector('input') as HTMLInputElement;

    expect(label.textContent).toContain('Email address');
    expect(label.getAttribute('for')).toBe('login-email');
    expect(field.id).toBe('login-email');
    expect(label.classList.contains('inv-sr-only')).toBe(false);
  });

  it('keeps a hidden label available to assistive tech', () => {
    const fixture = createInput((input) => {
      input.label = 'Password';
      input.labelHidden = true;
    });

    const label = fixture.nativeElement.querySelector('label') as HTMLLabelElement;

    expect(label).toBeTruthy();
    expect(label.classList.contains('inv-sr-only')).toBe(true);
  });

  it('omits the label element when no label is provided', () => {
    const fixture = createInput(() => undefined);

    expect(fixture.nativeElement.querySelector('label')).toBeNull();
  });
});
