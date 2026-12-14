import { Tabs } from 'expo-router';
import { Compass, LayoutGrid, PlusSquare, User } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS } from '@/theme/tokens';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const works = useWorkbenchStore((s) => s.works);
  const runningCount = works.filter(
    (w) =>
      w.status === 'running' ||
      w.status === 'analyzing' ||
      w.status === 'queued' ||
      w.multiview_status === 'running',
  ).length;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.textPrimary,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarStyle: {
          backgroundColor: COLORS.surfaceCard,
          borderTopColor: COLORS.borderLight,
          borderTopWidth: 1,
          height: 60 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 8),
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '500',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '灵感',
          tabBarIcon: ({ color, size }) => <Compass size={size} color={color} strokeWidth={1.7} />,
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: '创作',
          tabBarIcon: ({ color, size }) => <PlusSquare size={size} color={color} strokeWidth={1.7} />,
        }}
      />
      <Tabs.Screen
        name="works"
        options={{
          title: '作品',
          tabBarIcon: ({ color, size }) => (
            <View>
              <LayoutGrid size={size} color={color} strokeWidth={1.7} />
              {runningCount > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{runningCount}</Text>
                </View>
              ) : null}
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          title: '我的',
          tabBarIcon: ({ color, size }) => <User size={size} color={color} strokeWidth={1.7} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 999,
    backgroundColor: COLORS.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
});
