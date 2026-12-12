import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export default function RootLayout() {
  return <><StatusBar style="dark" /><Stack><Stack.Screen name="index" options={{ headerShown: false }} /><Stack.Screen name="events" options={{ title: 'Schedule events' }} /><Stack.Screen name="events/[id]" options={{ title: 'Event attendance' }} /><Stack.Screen name="dashboard" options={{ title: 'Attendance dashboard' }} /><Stack.Screen name="attendance" options={{ title: 'Take attendance' }} /><Stack.Screen name="students/[id]" options={{ title: 'Student details' }} /></Stack></>;
}
