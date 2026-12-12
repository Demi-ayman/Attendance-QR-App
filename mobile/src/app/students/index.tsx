import { router } from 'expo-router';

import { StudentsScreen } from '@/app';
import { supabase } from '@/lib/supabase';

export default function StudentsRoute() {
  return <StudentsScreen onSignOut={() => { void supabase.auth.signOut(); router.replace('/'); }} />;
}
