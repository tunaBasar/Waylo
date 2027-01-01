/**
 * Dead buttons (hog 01.01): the first empty field of the sign-in, sign-up and e-mail change forms, in screen order.
 * The same conditions the buttons used to be disabled by, so "not ready" always has a text. Pure, unit tested.
 */
export type LoginField = 'email' | 'password';
export type RegisterField = 'firstName' | 'lastName' | 'email' | 'password';
export type EmailChangeField = 'newEmail' | 'password';

export function loginGap(f: { email: string; password: string }): { field: LoginField; text: string } | null {
  if (!f.email) return { field: 'email', text: 'E-posta adresinizi yazın.' };
  if (!f.password) return { field: 'password', text: 'Şifrenizi yazın.' };
  return null;
}

export function registerGap(f: { firstName: string; lastName: string; email: string; password: string }): { field: RegisterField; text: string } | null {
  if (!f.firstName) return { field: 'firstName', text: 'Adınızı yazın.' };
  if (!f.lastName) return { field: 'lastName', text: 'Soyadınızı yazın.' };
  if (!f.email) return { field: 'email', text: 'E-posta adresinizi yazın.' };
  if (!f.password) return { field: 'password', text: 'Şifrenizi yazın.' };
  return null;
}

export function emailChangeGap(f: { newEmail: string; password: string }): { field: EmailChangeField; text: string } | null {
  if (!f.newEmail.trim()) return { field: 'newEmail', text: 'Yeni e-posta adresini yazın.' };
  if (!f.password) return { field: 'password', text: 'Mevcut şifrenizi yazın.' };
  return null;
}
