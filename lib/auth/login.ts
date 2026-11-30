// Regras do login do painel (senha única da família, verificada no servidor).

export const MIN_SECRET_LENGTH = 32
// A senha do painel de hoje tem 8 caracteres; menos que isso é sinal de variável faltando ou errada.
export const MIN_PASSWORD_LENGTH = 8

/** Espera depois de uma senha errada: tentar senhas em sequência fica lento. Os testes encurtam. */
export const loginDelays = { wrongPasswordMs: 1000 }

export function loginConfigured(secret: string, password: string): boolean {
  return secret.length >= MIN_SECRET_LENGTH && password.length >= MIN_PASSWORD_LENGTH
}

export function waitAfterWrongPassword(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, loginDelays.wrongPasswordMs))
}
