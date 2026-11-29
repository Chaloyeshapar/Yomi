import { View } from 'react-native';

import { layoutOf, setLayout, type Layout } from '../lib/layout';
import { prefsStore, setPrefs, type Prefs } from '../lib/store';
import type { SortBy, ViewMode } from '../lib/types';
import { Chip, SectionTitle, Sheet } from './ui';

const views: [ViewMode, string][] = [['tree', 'Tree'], ['folders', 'Folders'], ['videos', 'Videos']];
const sorts: [SortBy, string][] = [['title', 'Title'], ['duration', 'Length'], ['path', 'Path'], ['size', 'Size'], ['date', 'Date']];
const fields: [keyof Prefs, string][] = [
  ['showDuration', 'Duration'], ['showExtension', 'Extension'], ['showPath', 'Path'], ['showResolution', 'Resolution'],
  ['showSize', 'Size'], ['showThumbnail', 'Thumbnail'], ['showProgress', 'Progress'],
];

const wrap = { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 } as const;

export function QuickSettings({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const prefs = prefsStore.use();
  const layout = layoutOf(prefs, 'home');
  const show = (next: Layout) => {
    setLayout('home', next);
    setLayout('folder', next);
  };
  return (
    <Sheet visible={visible} title="Quick settings" onClose={onClose}>
      <SectionTitle>View</SectionTitle>
      <View style={wrap}>
        {views.map(([value, label]) => <Chip key={value} label={label} active={prefs.viewMode === value} onPress={() => setPrefs({ viewMode: value })} />)}
      </View>
      <SectionTitle>Layout</SectionTitle>
      <View style={wrap}>
        <Chip label="List" active={layout === 'list'} onPress={() => show('list')} />
        <Chip label="Grid" active={layout === 'grid'} onPress={() => show('grid')} />
      </View>
      <SectionTitle>Sort by</SectionTitle>
      <View style={wrap}>
        {sorts.map(([value, label]) => <Chip key={value} label={label} active={prefs.sortBy === value} onPress={() => setPrefs({ sortBy: value })} />)}
      </View>
      <View style={[wrap, { marginTop: 8 }]}>
        <Chip label="Ascending" active={prefs.ascending} onPress={() => setPrefs({ ascending: true })} />
        <Chip label="Descending" active={!prefs.ascending} onPress={() => setPrefs({ ascending: false })} />
      </View>
      <SectionTitle>Show</SectionTitle>
      <View style={wrap}>
        {fields.map(([key, label]) => <Chip key={key} label={label} active={!!prefs[key]} onPress={() => setPrefs({ [key]: !prefs[key] })} />)}
      </View>
    </Sheet>
  );
}
