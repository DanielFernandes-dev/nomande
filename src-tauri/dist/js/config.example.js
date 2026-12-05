// Exemplo de configuração do Supabase.
//
// Copie para `config.js` (que é ignorado pelo git) e preencha os dois campos
// com os dados do seu projeto (Supabase → Project Settings → API).
//
// A `anon key` é pública por design; a proteção real dos dados é feita pelo
// RLS no banco. Nunca use a `service_role` no app.
//
// Enquanto os campos estiverem vazios, o app abre na tela de login e mostra
// um aviso de configuração. Não existe modo visitante.
export const config = {
  supabaseUrl: "",
  supabaseAnonKey: "",
  redirectTo: "com.nomande.app://auth/callback",
  syncIntervalMs: 30000,
};

export function isSupabaseConfigured() {
  return Boolean(config.supabaseUrl && config.supabaseAnonKey);
}
