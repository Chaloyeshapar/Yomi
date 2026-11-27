import { useState } from 'react';

import { addToPlaylist, createPlaylist, playlistStore } from '../lib/store';
import type { PlayItem } from '../lib/types';
import { Prompt, Row, Sheet } from './ui';

export function PlaylistPicker({ items, onClose }: { items: PlayItem[]; onClose: () => void }) {
  const playlists = playlistStore.use();
  const [creating, setCreating] = useState(false);
  if (creating) {
    return <Prompt title="New playlist" label="Name" confirm="Create" onClose={onClose} onSubmit={(name) => createPlaylist(name, items)} />;
  }
  return (
    <Sheet visible title="Add to playlist" onClose={onClose}>
      <Row icon="add" title="New playlist" onPress={() => setCreating(true)} />
      {playlists.map((p) => (
        <Row key={p.id} icon="list" title={p.name} subtitle={`${p.items.length} videos`} onPress={() => { addToPlaylist(p.id, items); onClose(); }} />
      ))}
    </Sheet>
  );
}
