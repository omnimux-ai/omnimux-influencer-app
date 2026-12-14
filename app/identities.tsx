import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import type { IdentityKind } from '@/domain/influencer/types';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII } from '@/theme/tokens';

export default function IdentitiesLibraryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const identityLibTab = useWorkbenchStore((s) => s.identityLibTab);
  const setIdentityLibTab = useWorkbenchStore((s) => s.setIdentityLibTab);
  const setDefaultIdentity = useWorkbenchStore((s) => s.setDefaultIdentity);
  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);

  const filtered = identities.filter((x) => x.kind === identityLibTab);

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="我的形象"
        leftKind="back"
        onLeftPress={() => router.back()}
      />

      <View style={styles.tabWrap}>
        <SegmentedTrack<IdentityKind>
          value={identityLibTab}
          onChange={setIdentityLibTab}
          options={[
            { value: 'self', label: '本人形象' },
            { value: 'virtual', label: '虚拟分身' },
          ]}
        />
      </View>

      <FlatList
        data={filtered}
        numColumns={2}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.gridContent}
        columnWrapperStyle={styles.gridRow}
        renderItem={({ item }) => {
          const isDef = item.id === defaultIdentityId;
          const metaText =
            item.kind === 'self' ? `${item.shotsCount} 视角 ${item.polishLabel}` : item.polishLabel;
          return (
            <View style={[styles.card, isDef && styles.cardDefault]}>
              <View style={styles.mediaBox}>
                <Image
                  source={item.previewAsset}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition="top"
                />
                <View style={styles.topRow}>
                  {isDef ? (
                    <View style={styles.defaultBadge}>
                      <Text style={styles.defaultBadgeText}>默认</Text>
                    </View>
                  ) : (
                    <View />
                  )}
                  {item.has360 ? (
                    <View style={styles.badge360}>
                      <Text style={styles.badge360Text}>360°</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.scrimBox}>
                  <GradientScrim
                    stops={[
                      { offset: '0%', color: '#09090B', opacity: 0 },
                      { offset: '100%', color: '#09090B', opacity: 0.9 },
                    ]}
                  />
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {metaText}
                  </Text>
                </View>
              </View>

              <View style={styles.actionsRow}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isDef}
                  onPress={() => setDefaultIdentity(item.id)}
                  style={[styles.cardBtn, isDef && styles.cardBtnDisabled]}
                >
                  <Text style={[styles.cardBtnText, isDef && styles.cardBtnTextDisabled]}>
                    {isDef ? '当前默认' : '设为默认'}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    prepareRemake({ identityId: item.id });
                    router.push('/remake');
                  }}
                  style={({ pressed }) => [styles.cardBtn, styles.cardBtnPrimary, pressed && styles.pressed]}
                >
                  <Text style={styles.cardBtnPrimaryText}>去复刻</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
      />

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        <InkButton
          label="新建形象"
          onPress={() => {
            prepareStudio('fresh');
            router.push('/identity-studio');
          }}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  tabWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  gridContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 10,
  },
  gridRow: {
    gap: 10,
  },
  card: {
    flex: 1,
    maxWidth: '48.8%',
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cardDefault: {
    borderColor: COLORS.brandRose,
  },
  mediaBox: {
    aspectRatio: 3 / 4,
    backgroundColor: COLORS.surfaceMedia,
    overflow: 'hidden',
  },
  topRow: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  defaultBadge: {
    height: 22,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(244, 162, 184, 0.72)',
    justifyContent: 'center',
  },
  defaultBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.brandRose,
  },
  badge360: {
    height: 22,
    paddingHorizontal: 7,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.74)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
  },
  badge360Text: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  scrimBox: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 28,
    paddingHorizontal: 10,
    paddingBottom: 8,
    gap: 2,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  cardMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  actionsRow: {
    padding: 8,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  cardBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 9,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBtnDisabled: {
    opacity: 0.72,
    borderColor: 'rgba(244, 162, 184, 0.25)',
  },
  cardBtnPrimary: {
    backgroundColor: COLORS.surfaceInk,
    borderColor: 'transparent',
  },
  cardBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  cardBtnTextDisabled: {
    color: COLORS.brandRose,
  },
  cardBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textOnInk,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceCard,
    flexDirection: 'row',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
