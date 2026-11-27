import { Component, EventEmitter, Input, Output } from '@angular/core';

export type InputType =
  | 'text'
  | 'email'
  | 'password'
  | 'number'
  | 'search'
  | 'tel'
  | 'url'
  | 'date';

@Component({
  selector: 'app-input',
  standalone: true,
  templateUrl: './input.html',
  styleUrl: './input.scss'
})
export class InputComponent {
  private static nextId = 0;

  @Input() inputId = `app-input-${++InputComponent.nextId}`;
  @Input() name = '';
  @Input() label = '';
  @Input() labelHidden = false;
  @Input() type: InputType = 'text';
  @Input() placeholder = '';
  @Input() value: string | number = '';
  @Input() hint = '';
  @Input() error = '';
  @Input() autocomplete = '';
  @Input() required = false;
  @Input() disabled = false;
  @Input() readonly = false;
  @Input() fullWidth = true;
  @Input() hasPrefix = false;
  @Input() shape: 'pill' | 'md' = 'pill';

  @Output() valueChange = new EventEmitter<string>();

  passwordVisible = false;

  get effectiveType(): InputType {
    if (this.type === 'password' && this.passwordVisible) {
      return 'text';
    }

    return this.type;
  }

  get descriptionId(): string | null {
    if (this.error) return `${this.inputId}-error`;
    if (this.hint) return `${this.inputId}-hint`;
    return null;
  }

  onInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.valueChange.emit(target.value);
  }

  togglePasswordVisibility(): void {
    this.passwordVisible = !this.passwordVisible;
  }
}
