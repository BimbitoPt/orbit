// ORBIT backend config — Supabase (phase 1: accounts + cloud save)
// Publishable/anon key is safe to ship in the app: Row Level Security in
// supabase/migrations/20261220_orbit_backend_phase1.sql protects player data.
// NEVER put the service_role key here — that one bypasses RLS.
window.ORBIT_SUPABASE = {
  url: 'https://bysuoabipwigugphckfg.supabase.co',
  anonKey: 'sb_publishable_LhR4g5TUvoGKZQ-GL2J5sg_FGpOaZJ6'
};
