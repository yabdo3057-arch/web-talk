/** "yabdo@gmail.com" -> "ya•••@gmail.com". Used wherever an email is shown by default. */
export function maskEmail(email?: string | null): string {
  if (!email) return '—';
  const at = email.indexOf('@');
  if (at < 1) return '••••••';
  const name = email.slice(0, at);
  const visible = name.slice(0, Math.min(2, name.length));
  return `${visible}${'•'.repeat(Math.max(3, name.length - visible.length))}${email.slice(at)}`;
}
