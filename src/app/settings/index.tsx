import { router, Stack } from 'expo-router';
import { ScrollView } from 'react-native';

import { Group, Row } from '../../components/ui';
import { sections } from '../../lib/settings-schema';

export default function SettingsScreen() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: 'Settings' }} />
      <Group>
        {Object.entries(sections).map(([key, s]) => (
          <Row key={key} chevron icon={s.icon} iconColor={s.color} title={s.title} subtitle={s.summary}
            onPress={() => router.push({ pathname: '/settings/[section]', params: { section: key } })} />
        ))}
      </Group>
    </ScrollView>
  );
}
