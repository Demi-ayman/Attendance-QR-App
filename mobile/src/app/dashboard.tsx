import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';

import { supabase } from '@/lib/supabase';

type AttendanceRow = { id: string; events: { id: string; title: string; event_date: string }[] };
type Summary = { today: number; week: number; busiestLabel: string; busiestCount: number };

function startOfWeek(date: Date) {
  const result = new Date(date);
  const day = result.getDay();
  result.setDate(result.getDate() - (day === 0 ? 6 : day - 1));
  return result.toISOString().slice(0, 10);
}

export default function DashboardScreen() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadDashboard() {
    setLoading(true);
    const today = new Date().toISOString().slice(0, 10);
    const weekStart = startOfWeek(new Date());
    const { data, error } = await supabase.from('attendance').select('id, events(id, title, event_date)').gte('checked_in_at', `${weekStart}T00:00:00.000Z`);
    setLoading(false);
    if (error) return Alert.alert('Could not load dashboard', error.message);
    const rows = (data || []) as AttendanceRow[];
    const perEvent = new Map<string, { title: string; date: string; count: number }>();
    let todayCount = 0;
    for (const row of rows) {
      const event = row.events[0];
      if (!event) continue;
      if (event.event_date === today) todayCount += 1;
      const current = perEvent.get(event.id) || { title: event.title, date: event.event_date, count: 0 };
      current.count += 1;
      perEvent.set(event.id, current);
    }
    const busiest = [...perEvent.values()].sort((a, b) => b.count - a.count)[0];
    setSummary({ today: todayCount, week: rows.length, busiestLabel: busiest ? `${busiest.title} · ${busiest.date}` : 'No attendance yet', busiestCount: busiest?.count || 0 });
  }

  useEffect(() => { const timer = setTimeout(() => void loadDashboard(), 0); return () => clearTimeout(timer); }, []);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#2563eb" /></View>;
  return <SafeAreaView style={styles.page}><ScrollView contentContainerStyle={styles.content} refreshControl={undefined}>
    <View><Text style={styles.eyebrow}>OVERVIEW</Text><Text style={styles.title}>Attendance dashboard</Text><Text style={styles.subtitle}>Your meeting attendance for this week.</Text></View>
    <View style={styles.statRow}><Card label="Today" value={summary?.today || 0} color="#2563eb"/><Card label="This week" value={summary?.week || 0} color="#0f766e"/></View>
    <View style={styles.busiest}><Text style={styles.busiestLabel}>HIGHEST ATTENDANCE</Text><Text style={styles.busiestTitle}>{summary?.busiestLabel}</Text><Text style={styles.busiestCount}>{summary?.busiestCount || 0} students checked in</Text></View>
    <Pressable style={styles.refresh} onPress={() => void loadDashboard()}><Text style={styles.refreshText}>Refresh dashboard</Text></Pressable>
  </ScrollView></SafeAreaView>;
}

function Card({ label, value, color }: { label: string; value: number; color: string }) { return <View style={styles.card}><Text style={[styles.number, { color }]}>{value}</Text><Text style={styles.cardLabel}>{label}</Text></View>; }
const styles = StyleSheet.create({ page:{flex:1,backgroundColor:'#f8fafc'},center:{alignItems:'center',flex:1,justifyContent:'center'},content:{gap:18,padding:20,paddingBottom:36},eyebrow:{color:'#2563eb',fontSize:12,fontWeight:'800',letterSpacing:1.2},title:{color:'#0f172a',fontSize:29,fontWeight:'800',marginTop:4},subtitle:{color:'#64748b',fontSize:15,marginTop:5},statRow:{flexDirection:'row',gap:12},card:{backgroundColor:'#fff',borderRadius:18,flex:1,padding:20},number:{fontSize:34,fontWeight:'800'},cardLabel:{color:'#64748b',fontSize:14,fontWeight:'700',marginTop:4},busiest:{backgroundColor:'#0f172a',borderRadius:18,gap:7,padding:22},busiestLabel:{color:'#93c5fd',fontSize:11,fontWeight:'800',letterSpacing:1},busiestTitle:{color:'#fff',fontSize:20,fontWeight:'800'},busiestCount:{color:'#cbd5e1',fontSize:15},refresh:{alignItems:'center',borderColor:'#2563eb',borderRadius:12,borderWidth:1,padding:14},refreshText:{color:'#2563eb',fontSize:16,fontWeight:'800'} });
