// ORBIT backend config — Supabase (phase 1: accounts + cloud save)
//
// Guilherme: after creating the Supabase project and running
// supabase/migrations/20261220_orbit_backend_phase1.sql, paste your project
// URL and anon (public) key below. The anon key is safe to ship in the app:
// Row Level Security in the migration is what protects player data.
// NEVER put the service_role key here — that one bypasses RLS.
//
// Empty values = guest/local mode (game fully playable, save stays on device).
window.ORBIT_SUPABASE = {
  url: '',
  anonKey: ''
};
