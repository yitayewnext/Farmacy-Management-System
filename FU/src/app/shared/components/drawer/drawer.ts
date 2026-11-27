import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  inject
} from '@angular/core';
import { LucideX } from '@lucide/angular';
import { DrawerHandle, DrawerStack } from './drawer-stack';

type DrawerSize = 'sm' | 'md' | 'lg';

@Component({
  selector: 'app-drawer',
  standalone: true,
  imports: [LucideX],
  templateUrl: './drawer.html',
  styleUrl: './drawer.scss'
})
export class DrawerComponent implements OnChanges, OnDestroy {
  private static nextId = 0;
  private readonly stack = inject(DrawerStack);

  @Input() open = false;
  @Input() title = '';
  @Input() subtitle = '';
  @Input() eyebrow = '';
  @Input() size: DrawerSize = 'md';

  @Output() closed = new EventEmitter<void>();

  @ViewChild('panel') panel?: ElementRef<HTMLElement>;
  @ViewChild('closeButton') closeButton?: ElementRef<HTMLButtonElement>;

  readonly titleId = `app-drawer-title-${++DrawerComponent.nextId}`;
  readonly subtitleId = `app-drawer-subtitle-${++DrawerComponent.nextId}`;

  private registered = false;
  private restoreTarget: HTMLElement | null = null;

  private readonly handle: DrawerHandle = {
    panel: () => this.panel?.nativeElement,
    dismiss: () => this.requestClose()
  };

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['open']) return;
    if (this.open) this.activate();
    else this.deactivate();
  }

  ngOnDestroy(): void {
    if (!this.registered) return;
    this.registered = false;
    this.stack.unregister(this.handle);
  }

  requestClose(): void {
    if (this.open) this.closed.emit();
  }

  private activate(): void {
    if (this.registered) return;
    this.registered = true;
    this.restoreTarget =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    this.stack.register(this.handle);
    setTimeout(() => this.closeButton?.nativeElement.focus());
  }

  private deactivate(): void {
    if (!this.registered) return;
    this.registered = false;
    this.stack.unregister(this.handle);

    const target = this.restoreTarget;
    this.restoreTarget = null;
    setTimeout(() => {
      if (target?.isConnected) target.focus();
    });
  }
}
