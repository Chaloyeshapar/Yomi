import { Stack } from 'expo-router';
import { Alert, FlatList, View } from 'react-native';

import { Empty, IconButton, Row } from '../components/ui';
import { formatTime } from '../lib/format';
import { play } from '../lib/play';
import { historyStore, playbackStore, prefsStore, setPrefs } from '../lib/store';

export default function HistoryScreen() {
  const history = historyStore.use();
  const playback = playbackStore.use();
  const { historyPaused } = prefsStore.use();
  const clear = () =>
    Alert.alert('Clear watch history?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => historyStore.set([]) },
    ]);
  return (
    <>
      <Stack.Screen
        options={{
          title: 'Watch history',
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              <IconButton icon={historyPaused ? 'play-circle-outline' : 'pause-circle-outline'} label={historyPaused ? 'Resume history' : 'Pause history'} onPress={() => setPrefs({ historyPaused: !historyPaused })} />
              <IconButton icon="trash-outline" label="Clear history" onPress={clear} />
            </View>
          ),
        }}
      />
      <FlatList
        data={history}
        keyExtractor={(e) => e.uri}
        contentContainerStyle={history.length ? undefined : { flex: 1 }}
        ListEmptyComponent={<Empty icon="time-outline" title={historyPaused ? 'History is paused' : 'Nothing watched yet'} />}
        renderItem={({ item }) => {
          const state = playback[item.uri];
          return (
            <Row icon="film-outline" title={item.title}
              subtitle={`${new Date(item.playedAt).toLocaleString()}${state?.duration ? ` · ${formatTime(state.position)} / ${formatTime(state.duration)}` : ''}`}
              onPress={() => play([item])}
              right={<IconButton icon="close" label="Remove from history" onPress={() => historyStore.set((l) => l.filter((e) => e.uri !== item.uri))} />} />
          );
        }}
      />
    </>
  );
}
