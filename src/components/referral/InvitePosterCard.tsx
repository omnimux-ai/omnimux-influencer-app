import { File, Paths } from 'expo-file-system';
import { Asset as MediaLibraryAsset, requestPermissionsAsync } from 'expo-media-library';
import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';
import { normalizeReferralCode } from '@/domain/influencer/app-referral';
import { buildQrSvgPath, generateQrMatrix } from '@/domain/influencer/qr-matrix';
import { useT } from '@/i18n';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface InvitePosterCardHandle {
  savePoster: () => Promise<{ ok: boolean; error?: string }>;
}

export interface InvitePosterCardProps {
  code: string;
  shareUrl: string;
  rewardCredits: number;
}

interface SvgWithDataUrl {
  toDataURL?: (cb: (base64: string) => void, opts?: { width?: number; height?: number }) => void;
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/^data:image\/png;base64,/, '').replace(/\s+/g, '');
  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === '=') break;
    const val = alphabet.indexOf(ch);
    if (val < 0) continue;
    buffer = (buffer << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(out);
}

const POSTER_SVG_WIDTH = 360;
const POSTER_SVG_HEIGHT = 480;
const QR_FRAME_SIZE = 180;
const QR_FRAME_X = (POSTER_SVG_WIDTH - QR_FRAME_SIZE) / 2;
const QR_FRAME_Y = 200;
const QR_PAD = 12;
const QR_INNER_SIZE = QR_FRAME_SIZE - QR_PAD * 2;

export const InvitePosterCard = forwardRef<InvitePosterCardHandle, InvitePosterCardProps>(
  function InvitePosterCard(props, ref) {
    const accent = useThemeAccent();
    const t = useT();
    const exportSvgRef = useRef<SvgWithDataUrl | null>(null);

    const qrData = useMemo(() => {
      try {
        const matrix = generateQrMatrix(props.shareUrl);
        return buildQrSvgPath(matrix, 2);
      } catch {
        return null;
      }
    }, [props.shareUrl]);

    const roundedCredits = Math.max(0, Math.round(props.rewardCredits));

    useImperativeHandle(ref, () => ({
      async savePoster() {
        if (!qrData) {
          return { ok: false, error: t('invite.posterQrError') };
        }
        const svgInstance = exportSvgRef.current;
        if (!svgInstance || typeof svgInstance.toDataURL !== 'function') {
          if (Platform.OS === 'web') {
            return { ok: false, error: t('invite.posterWebHint') };
          }
          return { ok: false, error: t('invite.posterExportUnavailable') };
        }

        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('export_timeout')), 6000);
            try {
              svgInstance.toDataURL?.(
                (data) => {
                  clearTimeout(timer);
                  if (!data) reject(new Error('empty_png'));
                  else resolve(data);
                },
                { width: POSTER_SVG_WIDTH * 3, height: POSTER_SVG_HEIGHT * 3 },
              );
            } catch (err) {
              clearTimeout(timer);
              reject(err);
            }
          });

          const safeCode = normalizeReferralCode(props.code) ?? 'invite';
          if (Platform.OS === 'web') {
            if (typeof document !== 'undefined') {
              const link = document.createElement('a');
              link.href = base64.startsWith('data:')
                ? base64
                : `data:image/png;base64,${base64}`;
              link.download = `starmiro-invite-${safeCode}.png`;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              useToastStore.getState().show(t('invite.posterDownloaded'), 'success');
              return { ok: true };
            }
            return { ok: false, error: t('invite.posterWebScreenshot') };
          }

          const perm = await requestPermissionsAsync(true);
          if (!perm.granted) {
            return { ok: false, error: t('invite.posterPermError') };
          }

          const file = new File(Paths.cache, `starmiro-invite-${safeCode}-${Date.now()}.png`);
          file.create({ intermediates: true, overwrite: true });
          const bytes = decodeBase64ToBytes(base64);
          await file.write(bytes);
          await MediaLibraryAsset.create(file.uri);
          try {
            if (file.exists) file.delete();
          } catch {
            // Best-effort temp cleanup.
          }
          useToastStore.getState().show(t('common.savedToPhotos'), 'success');
          return { ok: true };
        } catch {
          return { ok: false, error: t('invite.posterSaveError') };
        }
      },
    }));

    const qrScale = qrData ? QR_INNER_SIZE / qrData.viewBoxSize : 1;

    return (
      <View style={styles.card}>
        <View style={styles.previewWrap}>
          <Svg
            ref={(node) => {
              exportSvgRef.current = node as unknown as SvgWithDataUrl | null;
            }}
            width="100%"
            height="100%"
            viewBox={`0 0 ${POSTER_SVG_WIDTH} ${POSTER_SVG_HEIGHT}`}
          >
            <Rect
              x="0"
              y="0"
              width={POSTER_SVG_WIDTH}
              height={POSTER_SVG_HEIGHT}
              rx="24"
              fill={COLORS.bgApp}
            />
            <Rect
              x="16"
              y="16"
              width={POSTER_SVG_WIDTH - 32}
              height={POSTER_SVG_HEIGHT - 32}
              rx="18"
              fill={COLORS.surfaceCard}
              stroke={COLORS.mediaEdge}
              strokeWidth="1"
            />
            <SvgText
              x={POSTER_SVG_WIDTH / 2}
              y="66"
              fill={accent.primary}
              fontSize="13"
              fontWeight="600"
              textAnchor="middle"
            >
              {t('invite.posterBadge')}
            </SvgText>
            <SvgText
              x={POSTER_SVG_WIDTH / 2}
              y="112"
              fill={COLORS.textPrimary}
              fontSize="26"
              fontWeight="700"
              textAnchor="middle"
            >
              {t('invite.posterLine1')}
            </SvgText>
            <SvgText
              x={POSTER_SVG_WIDTH / 2}
              y="148"
              fill={COLORS.textPrimary}
              fontSize="26"
              fontWeight="700"
              textAnchor="middle"
            >
              {t('invite.posterLine2')}
            </SvgText>
            <SvgText
              x={POSTER_SVG_WIDTH / 2}
              y="180"
              fill={COLORS.textSecondary}
              fontSize="13"
              fontWeight="400"
              textAnchor="middle"
            >
              {t('invite.posterReward', { credits: roundedCredits })}
            </SvgText>

            <Rect
              x={QR_FRAME_X}
              y={QR_FRAME_Y}
              width={QR_FRAME_SIZE}
              height={QR_FRAME_SIZE}
              rx="16"
              fill={COLORS.textPrimary}
            />
            {qrData ? (
              <Path
                d={qrData.path}
                fill={COLORS.bgApp}
                transform={`translate(${QR_FRAME_X + QR_PAD}, ${QR_FRAME_Y + QR_PAD}) scale(${qrScale})`}
              />
            ) : null}

            <SvgText
              x={POSTER_SVG_WIDTH / 2}
              y="414"
              fill={COLORS.textMuted}
              fontSize="12"
              fontWeight="500"
              textAnchor="middle"
            >
              {t('invite.posterCodeLabel')}
            </SvgText>
            <SvgText
              x={POSTER_SVG_WIDTH / 2}
              y="444"
              fill={COLORS.textPrimary}
              fontSize="22"
              fontWeight="700"
              letterSpacing="2"
              textAnchor="middle"
            >
              {props.code}
            </SvgText>
          </Svg>
        </View>
        <Text style={styles.caption}>{t('invite.posterCaption')}</Text>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  card: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.md,
  },
  previewWrap: {
    width: '100%',
    maxWidth: 270,
    aspectRatio: 3 / 4,
    overflow: 'hidden',
  },
  caption: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});
