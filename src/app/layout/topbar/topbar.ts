import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-topbar',
  standalone: true,
  templateUrl: './topbar.html',
  styleUrl: './topbar.scss'
})
export class TopbarComponent {
  @Input() pageTitle = 'Dashboard';
  @Input() breadcrumb = 'Workspace';

  @Output() menuToggle = new EventEmitter<void>();

  searchValue = '';

  onSearch(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.searchValue = target.value;
  }

  toggleMenu(): void {
    this.menuToggle.emit();
  }
}