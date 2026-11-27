import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { TAB_BAR_HEIGHT } from '../../components/tab-bar';
import { Empty, Fab, Group, Prompt, Row } from '../../components/ui';
import { createPlaylist, playlistStore } from '../../lib/store';

export default function PlaylistsScreen() {
  const playlists = playlistStore.use();
  const [creating, setCreating] = useState(false);
  return (
    <View style={{ flex: 1 }}>
      {playlists.length ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 180 }}>
          <Group>
          {playlists.map((p) => (
            <Row key={p.id} chevron icon="list" title={p.name} subtitle={`${p.items.length} videos`}
              onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: p.id } })} />
          ))}
          </Group>
        </ScrollView>
      ) : (
        <Empty icon="add-circle-outline" title="No playlists yet" detail="Long-press videos to add them, or create an empty playlist." />
      )}
      <Fab bottom={TAB_BAR_HEIGHT + 20} icon="add" label="New playlist" onPress={() => setCreating(true)} />
      {creating && <Prompt title="New playlist" label="Name" confirm="Create" onClose={() => setCreating(false)} onSubmit={(name) => createPlaylist(name)} />}
    </View>
  );
}
