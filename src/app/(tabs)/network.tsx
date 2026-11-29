import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import * as SecureStore from 'expo-secure-store';
import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';

import { Card, Cards, LayoutButton, useColumns } from '../../components/layout';
import { Button, Field, Group, IconButton, Prompt, Row, SectionTitle, Sheet, Toggle } from '../../components/ui';
import { hasBuiltinR2, unlockBuiltinR2 } from '../../lib/builtin-r2';
import { formatSize, titleFromUri } from '../../lib/format';
import { passwordKey, r2AccessKeyKey, r2SecretKeyKey } from '../../lib/secrets';
import { play } from '../../lib/play';
import {
  connectionStore, newId, prefsStore, r2DownloadsStore, r2Store, setPrefs,
} from '../../lib/store';
import { testR2Connection, type R2Credentials } from '../../lib/r2';
import { cancelDownload, removeDownload, removeStorage, useActiveDownloads } from '../../lib/r2-library';
import { BUILTIN_R2_ID, parseAccountId, r2Uri } from '../../lib/r2-utils';
import { authHeaders, listDirectory } from '../../lib/webdav';
import { useColors } from '../../theme';

function AddServer({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ name: '', url: '', username: '', password: '' });
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    const url = form.url.trim().replace(/\/*$/, '/');
    if (!/^https?:\/\/[^/]+/i.test(url)) return Alert.alert('Check the address', 'It should start with http:// or https://');
    setBusy(true);
    try {
      await listDirectory(url, authHeaders(form.username, form.password));
      const id = newId();
      await SecureStore.setItemAsync(passwordKey(id), form.password);
      connectionStore.set((l) => [...l, { id, name: form.name.trim() || url, url, username: form.username }]);
      onClose();
    } catch (error) {
      Alert.alert('Could not connect', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible title="Add WebDAV server" onClose={onClose}>
      <Field label="Name (optional)" value={form.name} onChangeText={set('name')} />
      <Field label="Address" placeholder="https://example.com/dav/" keyboardType="url" value={form.url} onChangeText={set('url')} />
      <Field label="Username" value={form.username} onChangeText={set('username')} />
      <Field label="Password" secureTextEntry value={form.password} onChangeText={set('password')} />
      <View style={{ padding: 16 }}>
        <Button label={busy ? 'Connecting…' : 'Connect'} onPress={() => !busy && save()} />
      </View>
    </Sheet>
  );
}

function AddR2Storage({ onClose }: { onClose: () => void }) {
  const colors = useColors();
  const [form, setForm] = useState({
    name: '', accountId: '', bucket: '', accessKeyId: '', secretAccessKey: '',
  });
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  const save = async () => {
    const accountId = parseAccountId(form.accountId);
    const bucket = form.bucket.trim();
    const accessKeyId = form.accessKeyId.trim();
    const secretAccessKey = form.secretAccessKey.trim();
    if (!accountId) {
      Alert.alert('Check the Account ID', 'Enter the 32-character Account ID from the R2 overview, or paste the S3 endpoint address.');
      return;
    }
    if (bucket.length < 3 || bucket.length > 63 || !/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(bucket) || bucket.includes('..')) {
      Alert.alert('Check the bucket name', 'Use a valid R2 bucket name (3–63 lowercase letters, numbers, dots or hyphens).');
      return;
    }
    if (!accessKeyId || !secretAccessKey) {
      Alert.alert('Missing API credentials', 'Enter both the Access Key ID and Secret Access Key.');
      return;
    }

    const credentials: R2Credentials = {
      accountId, bucket, accessKeyId, secretAccessKey,
    };
    const id = newId();
    setBusy(true);
    try {
      // Test the exact bucket and credentials before saving anything.
      await testR2Connection(credentials);
      await SecureStore.setItemAsync(r2AccessKeyKey(id), accessKeyId);
      await SecureStore.setItemAsync(r2SecretKeyKey(id), secretAccessKey);
      r2Store.set((list) => [
        ...list,
        { id, name: form.name.trim() || bucket, accountId, bucket },
      ]);
      onClose();
    } catch (error) {
      await Promise.all([
        SecureStore.deleteItemAsync(r2AccessKeyKey(id)).catch(() => {}),
        SecureStore.deleteItemAsync(r2SecretKeyKey(id)).catch(() => {}),
      ]);
      Alert.alert('Could not add R2 storage', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible title="Add Cloudflare R2 storage" onClose={onClose}>
      <Text style={{ color: colors.muted, fontSize: 13, paddingHorizontal: 16, paddingBottom: 8 }}>Create an R2 API token in Cloudflare with Object Read &amp; Write access, scoped to this bucket. Use the Account ID from the R2 overview; Yomi fills in the endpoint and region automatically.</Text>
      <Field label="Name (optional)" placeholder="My video archive" value={form.name} onChangeText={set('name')} />
      <Field label="Cloudflare Account ID" placeholder="Account ID or S3 endpoint" value={form.accountId} onChangeText={set('accountId')} />
      <Field label="R2 bucket name" placeholder="my-video-bucket" value={form.bucket} onChangeText={set('bucket')} />
      <Field label="Access Key ID" value={form.accessKeyId} onChangeText={set('accessKeyId')} />
      <Field label="Secret Access Key" secureTextEntry value={form.secretAccessKey} onChangeText={set('secretAccessKey')} />
      <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
        <Button label={busy ? 'Checking credentials…' : 'Test and save'} onPress={() => !busy && save()} />
      </View>
      <View style={{ padding: 16 }}>
        <Button label="Close" quiet onPress={onClose} />
      </View>
    </Sheet>
  );
}

function UnlockR2({ onClose }: { onClose: () => void }) {
  const colors = useColors();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const unlock = async () => {
    if (busy || !password.trim()) return;
    setBusy(true);
    try {
      await unlockBuiltinR2(password);
      onClose();
    } catch (error) {
      Alert.alert('Could not unlock', error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  };

  return (
    <Sheet visible title="Unlock shared storage" onClose={onClose}>
      <Text style={{ color: colors.muted, fontSize: 13, paddingHorizontal: 16 }}>Enter the access password. You only need to do this once on this phone.</Text>
      <Field label="Password" secureTextEntry keyboardType="number-pad" value={password} onChangeText={setPassword} onSubmitEditing={unlock} editable={!busy} autoFocus />
      <View style={{ padding: 16 }}>
        <Button label={busy ? 'Unlocking…' : 'Unlock'} onPress={() => void unlock()} />
      </View>
    </Sheet>
  );
}

export default function NetworkScreen() {
  const connections = connectionStore.use();
  const r2Connections = r2Store.use();
  const downloads = r2DownloadsStore.use();
  const prefs = prefsStore.use();
  const active = useActiveDownloads();
  const [dialog, setDialog] = useState<'stream' | 'server' | 'r2' | 'unlock' | null>(null);
  const columns = useColumns('network');
  const grid = columns > 1;
  const locked = hasBuiltinR2() && !r2Connections.some((storage) => storage.id === BUILTIN_R2_ID);
  const flipR2Thumbnails = () => setPrefs({ r2Thumbnails: !prefs.r2Thumbnails });

  const forget = (id: string, name: string) =>
    Alert.alert('Remove server?', name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive',
        onPress: () => {
          connectionStore.set((l) => l.filter((c) => c.id !== id));
          SecureStore.deleteItemAsync(passwordKey(id));
        },
      },
    ]);

  const forgetR2 = (id: string, name: string) =>
    Alert.alert(id === BUILTIN_R2_ID ? 'Lock shared storage?' : 'Remove R2 storage?', `${name}\n\nFiles in R2 and offline downloads are kept.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: id === BUILTIN_R2_ID ? 'Lock' : 'Remove', style: 'destructive',
        onPress: () => void removeStorage(id).catch((error) => Alert.alert('Could not remove storage', String(error?.message ?? error))),
      },
    ]);

  const forgetDownload = (download: (typeof downloads)[number]) =>
    Alert.alert('Delete offline download?', download.name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: () =>
          void removeDownload(download)
            .then((galleryRemoved) => {
              if (!galleryRemoved) Alert.alert('Offline copy deleted', 'The Gallery copy could not be removed and may still be there.');
            })
            .catch((error) => Alert.alert('Could not delete download', String(error?.message ?? error))),
      },
    ]);

  const openR2 = (id: string) => router.push({ pathname: '/r2/[id]', params: { id } });

  // r2:// addresses share resume positions with streaming the same video.
  const playDownload = (index: number) =>
    play(downloads.map((d) => ({ uri: r2Uri(d.storageId, d.key), title: d.name })), index);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
      <Tabs.Screen options={{ headerRight: () => <View style={{ paddingRight: 4 }}><LayoutButton area="network" /></View> }} />
      <Group title="Stream">
        <Row chevron icon="link" title="Play from URL" subtitle="HTTP, HLS, DASH and RTSP links" onPress={() => setDialog('stream')} />
      </Group>
      {grid ? (
        <>
          <SectionTitle>WebDAV servers</SectionTitle>
          <Cards>
            {connections.map((c) => (
              <Card key={c.id} columns={columns} icon="server" iconColor="#5856D6" title={c.name} subtitle={c.url}
                onPress={() => router.push({ pathname: '/webdav/[id]', params: { id: c.id } })}
                actions={<IconButton icon="trash-outline" label={`Remove ${c.name}`} onPress={() => forget(c.id, c.name)} />} />
            ))}
            <Card columns={columns} icon="add" iconColor="#34C759" title="Add server" onPress={() => setDialog('server')} />
          </Cards>
          <SectionTitle>Cloudflare R2 storage</SectionTitle>
          <Cards>
            {locked && <Card columns={columns} icon="lock-closed" iconColor="#F38020" title="Shared storage" subtitle="Password needed" onPress={() => setDialog('unlock')} />}
            {r2Connections.map((storage) => (
              <Card key={storage.id} columns={columns} icon="cloud" iconColor="#F38020" title={storage.name} subtitle={storage.bucket}
                onPress={() => openR2(storage.id)}
                actions={<IconButton icon={storage.id === BUILTIN_R2_ID ? 'lock-closed-outline' : 'trash-outline'} label={`Remove ${storage.name}`} onPress={() => forgetR2(storage.id, storage.name)} />} />
            ))}
            <Card columns={columns} icon="add" iconColor="#34C759" title="Add R2 storage" onPress={() => setDialog('r2')} />
          </Cards>
        </>
      ) : (
        <>
          <Group title="WebDAV servers">
            {connections.map((c) => (
              <Row key={c.id} icon="server" iconColor="#5856D6" title={c.name} subtitle={c.url}
                onPress={() => router.push({ pathname: '/webdav/[id]', params: { id: c.id } })}
                right={<IconButton icon="trash-outline" label={`Remove ${c.name}`} onPress={() => forget(c.id, c.name)} />} />
            ))}
            <Row icon="add" iconColor="#34C759" title="Add server" onPress={() => setDialog('server')} />
          </Group>
          <Group title="Cloudflare R2 storage">
            {locked && <Row icon="lock-closed" iconColor="#F38020" title="Shared storage" subtitle="Enter the password to use it" chevron onPress={() => setDialog('unlock')} />}
            {r2Connections.map((storage) => (
              <Row key={storage.id} icon="cloud" iconColor="#F38020" title={storage.name}
                subtitle={`${storage.bucket} · Cloudflare R2`} chevron
                onPress={() => openR2(storage.id)}
                right={<IconButton icon={storage.id === BUILTIN_R2_ID ? 'lock-closed-outline' : 'trash-outline'} label={`Remove ${storage.name}`} onPress={() => forgetR2(storage.id, storage.name)} />} />
            ))}
            <Row icon="add" iconColor="#34C759" title="Add R2 storage" onPress={() => setDialog('r2')} />
          </Group>
        </>
      )}
      <Group title="R2 video previews">
        <Row
          icon="images-outline"
          title="Show video thumbnails"
          subtitle={prefs.r2Thumbnails
            ? 'On · A small first-frame picture, fetched once per video'
            : 'Off · Yomi will not fetch video frames for previews'}
          onPress={flipR2Thumbnails}
          right={<Toggle value={prefs.r2Thumbnails} onChange={flipR2Thumbnails} label="Show R2 video thumbnails" />}
        />
      </Group>
      <Group title="Download location">
        <Row icon="images-outline" title="Also show new R2 downloads in Gallery"
          subtitle={prefs.r2DownloadsToGallery ? 'Saved in Yomi and also copied to Gallery' : 'Saved privately inside Yomi for offline playback'}
          chevron onPress={() => router.push({ pathname: '/settings/[section]', params: { section: 'network' } })} />
      </Group>
      {active.length > 0 && (
        <Group title="Downloading">
          {active.map((d) => (
            <Row key={d.uri} icon="download" title={d.name} subtitle={d.saving ? 'Saving…' : `${d.percent}%`}
              right={<IconButton icon="close-circle-outline" label={`Cancel download of ${d.name}`} disabled={d.saving} onPress={() => cancelDownload(d.uri)} />} />
          ))}
        </Group>
      )}
      {downloads.length > 0 && (grid ? (
        <>
          <SectionTitle>Offline downloads</SectionTitle>
          <Cards>
            {downloads.map((download, index) => (
              <Card key={download.id} columns={columns} uri={download.uri} title={download.name}
                subtitle={`${formatSize(download.size)} · ${download.storageName}`}
                onPress={() => playDownload(index)}
                actions={<IconButton icon="trash-outline" label={`Delete ${download.name}`} onPress={() => forgetDownload(download)} />} />
            ))}
          </Cards>
        </>
      ) : (
        <Group title="Offline downloads">
          {downloads.map((download, index) => (
            <Row key={download.id} icon="film" title={download.name}
              subtitle={`${formatSize(download.size)} · ${download.storageName}`}
              onPress={() => playDownload(index)}
              right={<IconButton icon="trash-outline" label={`Delete ${download.name}`} onPress={() => forgetDownload(download)} />} />
          ))}
        </Group>
      ))}
      {dialog === 'stream' && (
        <Prompt title="Play from URL" label="Video address" confirm="Play" onClose={() => setDialog(null)}
          onSubmit={(uri) => play([{ uri, title: titleFromUri(uri) }])} />
      )}
      {dialog === 'server' && <AddServer onClose={() => setDialog(null)} />}
      {dialog === 'r2' && <AddR2Storage onClose={() => setDialog(null)} />}
      {dialog === 'unlock' && <UnlockR2 onClose={() => setDialog(null)} />}
    </ScrollView>
  );
}
