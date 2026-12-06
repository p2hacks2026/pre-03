import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// 接続キーは .env に書く（.env.example を見る）。.env は GitHub に上がらない。
const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** キーがまだないときは null。保存・共有を使わない作業はキーなしで進められる */
export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null;
