import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LanguageProvider, useLanguage } from '@/lib/language';

export default function RootLayout() {
  return <LanguageProvider><RootNavigator /></LanguageProvider>;
}

function RootNavigator() { const { t } = useLanguage(); return <><StatusBar style="dark" /><Stack><Stack.Screen name="index" options={{ headerShown: false }} /><Stack.Screen name="superadmin" options={{ title: t('Settings & teachers', 'الإعدادات والخدام') }} /><Stack.Screen name="students/index" options={{ title: t('Students', 'المخدومين') }} /><Stack.Screen name="events" options={{ title: t('Schedule events', 'المواعيد والفعاليات') }} /><Stack.Screen name="events/[id]" options={{ title: t('Event attendance', 'حضور الفعالية') }} /><Stack.Screen name="dashboard" options={{ title: t('Attendance dashboard', 'لوحة الحضور') }} /><Stack.Screen name="attendance" options={{ title: t('Take attendance', 'تسجيل الحضور') }} /><Stack.Screen name="students/[id]" options={{ title: t('Student details', 'بيانات المخدوم') }} /></Stack></>; }
