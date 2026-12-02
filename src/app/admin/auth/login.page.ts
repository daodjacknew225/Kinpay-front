import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api-error';
import { AuthStore } from '../../core/auth/auth.store';
import { PasswordToggleComponent } from '../../shared/ui/password-toggle.component';
import { AuthShellComponent } from './auth-shell.component';
import { SpinnerComponent } from '../../shared/ui/spinner.component';

/** /admin/connexion — maquette Login.dc.html (sans double authentification). */
@Component({
  selector: 'kp-login-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AuthShellComponent,
    PasswordToggleComponent,
    SpinnerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.page.html',
  styleUrl: './auth-form.scss',
})
export class LoginPage {
  private readonly store = inject(AuthStore);
  private readonly router = inject(Router);

  /** URL demandée avant la redirection vers la connexion (paramètre ?redirect=). */
  readonly redirect = input<string>();
  /** Message d'information (ex. après l'activation d'un compte). */
  readonly info = input<string>();

  readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  readonly error = signal<string | null>(null);
  readonly submitting = signal(false);

  readonly infoMessages: Record<string, string> = {
    'mot-de-passe-modifie': 'Votre mot de passe a été modifié. Connectez-vous avec le nouveau.',
  };

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Saisissez votre adresse e-mail et votre mot de passe.');
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    try {
      const { email, password } = this.form.getRawValue();
      const me = await this.store.login(email.trim(), password);
      const target = me.mustChangePassword
        ? '/admin/mot-de-passe'
        : this.redirect()?.startsWith('/admin') && !this.redirect()?.startsWith('/admin/connexion')
          ? this.redirect()!
          : '/admin';
      await this.router.navigateByUrl(target);
    } catch (err) {
      this.error.set(toApiError(err).message);
      this.form.controls.password.reset();
    } finally {
      this.submitting.set(false);
    }
  }
}
