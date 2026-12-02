import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ProgressBarComponent } from './shared/ui/progress-bar.component';

@Component({
  selector: 'kp-root',
  imports: [RouterOutlet, ProgressBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<kp-progress-bar /><router-outlet />',
})
export class App {}
