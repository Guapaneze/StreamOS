/**
 * Expo Config Plugin for Android TV Home Screen Recommendations
 * 
 * This plugin adds:
 * 1. Watch Next API support (Continue Watching)
 * 2. Home Screen Channels (App-specific content rows)
 * 3. Deep link handling for recommendations
 */

const { withAndroidManifest, withMainActivity, withProjectBuildGradle } = require('@expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

// Add required permissions and receivers to AndroidManifest.xml
const withTVManifest = (config) => {
  return withAndroidManifest(config, async (config) => {
    const manifest = config.modResults.manifest;
    
    // Add permissions
    const permissions = manifest['uses-permission'] || [];
    const newPermissions = [
      { $: { 'android:name': 'com.android.providers.tv.permission.WRITE_EPG_DATA' } },
      { $: { 'android:name': 'android.permission.RECEIVE_BOOT_COMPLETED' } },
    ];
    
    newPermissions.forEach(perm => {
      if (!permissions.some(p => p.$['android:name'] === perm.$['android:name'])) {
        permissions.push(perm);
      }
    });
    manifest['uses-permission'] = permissions;
    
    // Add leanback feature
    const features = manifest['uses-feature'] || [];
    if (!features.some(f => f.$['android:name'] === 'android.software.leanback')) {
      features.push({
        $: {
          'android:name': 'android.software.leanback',
          'android:required': 'true'
        }
      });
    }
    manifest['uses-feature'] = features;
    
    // Add receiver for boot completed
    const application = manifest.application[0];
    application.receiver = application.receiver || [];
    
    // Boot receiver for updating recommendations
    if (!application.receiver.some(r => r.$['android:name'] === '.BootReceiver')) {
      application.receiver.push({
        $: {
          'android:name': '.BootReceiver',
          'android:enabled': 'true',
          'android:exported': 'true'
        },
        'intent-filter': [{
          action: [{ $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } }]
        }]
      });
    }
    
    // Add service for recommendations
    application.service = application.service || [];
    if (!application.service.some(s => s.$['android:name'] === '.TVRecommendationService')) {
      application.service.push({
        $: {
          'android:name': '.TVRecommendationService',
          'android:exported': 'false'
        }
      });
    }
    
    // Add content provider for channels
    application.provider = application.provider || [];
    if (!application.provider.some(p => p.$['android:name'] === '.TVContentProvider')) {
      application.provider.push({
        $: {
          'android:name': '.TVContentProvider',
          'android:authorities': `${config.android.package}.tvprovider`,
          'android:exported': 'false'
        }
      });
    }
    
    return config;
  });
};

// Export the plugin
module.exports = (config) => {
  config = withTVManifest(config);
  return config;
};
