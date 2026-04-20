/**
 * UpdateChecker.js
 *
 * Checks the GitHub releases API for a newer version of StreamOS.
 * When a new release is found, downloads the APK to the app's cache
 * directory and triggers a native install intent via TVRecommendationModule.
 *
 * GitHub release convention:
 *   - Tag: v1.2.3
 *   - Asset: StreamOS-v1.2.3.apk
 */

import { NativeModules, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';

// ── Config ────────────────────────────────────────────────────────────────────
const GITHUB_OWNER = 'Guapaneze';
const GITHUB_REPO  = 'StreamOS';
const RELEASES_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

// Bump this on every build. Must match the versionName in build.gradle.
export const CURRENT_VERSION = '1.0.0';
// ─────────────────────────────────────────────────────────────────────────────

const { TVRecommendation } = NativeModules;

/**
 * Compare two semver strings.
 * Returns true if `remote` is strictly newer than `local`.
 */
export const isNewerVersion = (local, remote) => {
  const parse = (v) =>
    String(v)
      .replace(/^v/, '')
      .split('.')
      .map((n) => parseInt(n, 10) || 0);

  const [lMaj, lMin, lPat] = parse(local);
  const [rMaj, rMin, rPat] = parse(remote);

  if (rMaj !== lMaj) return rMaj > lMaj;
  if (rMin !== lMin) return rMin > lMin;
  return rPat > lPat;
};

/**
 * Fetch the latest GitHub release metadata.
 * Returns null on network failure (silent — don't bother the user).
 *
 * @returns {{ version: string, apkUrl: string, releaseNotes: string } | null}
 */
export const checkForUpdate = async () => {
  try {
    const res = await fetch(RELEASES_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    });

    if (!res.ok) return null;

    const release = await res.json();
    const tagName = release.tag_name || '';          // e.g. "v1.2.3"
    const version = tagName.replace(/^v/, '');       // e.g. "1.2.3"

    if (!isNewerVersion(CURRENT_VERSION, version)) return null;

    // Find the APK asset
    const apkAsset = (release.assets || []).find(
      (a) =>
        a.name.endsWith('.apk') &&
        a.browser_download_url
    );

    if (!apkAsset) return null;

    return {
      version,
      tagName,
      apkUrl: apkAsset.browser_download_url,
      assetName: apkAsset.name,
      releaseNotes: release.body || '',
      publishedAt: release.published_at || '',
    };
  } catch (_e) {
    return null;
  }
};

/**
 * Download an APK from `url` into the app's cache directory,
 * reporting progress via the `onProgress(fraction)` callback.
 *
 * @returns {string} Local file path of the downloaded APK.
 */
export const downloadApk = async (url, assetName, onProgress) => {
  const dest = FileSystem.cacheDirectory + assetName;

  // Remove any stale file from a previous attempt
  const info = await FileSystem.getInfoAsync(dest);
  if (info.exists) await FileSystem.deleteAsync(dest, { idempotent: true });

  const downloadResumable = FileSystem.createDownloadResumable(
    url,
    dest,
    {},
    ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
      if (totalBytesExpectedToWrite > 0 && onProgress) {
        onProgress(totalBytesWritten / totalBytesExpectedToWrite);
      }
    }
  );

  const result = await downloadResumable.downloadAsync();
  if (!result || result.status !== 200) {
    throw new Error(`Download failed with status ${result?.status}`);
  }

  return result.uri; // file:// URI
};

/**
 * Trigger the Android package installer for the APK at `fileUri`.
 * Requires the TVRecommendation native module and Android TV target.
 */
export const installApk = async (fileUri) => {
  if (Platform.OS !== 'android' || !TVRecommendation?.installApk) {
    throw new Error('APK install is only supported on Android');
  }

  // expo-file-system returns file:// URIs; strip the scheme for the native side
  const filePath = fileUri.startsWith('file://') ? fileUri.slice(7) : fileUri;
  await TVRecommendation.installApk(filePath);
};
