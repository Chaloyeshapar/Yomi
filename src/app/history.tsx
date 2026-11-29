import { Stack } from 'expo-router';
import { Alert, FlatList, View } from 'react-native';

import { Card, LayoutButton, useColumns } from '../components/layout';
import { Empty, IconButton, Row } from '../components/ui';
import { formatTime } from '../lib/format';
import { play } from '../lib/play';
import { historyStore, playbackStore, prefsStore, setPrefs } from '../lib/store';

export default function HistoryScreen() {
  const history = historyStore.use();
  const playback = playbackStore.use();
  const { historyPaused } = prefsStore.use();
  const columns = useColumns('history');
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
              <LayoutButton area="history" />
              <IconButton icon={historyPaused ? 'play-circle-outline' : 'pause-circle-outline'} label={historyPaused ? 'Resume history' : 'Pause history'} onPress={() => setPrefs({ historyPaused: !historyPaused })} />
              <IconButton icon="trash-outline" label="Clear history" onPress={clear} />
            </View>
          ),
        }}
      />
      <FlatList
        key={columns}
        numColumns={columns}
        data={history}
        keyExtractor={(e) => e.uri}
        contentContainerStyle={history.length ? { paddingHorizontal: columns > 1 ? 6 : 0 } : { flex: 1 }}
        ListEmptyComponent={<Empty icon="time-outline" title={historyPaused ? 'History is paused' : 'Nothing watched yet'} />}
        renderItem={({ item }) => {
          const state = playback[item.uri];
          const subtitle = `${new Date(item.playedAt).toLocaleString()}${state?.duration ? ` · ${formatTime(state.position)} / ${formatTime(state.duration)}` : ''}`;
          const remove = <IconButton icon="close" label="Remove from history" onPress={() => historyStore.set((l) => l.filter((e) => e.uri !== item.uri))} />;
          return columns > 1 ? (
            <Card columns={columns} uri={item.uri} title={item.title} subtitle={subtitle} actions={remove} onPress={() => play([item])} />
          ) : (
            <Row icon="film-outline" title={item.title} subtitle={subtitle} onPress={() => play([item])} right={remove} />
          );
        }}
      />
    </>
  );
}
