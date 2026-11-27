import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ResponsiveTables } from './core/responsive-tables';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  templateUrl: './app.html'
})
export class App {
  constructor() {
    inject(ResponsiveTables).start();
  }
}
