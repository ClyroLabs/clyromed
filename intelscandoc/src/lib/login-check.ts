// Verificação de login simulada (MVP): código, digital ou rosto. Ativação real virá depois.
const KEY = "intelscan.login-check";
export function isLoginChecked(userId: string) {
  if (typeof window === "undefined") return false;
  return window.sessionStorage.getItem(KEY) === userId;
}
export function markLoginChecked(userId: string) {
  window.sessionStorage.setItem(KEY, userId);
}
export function clearLoginCheck() {
  if (typeof window !== "undefined") window.sessionStorage.removeItem(KEY);
}
export function makeTestCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}
