import { createClient } from '@supabase/supabase-js';

// Demo local por defecto. Activa Auth remoto solo con NEXT_PUBLIC_USE_REMOTE=1.
const useRemote = process.env.NEXT_PUBLIC_USE_REMOTE === '1';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const churchId = process.env.NEXT_PUBLIC_CHURCH_ID || 'e4f4d77c-21c5-4ea7-87e3-6e1267905d01';
export const supabase = useRemote && url && key ? createClient(url, key) : null;
