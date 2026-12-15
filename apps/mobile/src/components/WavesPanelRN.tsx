import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { WaveCategory, WaveId, WaveState } from '@luminova/types';
import { WAVE_CATALOG } from '@luminova/types';

const categories: Array<{ id: WaveCategory; label: string }> = [
  { id: 'foundation', label: 'Foundation' },
  { id: 'character', label: 'Characters' },
  { id: 'platform', label: 'Platform' },
  { id: 'creative', label: 'Creative' },
];

export function WavesPanelRN({
  waves,
  onUpdate,
}: {
  waves: WaveState[];
  onUpdate: (waveId: WaveId, patch: Record<string, unknown>) => void;
}) {
  const [category, setCategory] = useState<WaveCategory>('foundation');
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<number, string>>({});

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return WAVE_CATALOG.filter((wave) =>
      wave.category === category
      && (!term || `${wave.title} ${wave.description}`.toLowerCase().includes(term)),
    );
  }, [category, query]);

  return (
    <View style={styles.flex}>
      <Text style={styles.title}>Couple OS · 70 waves</Text>
      <Text style={styles.subtitle}>
        Shared status and notes sync live. Device and provider features require their listed permissions or setup.
      </Text>
      <TextInput
        style={styles.search}
        value={query}
        onChangeText={setQuery}
        placeholder="Search all waves"
        placeholderTextColor="rgba(255,255,255,0.4)"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>
        {categories.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={[styles.tab, category === item.id && styles.tabActive]}
            onPress={() => setCategory(item.id)}
          >
            <Text style={styles.tabText}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        {visible.map((wave) => {
          const state = waves.find((item) => item.waveId === wave.id);
          const active = Boolean(state?.state.active);
          const value = Number(state?.state.value ?? 0);
          const note = drafts[wave.id] ?? String(state?.state.note ?? '');
          return (
            <View key={wave.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardText}>
                  <Text style={styles.waveNumber}>WAVE {wave.id}</Text>
                  <Text style={styles.cardTitle}>{wave.title}</Text>
                </View>
                <TouchableOpacity
                  style={[styles.toggle, active && styles.toggleActive]}
                  onPress={() => onUpdate(wave.id, { active: !active })}
                >
                  <Text style={styles.toggleText}>{active ? 'Active' : 'Enable'}</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.description}>{wave.description}</Text>
              <Text style={styles.requirement}>
                {wave.requirement === 'none' ? 'Built in' : wave.requirement}
              </Text>
              <Text style={styles.disclaimer}>
                Status tracking does not grant permissions or connect a provider.
              </Text>
              <View style={styles.noteRow}>
                <TextInput
                  style={styles.note}
                  value={note}
                  onChangeText={(text: string) =>
                    setDrafts((prev) => ({ ...prev, [wave.id]: text }))
                  }
                  placeholder="Shared note"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                />
                <TouchableOpacity
                  style={styles.save}
                  onPress={() => onUpdate(wave.id, { note })}
                >
                  <Text style={styles.saveText}>Save</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                onPress={() => onUpdate(wave.id, { value: value + 1 })}
              >
                <Text style={styles.progress}>Shared progress · {value}</Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, padding: 16 },
  title: { color: '#FFF6FA', fontSize: 24, fontWeight: '700' },
  subtitle: { color: 'rgba(255,246,250,0.55)', fontSize: 12, marginTop: 4 },
  search: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    color: '#FFF6FA',
    padding: 12,
    marginTop: 14,
  },
  tabs: { maxHeight: 52, marginTop: 10 },
  tab: {
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.07)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginRight: 8,
  },
  tabActive: { backgroundColor: 'rgba(255,92,240,0.28)' },
  tabText: { color: '#FFF6FA', fontWeight: '600' },
  list: { flex: 1, marginTop: 10 },
  listContent: { gap: 10, paddingBottom: 30 },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.055)',
    padding: 14,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  cardText: { flex: 1 },
  waveNumber: { color: 'rgba(255,255,255,0.35)', fontSize: 10, letterSpacing: 1.5 },
  cardTitle: { color: '#FFF6FA', fontSize: 16, fontWeight: '700', marginTop: 3 },
  toggle: { borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: 12, paddingVertical: 7 },
  toggleActive: { backgroundColor: 'rgba(127,255,212,0.18)' },
  toggleText: { color: '#FFF6FA', fontSize: 11, fontWeight: '600' },
  description: { color: 'rgba(255,246,250,0.55)', fontSize: 12, lineHeight: 18, marginTop: 8 },
  requirement: { color: 'rgba(255,255,255,0.35)', fontSize: 10, marginTop: 8, textTransform: 'uppercase' },
  disclaimer: { color: 'rgba(255,255,255,0.35)', fontSize: 10, marginTop: 5, lineHeight: 14 },
  noteRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  note: {
    flex: 1,
    minHeight: 42,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    color: '#FFF6FA',
    paddingHorizontal: 12,
  },
  save: { borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 14, justifyContent: 'center' },
  saveText: { color: '#FFF6FA', fontWeight: '600' },
  progress: { color: 'rgba(255,255,255,0.45)', fontSize: 11, marginTop: 10 },
});
