// Supabase connection settings.
// Leave these empty to run the app with on-device storage only.
// Fill them in from Supabase: Project Settings -> API (see SUPABASE_SETUP.md).
//
// The "anon public" key is meant to be in web pages. It is safe here because the
// database's row-level security only lets each signed-in user reach their own rows.
// Never put the "service_role" key in this file.

export const SUPABASE_URL = '';        // e.g. 'https://abcdefghijkl.supabase.co'
export const SUPABASE_ANON_KEY = '';   // the long "anon public" key
