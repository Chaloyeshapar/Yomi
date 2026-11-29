import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { Card, Cards, LayoutButton, useColumns } from '../../components/layout';
import { Empty, Fab, IconButton, Prompt, Row } from '../../components/ui';
import { formatTime } from '../../lib/format';
import { play } from '../../lib/play';
import { playlistStore } from '../../lib/store';
import type { Playlist } from '../../lib/types';

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const playlist = playlistStore.use().find((p) => p.id === id);
  const [renaming, setRenaming] = useState(false);
  const columns = useColumns('playlists');
  if (!playlist) return <Empty icon="remove-circle-outline" title="This playlist no longer exists" />;

  const change = (patch: Partial<Playlist>) => playlistStore.set((l) => l.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const move = (from: number, to: number) => {
    const items = [...playlist.items];
    items.splice(to, 0, ...items.splice(from, 1));
    change({ items });
  };
  const destroy = () =>
    Alert.alert('Delete playlist?', 'Your video files are not touched.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { router.back(); playlistStore.set((l) => l.filter((p) => p.id !== id)); } },
    ]);

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: playlist.name,
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              <LayoutButton area="playlists" />
              <IconButton icon="create-outline" label="Rename" onPress={() => setRenaming(true)} />
              <IconButton icon="trash-outline" label="Delete playlist" onPress={destroy} />
            </View>
          ),
        }}
      />
      {playlist.items.length ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 96 }}>
          <Cards flush={columns === 1}>
            {playlist.items.map((item, i) => {
              const grid = columns > 1;
              const subtitle = item.duration ? formatTime(item.duration) : undefined;
              const actions = (
                <View style={{ flexDirection: 'row' }}>
                  <IconButton icon={grid ? 'chevron-back' : 'chevron-up'} label="Move up" disabled={i === 0} onPress={() => move(i, i - 1)} />
                  <IconButton icon={grid ? 'chevron-forward' : 'chevron-down'} label="Move down" disabled={i === playlist.items.length - 1} onPress={() => move(i, i + 1)} />
                  <IconButton icon="close" label="Remove" onPress={() => change({ items: playlist.items.filter((_, x) => x !== i) })} />
                </View>
              );
              return grid ? (
                <Card key={item.uri} columns={columns} uri={item.uri} title={item.title} subtitle={subtitle} actions={actions} onPress={() => play(playlist.items, i)} />
              ) : (
                <View key={item.uri} style={{ width: '100%' }}>
                  <Row icon="film-outline" title={item.title} subtitle={subtitle} onPress={() => play(playlist.items, i)} right={actions} />
                </View>
              );
            })}
          </Cards>
        </ScrollView>
      ) : (
        <Empty icon="add-circle-outline" title="Empty playlist" detail="Long-press videos in your library to add them." />
      )}
      {playlist.items.length > 0 && <Fab icon="play" label="Play all" onPress={() => play(playlist.items)} />}
      {renaming && <Prompt title="Rename playlist" label="Name" confirm="Save" initial={playlist.name} onClose={() => setRenaming(false)} onSubmit={(name) => change({ name })} />}
    </View>
  );
}
