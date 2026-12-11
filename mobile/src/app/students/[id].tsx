import QRCode from 'react-native-qrcode-svg';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { AttendanceRecord, Student } from '@/lib/types';

export default function StudentDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const [student, setStudent] = useState<Student | null>(null); const [qrToken, setQrToken] = useState<string | null>(null); const [attendance, setAttendance] = useState<AttendanceRecord[]>([]); const [loading, setLoading] = useState(true); const qrRef = useRef<{ toDataURL: (callback: (data: string) => void) => void } | null>(null);
  async function loadStudent() { setLoading(true); const [{ data: studentData, error: studentError }, { data: tokenData, error: tokenError }, { data: attendanceData, error: attendanceError }] = await Promise.all([supabase.from('students').select('*').eq('id', id).single(), supabase.rpc('get_student_qr_token', { p_student_id: id }), supabase.from('attendance').select('id, checked_in_at, events(title, event_date, event_type)').eq('student_id', id).order('checked_in_at', { ascending: false })]); setLoading(false); const error = studentError || tokenError || attendanceError; if (error) return Alert.alert('Could not load student', error.message); setStudent(studentData as Student); setQrToken(tokenData); setAttendance(attendanceData as AttendanceRecord[]); }
  // The route id is the only input to the initial load.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const timer = setTimeout(() => void loadStudent(), 0); return () => clearTimeout(timer); }, [id]);
  function shareQr() {
    if (!student || !qrRef.current) return;
    qrRef.current.toDataURL(async (base64) => {
      try {
        const file = new File(Paths.cache, `${student.id}-attendance-qr.png`);
        if (file.exists) file.delete();
        file.create();
        await file.write(base64, { encoding: 'base64' });
        if (!(await Sharing.isAvailableAsync())) return Alert.alert('Sharing is unavailable on this device.');
        await Sharing.shareAsync(file.uri, { dialogTitle: `Share ${student.full_name}'s QR code`, mimeType: 'image/png' });
      } catch { Alert.alert('Could not prepare the QR image. Please try again.'); }
    });
  }
  if (loading) return <View style={styles.loading}><ActivityIndicator size="large" color="#2563eb" /></View>;
  if (!student || !qrToken) return <View style={styles.loading}><Text>Student not found.</Text></View>;
  return <SafeAreaView style={styles.page}><ScrollView contentContainerStyle={styles.content}><Text style={styles.name}>{student.full_name}</Text><Text style={styles.code}>{student.student_code || 'No student code'}</Text><View style={styles.qrCard}><Text style={styles.qrTitle}>Student QR code</Text><View style={styles.qr}><QRCode getRef={(ref) => { qrRef.current = ref; }} value={qrToken} size={220}/></View><Text style={styles.qrHelp}>Give this code to the student. A teacher scans it while an event is open.</Text><Pressable onPress={shareQr} style={styles.shareButton}><Text style={styles.shareButtonText}>Share or save QR image</Text></Pressable></View><View style={styles.summary}><Text style={styles.summaryNumber}>{attendance.length}</Text><Text style={styles.summaryLabel}>Times attended</Text></View><Text style={styles.sectionTitle}>Attendance history</Text>{attendance.length === 0 ? <Text style={styles.muted}>No attendance recorded yet.</Text> : attendance.map((record) => { const event = record.events[0]; return <View key={record.id} style={styles.historyRow}><View><Text style={styles.historyTitle}>{event?.title || 'Event'}</Text><Text style={styles.muted}>{event?.event_date || ''}</Text></View><Text style={styles.checked}>Present</Text></View>; })}</ScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({ page:{flex:1,backgroundColor:'#f8fafc'},content:{gap:14,padding:20,paddingBottom:36},loading:{alignItems:'center',flex:1,justifyContent:'center'},name:{color:'#0f172a',fontSize:28,fontWeight:'800'},code:{color:'#64748b',fontSize:15},qrCard:{alignItems:'center',backgroundColor:'#fff',borderRadius:18,gap:14,marginTop:12,padding:22},qrTitle:{color:'#0f172a',fontSize:18,fontWeight:'800'},qr:{backgroundColor:'#fff',padding:8},qrHelp:{color:'#64748b',fontSize:14,lineHeight:20,textAlign:'center'},shareButton:{backgroundColor:'#0f172a',borderRadius:10,paddingHorizontal:18,paddingVertical:12},shareButtonText:{color:'#fff',fontWeight:'800'},summary:{alignItems:'center',backgroundColor:'#dbeafe',borderRadius:16,padding:18},summaryNumber:{color:'#1d4ed8',fontSize:30,fontWeight:'800'},summaryLabel:{color:'#1e40af',fontSize:14,fontWeight:'600'},sectionTitle:{color:'#0f172a',fontSize:19,fontWeight:'800',marginTop:8},historyRow:{alignItems:'center',backgroundColor:'#fff',borderRadius:12,flexDirection:'row',justifyContent:'space-between',padding:15},historyTitle:{color:'#0f172a',fontSize:16,fontWeight:'700',marginBottom:3},muted:{color:'#64748b',fontSize:14},checked:{color:'#15803d',fontWeight:'800'} });
