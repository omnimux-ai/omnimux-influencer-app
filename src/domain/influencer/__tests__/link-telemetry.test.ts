import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import {
  buildLinkImportTelemetryHeaders,
  buildSourceImportIdField,
  extractReportableRejectedUrl,
  isValidResearchImportId,
  mapClassifyErrorToTelemetryCode,
  shouldReportLinkTelemetry,
} from '../link-telemetry';

const readRepoFile = (relPath: string) =>
  (globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('link import telemetry domain rules', () => {
  it('reports only for signed-in Live sessions when telemetry is enabled', () => {
    expect(
      shouldReportLinkTelemetry({
        dataMode: 'live',
        isGuest: false,
        token: 'omx_test_token',
      }),
    ).toBe(true);

    expect(
      shouldReportLinkTelemetry({
        dataMode: 'mock',
        isGuest: false,
        token: 'omx_test_token',
      }),
    ).toBe(false);

    expect(
      shouldReportLinkTelemetry({
        dataMode: 'live',
        isGuest: true,
        token: null,
      }),
    ).toBe(false);

    expect(
      shouldReportLinkTelemetry({
        dataMode: 'live',
        isGuest: false,
        token: 'omx_test_token',
        telemetryEnabled: false,
      }),
    ).toBe(false);
  });

  it('validates rvi_* import IDs and strips source_import_id or sets opt-out headers when disabled', () => {
    expect(isValidResearchImportId('rvi_0123456789abcdef0123456789abcdef')).toBe(true);
    expect(isValidResearchImportId('bad_id')).toBe(false);
    expect(isValidResearchImportId(undefined)).toBe(false);

    expect(buildSourceImportIdField('rvi_0123456789abcdef', true)).toEqual({
      source_import_id: 'rvi_0123456789abcdef',
    });
    expect(buildSourceImportIdField('rvi_0123456789abcdef', false)).toEqual({});
    expect(buildSourceImportIdField('invalid', true)).toEqual({});

    expect(
      buildLinkImportTelemetryHeaders({
        telemetryEnabled: true,
        clientSurface: 'ios',
        appVersion: '1.2.3',
      }),
    ).toEqual({
      'X-Client-Surface': 'ios',
      'X-App-Version': '1.2.3',
    });

    expect(
      buildLinkImportTelemetryHeaders({
        telemetryEnabled: false,
        clientSurface: 'ios',
        appVersion: '1.2.3',
      }),
    ).toEqual({
      'X-Client-Surface': 'ios',
      'X-App-Version': '1.2.3',
      'X-Telemetry-Opt-Out': '1',
    });
  });

  it('sanitizes rejected URLs by stripping userinfo/query/fragment and rejecting private hosts', () => {
    expect(mapClassifyErrorToTelemetryCode('empty')).toBeNull();
    expect(mapClassifyErrorToTelemetryCode('unsupported_platform')).toBe('unsupported_platform');
    expect(mapClassifyErrorToTelemetryCode('photo_post')).toBe('photo_post');
    expect(mapClassifyErrorToTelemetryCode('invalid_url')).toBe('invalid_url');

    expect(
      extractReportableRejectedUrl(
        'Check this https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ&token=abc#frag!',
      ),
    ).toBe('https://www.youtube.com/watch');

    expect(extractReportableRejectedUrl('http://localhost:8080/video.mp4')).toBe('');
    expect(extractReportableRejectedUrl('http://192.168.1.50/clip.mp4')).toBe('');
    expect(extractReportableRejectedUrl('http://127.0.0.1/clip.mp4')).toBe('');
    expect(extractReportableRejectedUrl('http://[::1]/clip.mp4')).toBe('');
    expect(extractReportableRejectedUrl('http://[::ffff:127.0.0.1]/clip.mp4')).toBe('');
    expect(extractReportableRejectedUrl('http://[::ffff:192.168.1.5]/clip.mp4')).toBe('');
    expect(extractReportableRejectedUrl('http://[fe90::1]/clip.mp4')).toBe('');
    expect(extractReportableRejectedUrl('file:///var/mobile/Containers/Data/video.mp4')).toBe('');
    expect(extractReportableRejectedUrl('https://cdn.example.com/clip.mp4?token=secret')).toBe(
      'https://cdn.example.com/clip.mp4',
    );
    expect(extractReportableRejectedUrl('not a url at all')).toBe('');
  });

  it('keeps Me screen and link-import sheets free of switch/notice UI while keeping telemetry wiring intact', async () => {
    const [remakeSrc, pickerSrc, worksSheetSrc, meSrc, workbenchSrc, layoutSrc, gatewayClientSrc, localWorksStorageSrc] =
      await Promise.all([
        readRepoFile('app/remake.tsx'),
        readRepoFile('src/components/remake/RecentProjectPickerSheet.tsx'),
        readRepoFile('src/components/works/WorkImportSheet.tsx'),
        readRepoFile('app/me.tsx'),
        readModuleOrSplitSource('src/stores/workbench-store.ts'),
        readRepoFile('app/_layout.tsx'),
        readRepoFile('src/services/api/gateway-client.ts'),
        readRepoFile('src/services/storage/local-works-storage.ts'),
      ]);

    for (const sheetSrc of [remakeSrc, pickerSrc, worksSheetSrc]) {
      expect(sheetSrc).not.toContain('导入链接可能用于优化链接解析体验');
      expect(sheetSrc).not.toContain('telemetryNoticeText');
      expect(sheetSrc).not.toContain('LINK_IMPORT_PRIVACY_DISCLOSURE');
    }

    expect(meSrc).not.toContain('链接体验改进');
    expect(meSrc).not.toContain('linkTelemetryEnabled');
    expect(meSrc).not.toContain('setLinkTelemetryEnabled');
    expect(meSrc).not.toContain('<Switch');
    expect(meSrc).not.toContain('·');

    expect(workbenchSrc).toContain('buildSourceImportIdField');
    expect(workbenchSrc).toContain('latestExtracted?.id === curr.id');
    expect(workbenchSrc).toContain('get().refVideo?.sourceImportId');
    expect(workbenchSrc).toContain('sourceImportId: info.importId');
    expect(localWorksStorageSrc).toContain('source_import_id');
    expect(workbenchSrc).toContain("entry_point: 'client_rejected'");
    expect(workbenchSrc).toContain("entry_point: 'direct_imported'");
    expect(gatewayClientSrc).toContain('source_import_id');
    expect(gatewayClientSrc).toContain('/api/influencer/v1/link-imports');
    expect(layoutSrc).toContain('extractReportableRejectedUrl');
    expect(layoutSrc).toContain("entry_point: 'share_extension'");
  });
});
