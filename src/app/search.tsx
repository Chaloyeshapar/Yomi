import { Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { LayoutButton } from '../components/layout';
import { MediaList } from '../components/media';
import { Field, IconButton, Row, SectionTitle } from '../components/ui';
import { sortVideos, useLibrary } from '../lib/library';
import { prefsStore, searchStore } from '../lib/store';

export default function SearchScreen() {
  const prefs = prefsStore.use();
  const searches = searchStore.use();
  const { videos } = useLibrary();
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results = words.length
    ? sortVideos(videos.filter((v) => words.every((w) => `${v.folder}/${v.title}`.toLowerCase().includes(w))), prefs)
    : [];
  const remember = () => {
    const q = query.trim();
    if (q) searchStore.set((list) => [q, ...list.filter((s) => s !== q)].slice(0, 10));
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Search', headerRight: () => <LayoutButton area="search" /> }} />
      <Field label="Search videos" value={query} onChangeText={setQuery} onBlur={remember} onSubmitEditing={remember} returnKeyType="search" autoFocus />
      {words.length ? (
        <MediaList area="search" videos={results} empty="No matches" />
      ) : (
        <ScrollView>
          {searches.length > 0 && <SectionTitle>Recent searches</SectionTitle>}
          {searches.map((s) => (
            <Row key={s} icon="time-outline" title={s} onPress={() => setQuery(s)}
              right={<IconButton icon="close" label={`Remove ${s}`} onPress={() => searchStore.set((l) => l.filter((x) => x !== s))} />} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}
