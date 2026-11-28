import Slider from '@react-native-community/slider';
import Constants from 'expo-constants';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';

import { Group, Icon, Row, Sheet, Toggle } from '../../components/ui';
import { exportBackup, importBackup } from '../../lib/backup';
import { playerButtons } from '../../lib/player-buttons';
import { useLibrary, groupFolders } from '../../lib/library';
import { sections, type Setting } from '../../lib/settings-schema';
import { defaultPrefs, playbackStore, prefsStore, searchStore, setPrefs } from '../../lib/store';
import { ButtonPreview } from '../../player/Controls';
import { useColors } from '../../theme';

function SliderRow({ setting }: { setting: Extract<Setting, { type: 'slider' }> }) {
  const colors = useColors();
  const stored = prefsStore.use()[setting.key];
  const [draft, setDraft] = useState<number | null>(null);
  const value = Math.round((draft ?? stored) * 100) / 100;
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 15, flex: 1 }}>{setting.title}</Text>
        <Text style={{ color: colors.muted }}>{value}{setting.unit}</Text>
      </View>
      <Slider
        accessibilityLabel={setting.title}
        style={{ height: 40 }}
        minimumValue={setting.min}
        maximumValue={setting.max}
        step={setting.step}
        value={stored}
        minimumTrackTintColor={colors.primary}
        maximumTrackTintColor={colors.border}
        thumbTintColor={colors.primary}
        onValueChange={setDraft}
        onSlidingComplete={(v) => { setPrefs({ [setting.key]: Math.round(v * 100) / 100 }); setDraft(null); }}
      />
    </View>
  );
}

export default function SettingsSection() {
  const { section = '' } = useLocalSearchParams<{ section: string }>();
  const colors = useColors();
  const prefs = prefsStore.use();
  const { allVideos } = useLibrary();
  const [choosing, setChoosing] = useState<Extract<Setting, { type: 'choice' }> | null>(null);
  const info = sections[section];
  if (!info) return null;

  const reset = () =>
    Alert.alert('Reset all settings?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: () => prefsStore.set(defaultPrefs) },
    ]);
  const restore = () =>
    importBackup()
      .then((done) => done && Alert.alert('Restored'))
      .catch((e) => Alert.alert('Could not restore', e.message));

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      <Stack.Screen options={{ title: info.title }} />
      {section === 'buttons' && (
        <View style={{ padding: 16, paddingBottom: 0 }}>
          <ButtonPreview size={prefs.controlSize} opacity={prefs.controlOpacity} backdrop={prefs.controlBackground} hidden={prefs.hiddenButtons} />
        </View>
      )}

      <Group>
        {info.settings.map((s) => {
          if (s.type === 'slider') return <SliderRow key={s.key} setting={s} />;
          if (s.type === 'toggle') {
            const flip = () => setPrefs({ [s.key]: !prefs[s.key] });
            return <Row key={s.key} title={s.title} subtitle={s.summary} onPress={flip} right={<Toggle value={prefs[s.key]} onChange={flip} label={s.title} />} />;
          }
          return <Row key={s.key} chevron title={s.title} subtitle={s.options.find(([v]) => v === prefs[s.key])?.[1]} onPress={() => setChoosing(s)} />;
        })}
      </Group>

      {section === 'buttons' && (
        <Group title="Show on the player">
          {playerButtons.map((b) => {
            const hidden = prefs.hiddenButtons.includes(b.id);
            const flip = () => setPrefs({ hiddenButtons: hidden ? prefs.hiddenButtons.filter((x) => x !== b.id) : [...prefs.hiddenButtons, b.id] });
            return <Row key={b.id} left={<Icon name={b.icon} size={22} />} title={b.label} onPress={flip} right={<Toggle value={!hidden} onChange={flip} label={b.label} />} />;
          })}
        </Group>
      )}

      {section === 'library' && (
        <Group title="Shown folders">
          {groupFolders(allVideos).map((f) => {
            const hidden = prefs.excludedFolders.includes(f.path);
            const flip = () => setPrefs({ excludedFolders: hidden ? prefs.excludedFolders.filter((p) => p !== f.path) : [...prefs.excludedFolders, f.path] });
            return <Row key={f.path} left={<Icon name="folder" size={28} color={prefs.folderColors[f.path] ?? colors.primary} />} title={f.name} subtitle={f.path} onPress={flip} right={<Toggle value={!hidden} onChange={flip} label={f.name} />} />;
          })}
        </Group>
      )}

      {section === 'general' && (
        <Group>
          <Row icon="cloud-upload" title="Back up settings and playlists" onPress={() => exportBackup().catch((e) => Alert.alert('Could not back up', e.message))} />
          <Row icon="cloud-download" iconColor="#34C759" title="Restore from backup" onPress={restore} />
          <Row icon="refresh" iconColor="#FF9F0A" title="Forget resume positions" onPress={() => { playbackStore.set({}); Alert.alert('Resume positions cleared'); }} />
          <Row icon="search" iconColor="#8E8E93" title="Clear search history" onPress={() => { searchStore.set([]); Alert.alert('Search history cleared'); }} />
          <Row icon="refresh-circle" iconColor="#FF3B30" title="Reset settings" onPress={reset} />
        </Group>
      )}

      {section === 'about' && (
        <Group>
          <Row title="Yomi" subtitle={`Version ${Constants.expoConfig?.version ?? ''}`} />
          <Row chevron icon="heart" iconColor="#FF2D55" title="Made by WhyUmar" onPress={() => Linking.openURL('https://github.com/whyumar')} />
          <Row chevron icon="code-slash" iconColor="#8E8E93" title="Source code" subtitle="github.com/whyumar/yomi" onPress={() => Linking.openURL('https://github.com/Chaloyeshapar/Yomi')} />
          <Row icon="document-text" title="License" subtitle="GNU GPL v3.0" />
        </Group>
      )}

      {choosing && (
        <Sheet visible title={choosing.title} onClose={() => setChoosing(null)}>
          {choosing.options.map(([value, label]) => (
            <Row key={value} title={label} icon={prefs[choosing.key] === value ? 'radio-button-on' : 'ellipse-outline'}
              onPress={() => { setPrefs({ [choosing.key]: value }); setChoosing(null); }} />
          ))}
        </Sheet>
      )}
    </ScrollView>
  );
}
