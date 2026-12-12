import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { supabase } from '@/lib/supabase';

type Event = { id: string; title: string; event_date: string; event_type: string; status: string };
type ScanResponse = { status: string; message: string; student_name?: string };

export default function AttendanceScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('Preparing camera…');

  async function loadOpenEvent() {
    setLoading(true);
    const { data, error } = await supabase.from('events').select('*').eq('status', 'open').order('event_date', { ascending: false }).limit(1).maybeSingle();
    setLoading(false);
    if (error) Alert.alert('Could not load events', error.message);
    setEvent(data as Event | null);
  }

  async function startWeeklyMeeting() {
    setLoading(true);
    const today = new Date().toISOString().slice(0, 10);
    const { data, error } = await supabase.from('events').insert({ title: 'Weekly Meeting', event_type: 'weekly_meeting', event_date: today, status: 'open' }).select().single();
    setLoading(false);
    if (error) return Alert.alert('Could not start meeting', error.message);
    setEvent(data as Event);
  }

  useEffect(() => { const timer = setTimeout(() => void loadOpenEvent(), 0); return () => clearTimeout(timer); }, []);

  async function scanQr(data: string) {
    if (!event || scanning) return;
    setScanning(true);
    setScanStatus('QR detected. Saving attendance…');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data)) {
      Alert.alert('Invalid QR code', 'This is not a student QR code from Attendance QR.');
      setScanStatus('Ready to scan a student QR code');
      setScanning(false);
      return;
    }
    const { data: result, error } = await supabase.rpc('scan_attendance', { p_event_id: event.id, p_qr_token: data });
    if (error) { Alert.alert('Scan failed', error.message); setScanStatus(`Save failed: ${error.message}`); }
    else {
      const response = result as ScanResponse;
      Alert.alert(response.status === 'recorded' ? 'Attendance recorded' : 'Scan result', response.student_name ? `${response.message}\n${response.student_name}` : response.message);
      setScanStatus(response.message);
    }
    setTimeout(() => { setScanning(false); setScanStatus('Ready to scan a student QR code'); }, 1200);
  }

  async function closeEvent() {
    if (!event) return;
    const { error } = await supabase.from('events').update({ status: 'closed' }).eq('id', event.id);
    if (error) return Alert.alert('Could not close event', error.message);
    Alert.alert('Attendance closed', `${event.title} is now closed.`);
    router.back();
  }

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#2563eb" /></View>;
  if (!event) return <SafeAreaView style={styles.page}><View style={styles.empty}><Text style={styles.title}>No meeting is open</Text><Text style={styles.text}>Start today’s weekly meeting before scanning student QR codes.</Text><Pressable style={styles.button} onPress={() => void startWeeklyMeeting()}><Text style={styles.buttonText}>Start weekly meeting</Text></Pressable></View></SafeAreaView>;
  if (!permission) return <View style={styles.center}><ActivityIndicator /></View>;
  if (!permission.granted) return <SafeAreaView style={styles.page}><View style={styles.empty}><Text style={styles.title}>Camera permission needed</Text><Text style={styles.text}>Allow camera access to scan student QR codes.</Text><Pressable style={styles.button} onPress={() => void requestPermission()}><Text style={styles.buttonText}>Allow camera</Text></Pressable></View></SafeAreaView>;

  return <View style={styles.scanner}><CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onCameraReady={() => setScanStatus('Ready to scan a student QR code')} onMountError={({ message }) => setScanStatus(`Camera error: ${message}`)} onBarcodeScanned={scanning ? undefined : ({ data }) => void scanQr(data)} /><SafeAreaView style={styles.overlay}><View style={styles.top}><Text style={styles.eventLabel}>OPEN EVENT</Text><Text style={styles.eventTitle}>{event.title}</Text><Text style={styles.eventDate}>{event.event_date}</Text><Pressable style={styles.closeButton} onPress={() => void closeEvent()}><Text style={styles.closeText}>Close attendance</Text></Pressable></View><View style={styles.frame}/><Text style={styles.hint}>{scanStatus}</Text></SafeAreaView></View>;
}

const styles = StyleSheet.create({ page:{flex:1,backgroundColor:'#f8fafc'},center:{alignItems:'center',flex:1,justifyContent:'center'},empty:{flex:1,gap:14,justifyContent:'center',padding:28},title:{color:'#0f172a',fontSize:26,fontWeight:'800'},text:{color:'#64748b',fontSize:16,lineHeight:24},button:{alignItems:'center',backgroundColor:'#2563eb',borderRadius:12,marginTop:8,padding:16},buttonText:{color:'#fff',fontSize:16,fontWeight:'800'},scanner:{backgroundColor:'#000',flex:1},overlay:{flex:1,justifyContent:'space-between',padding:24},top:{alignSelf:'stretch',backgroundColor:'rgba(15,23,42,.76)',borderRadius:14,padding:14},eventLabel:{color:'#93c5fd',fontSize:11,fontWeight:'800',letterSpacing:1},eventTitle:{color:'#fff',fontSize:20,fontWeight:'800',marginTop:3},eventDate:{color:'#cbd5e1',fontSize:14,marginTop:2},closeButton:{alignSelf:'flex-start',backgroundColor:'#991b1b',borderRadius:8,marginTop:12,paddingHorizontal:10,paddingVertical:8},closeText:{color:'#fff',fontSize:13,fontWeight:'800'},frame:{alignSelf:'center',borderColor:'#fff',borderRadius:24,borderWidth:3,height:260,width:260},hint:{alignSelf:'center',color:'#fff',fontSize:16,fontWeight:'700',marginBottom:22,textAlign:'center'} });
