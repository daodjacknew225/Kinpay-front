import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ProgressBarComponent } from './shared/ui/progress-bar.component';
import { SnackbarComponent } from './shared/ui/snackbar.component';

@Component({
  selector: 'kp-root',
  imports: [RouterOutlet, ProgressBarComponent, SnackbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<kp-progress-bar /><router-outlet /><kp-snackbar />',
})
export class App {}
