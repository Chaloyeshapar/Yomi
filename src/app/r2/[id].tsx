import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl, View } from 'react-native';

import { R2Thumbnail } from '../../components/r2-thumbnail';
import { Button, Empty, IconButton, Prompt, Row } from '../../components/ui';
import { formatSize } from '../../lib/format';
import { play } from '../../lib/play';
import { listR2Videos } from '../../lib/r2';
import {
  cancelDownload, deleteVideo, downloadVideo, findDownload, r2Credentials, renameVideo, useActiveDownloads,
} from '../../lib/r2-library';
import { baseName, r2Uri, type R2ListedObject } from '../../lib/r2-utils';
import { r2DownloadsStore, r2Store } from '../../lib/store';
import { useColors } from '../../theme';

const message = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

export default function R2StorageScreen() {
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const storage = r2Store.use().find((item) => item.id === id);
  const downloads = r2DownloadsStore.use();
  const active = useActiveDownloads();
  const [objects, setObjects] = useState<R2ListedObject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<{ key: string; label: string } | null>(null);
  const [renameTarget, setRenameTarget] = useState<R2ListedObject | null>(null);

  const load = useCallback(async () => {
    if (!storage) return;
    setLoading(true);
    setError('');
    try {
      setObjects(await listR2Videos(await r2Credentials(storage.id)));
    } catch (cause) {
      setError(message(cause));
    } finally {
      setLoading(false);
    }
  }, [storage]);

  useEffect(() => { void load(); }, [load]);

  if (!storage) {
    return <Empty icon="cloud-offline-outline" title="Storage not found" detail="This R2 connection may have been removed.">
      <Button label="Back to Network" onPress={() => router.back()} />
    </Empty>;
  }

  /** Runs a rename or delete, one at a time, then refreshes the list. */
  const change = async (object: R2ListedObject, label: string, failure: string, action: () => Promise<void>) => {
    setBusy({ key: object.key, label });
    try {
      await action();
    } catch (cause) {
      Alert.alert(failure, message(cause));
    } finally {
      setBusy(null);
      await load();
    }
  };

  const confirmDelete = (object: R2ListedObject) =>
    Alert.alert(
      'Delete from R2?',
      `${object.key}${findDownload(storage.id, object.key) ? '\n\nThe downloaded copy on this phone is kept.' : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void change(object, 'Deleting…', 'Could not delete', () => deleteVideo(storage.id, object.key)) },
      ],
    );

  const playFrom = (index: number) =>
    play(objects.map((o) => ({ uri: r2Uri(storage.id, o.key), title: baseName(o.key), size: o.size })), index);

  return (
    <>
      <Stack.Screen options={{ title: storage.name }} />
      {loading && !objects.length ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : error && !objects.length ? (
        <Empty icon="cloud-offline-outline" title="Could not open R2 bucket" detail={error}>
          <Button label="Try again" onPress={() => void load()} />
        </Empty>
      ) : (
        <FlatList
          data={objects}
          // Fewer off-screen rows means fewer thumbnails fetched ahead.
          windowSize={2}
          initialNumToRender={6}
          maxToRenderPerBatch={4}
          keyExtractor={(item) => item.key}
          contentContainerStyle={objects.length ? { paddingBottom: 32 } : { flex: 1 }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />}
          ListHeaderComponent={error ? <Row icon="alert-circle" iconColor={colors.danger} title="Could not refresh" subtitle={error} onPress={() => void load()} /> : undefined}
          ListEmptyComponent={<Empty icon="film-outline" title="No video files" detail="This bucket does not contain supported video files." />}
          renderItem={({ item, index }) => {
            const uri = r2Uri(storage.id, item.key);
            const running = active.find((d) => d.uri === uri);
            const saved = downloads.some((d) => d.storageId === storage.id && d.key === item.key) && !!findDownload(storage.id, item.key, item.size);
            const status =
              busy?.key === item.key ? busy.label
              : running ? (running.saving ? 'Saving…' : `Downloading ${running.percent}%`)
              : `${formatSize(item.size)}${saved ? ' · Downloaded' : ''}`;
            const locked = !!busy || !!running;
            return (
              <Row
                left={<R2Thumbnail storageId={storage.id} object={item} saved={saved} />}
                title={baseName(item.key)}
                subtitle={item.key.includes('/') ? `${status} · ${item.key.slice(0, item.key.lastIndexOf('/'))}` : status}
                onPress={() => playFrom(index)}
                right={
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {running ? (
                      <IconButton icon="close-circle-outline" label={`Cancel download of ${item.key}`} disabled={running.saving} onPress={() => cancelDownload(uri)} />
                    ) : (
                      <IconButton icon="download-outline" label={`Download ${item.key}`} disabled={!!busy || saved} onPress={() => void downloadVideo(storage, item)} />
                    )}
                    <IconButton icon="pencil-outline" label={`Rename ${item.key}`} disabled={locked} onPress={() => setRenameTarget(item)} />
                    <IconButton icon="trash-outline" label={`Delete ${item.key}`} color={colors.danger} disabled={locked} onPress={() => confirmDelete(item)} />
                  </View>
                }
              />
            );
          }}
        />
      )}
      {renameTarget && (
        <Prompt
          title="Rename R2 file"
          label="New file name"
          initial={baseName(renameTarget.key)}
          confirm="Rename"
          onClose={() => setRenameTarget(null)}
          onSubmit={(value) => void change(renameTarget, 'Renaming…', 'Could not rename', () => renameVideo(storage.id, renameTarget, value))}
        />
      )}
    </>
  );
}
