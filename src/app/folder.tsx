import { router, Stack, useLocalSearchParams } from 'expo-router';

import { LayoutButton } from '../components/layout';
import { MediaList } from '../components/media';
import { sortFolders, sortVideos, treeLevel, useLibrary } from '../lib/library';
import { prefsStore } from '../lib/store';

export default function FolderScreen() {
  const { path = '' } = useLocalSearchParams<{ path: string }>();
  const prefs = prefsStore.use();
  const { videos } = useLibrary();
  const level =
    prefs.viewMode === 'tree' ? treeLevel(videos, path) : { folders: [], videos: videos.filter((v) => v.folder === path) };
  return (
    <>
      <Stack.Screen options={{ title: path.split('/').pop() || 'Folder', headerRight: () => <LayoutButton area="folder" /> }} />
      <MediaList
        area="folder"
        folders={sortFolders(level.folders, prefs)}
        videos={sortVideos(level.videos, prefs)}
        onOpenFolder={(f) => router.push({ pathname: '/folder', params: { path: f.path } })}
      />
    </>
  );
}
