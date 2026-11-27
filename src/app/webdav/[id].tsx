import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList } from 'react-native';

import { Button, Empty, Row } from '../../components/ui';
import { formatSize, stripExtension } from '../../lib/format';
import { play } from '../../lib/play';
import { passwordKey } from '../../lib/secrets';
import { connectionStore } from '../../lib/store';
import { authHeaders, listDirectory, SUBTITLE_EXTENSIONS, VIDEO_EXTENSIONS, type DavEntry } from '../../lib/webdav';
import { useColors } from '../../theme';

export default function WebDavScreen() {
  const colors = useColors();
  const { id, url, name } = useLocalSearchParams<{ id: string; url?: string; name?: string }>();
  const connection = connectionStore.use().find((c) => c.id === id);
  const [result, setResult] = useState<{ entries: DavEntry[]; headers: Record<string, string> } | null>(null);
  const [error, setError] = useState('');

  // Only browse addresses on the saved server, so the password is never sent elsewhere.
  const target = connection && url?.startsWith(connection.url.split('/').slice(0, 3).join('/') + '/') ? url : connection?.url;

  const load = useCallback(async () => {
    if (!connection || !target) return;
    setError('');
    setResult(null);
    try {
      const headers = authHeaders(connection.username, (await SecureStore.getItemAsync(passwordKey(connection.id))) ?? '');
      setResult({ headers, entries: await listDirectory(target, headers) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [connection, target]);

  useEffect(() => {
    load();
  }, [load]);

  const title = <Stack.Screen options={{ title: name ?? connection?.name ?? 'Server' }} />;
  if (error)
    return (
      <Empty icon="cloud-offline-outline" title="Could not open folder" detail={error}>
        {title}
        <Button label="Try again" onPress={load} />
      </Empty>
    );
  if (!result) return <>{title}<ActivityIndicator style={{ flex: 1 }} color={colors.text} /></>;

  const visible = result.entries.filter((e) => e.isDirectory || VIDEO_EXTENSIONS.test(e.name));
  const videos = visible.filter((e) => !e.isDirectory);
  const subtitles = result.entries.filter((e) => SUBTITLE_EXTENSIONS.test(e.name));
  const items = videos.map((v) => ({
    uri: v.url,
    title: v.name,
    headers: result.headers,
    subtitleUri: subtitles.find((s) => stripExtension(s.name).startsWith(stripExtension(v.name)))?.url,
  }));

  return (
    <>
      {title}
      <FlatList
        data={visible}
        keyExtractor={(e) => e.url}
        contentContainerStyle={visible.length ? undefined : { flex: 1 }}
        ListEmptyComponent={<Empty icon="folder-open-outline" title="No videos here" />}
        renderItem={({ item }) => (
          <Row icon={item.isDirectory ? 'folder' : 'film'} title={item.name}
            subtitle={item.isDirectory ? undefined : formatSize(item.size)}
            onPress={() =>
              item.isDirectory
                ? router.push({ pathname: '/webdav/[id]', params: { id, url: item.url, name: item.name } })
                : play(items, videos.indexOf(item))
            } />
        )}
      />
    </>
  );
}
