import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://ljmqbsmpfmzzhrilctgv.supabase.co';
const supabaseAnonKey = 'sb_publishable_T6YP3iD2z1ZmYjVrWvvWLA_Kmfkj8EH';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
