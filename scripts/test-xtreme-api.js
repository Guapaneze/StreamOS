#!/usr/bin/env node

/**
 * Xtreme Codes API Test Script
 * 
 * Usage: node scripts/test-xtreme-api.js <server_url> <username> <password> [--full]
 * Example: node scripts/test-xtreme-api.js http://myiptv.com:8080 myuser mypass
 * 
 * Add --full to output complete JSON structures to files
 */

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const fullOutput = args.includes('--full');
const filteredArgs = args.filter(a => a !== '--full');

if (filteredArgs.length < 3) {
  console.log('\n🎬 Xtreme Codes API Tester\n');
  console.log('Usage: node scripts/test-xtreme-api.js <server_url> <username> <password> [--full]\n');
  console.log('Options:');
  console.log('  --full    Save complete API responses to JSON files\n');
  console.log('Example:');
  console.log('  node scripts/test-xtreme-api.js http://myiptv.com:8080 myuser mypass');
  console.log('  node scripts/test-xtreme-api.js http://myiptv.com:8080 myuser mypass --full\n');
  process.exit(1);
}

const [serverUrl, username, password] = filteredArgs;

// Clean up server URL
let baseUrl = serverUrl.trim().replace(/\/$/, '');
if (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://')) {
  baseUrl = `http://${baseUrl}`;
}

console.log('\n🎬 Xtreme Codes API Tester');
console.log('═'.repeat(50));
console.log(`Server: ${baseUrl}`);
console.log(`Username: ${username}`);
console.log(`Password: ${'*'.repeat(password.length)}`);
console.log(`Full Output: ${fullOutput ? 'Yes (saving to files)' : 'No'}`);
console.log('═'.repeat(50));

// Helper to analyze object structure
function analyzeStructure(obj, depth = 0, maxDepth = 3) {
  if (depth > maxDepth) return '...';
  if (obj === null) return 'null';
  if (obj === undefined) return 'undefined';
  
  const type = typeof obj;
  
  if (type !== 'object') {
    if (type === 'string') return `string ("${obj.substring(0, 50)}${obj.length > 50 ? '...' : ''}")`;
    return `${type} (${obj})`;
  }
  
  if (Array.isArray(obj)) {
    if (obj.length === 0) return 'array (empty)';
    return `array[${obj.length}] of ${analyzeStructure(obj[0], depth + 1, maxDepth)}`;
  }
  
  const keys = Object.keys(obj);
  if (keys.length === 0) return 'object (empty)';
  
  const result = {};
  keys.forEach(key => {
    result[key] = analyzeStructure(obj[key], depth + 1, maxDepth);
  });
  return result;
}

// Helper to save JSON to file
function saveToFile(filename, data) {
  const outputDir = path.join(process.cwd(), 'api-output');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  const filepath = path.join(outputDir, filename);
  fs.writeFileSync(filepath, JSON.stringify(data, null, 2));
  console.log(`   📁 Saved to: api-output/${filename}`);
}

async function testAPI() {
  try {
    // Step 1: Authentication
    console.log('\n📡 Step 1: Authenticating...');
    const authUrl = `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
    
    const authResponse = await fetch(authUrl);
    if (!authResponse.ok) {
      throw new Error(`HTTP ${authResponse.status}: ${authResponse.statusText}`);
    }
    
    const authData = await authResponse.json();
    
    console.log('\n📋 Authentication Response Structure:');
    console.log(JSON.stringify(analyzeStructure(authData), null, 2));
    
    if (fullOutput) saveToFile('auth.json', authData);
    
    if (authData.user_info?.auth !== 1) {
      console.log('\n❌ Authentication failed!');
      console.log('Message:', authData.user_info?.message || 'Invalid credentials');
      return;
    }
    
    console.log('\n✅ Authentication successful!');
    console.log(`   Status: ${authData.user_info.status}`);
    console.log(`   Exp Date: ${authData.user_info.exp_date ? new Date(authData.user_info.exp_date * 1000).toLocaleDateString() : 'N/A'}`);
    
    // Step 2: Fetch Live Categories
    console.log('\n📺 Step 2: Fetching Live TV Categories...');
    const liveCatUrl = `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_live_categories`;
    const liveCatRes = await fetch(liveCatUrl);
    const liveCategories = await liveCatRes.json();
    
    console.log(`   Found ${Array.isArray(liveCategories) ? liveCategories.length : 0} live categories`);
    if (Array.isArray(liveCategories) && liveCategories.length > 0) {
      console.log('\n   First category structure:');
      console.log(JSON.stringify(liveCategories[0], null, 2));
    }
    if (fullOutput) saveToFile('live-categories.json', liveCategories);
    
    // Step 3: Fetch Live Channels
    console.log('\n📺 Step 3: Fetching Live Channels...');
    const liveUrl = `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_live_streams`;
    const liveRes = await fetch(liveUrl);
    const liveChannels = await liveRes.json();
    
    console.log(`   Found ${Array.isArray(liveChannels) ? liveChannels.length : 0} live channels`);
    if (Array.isArray(liveChannels) && liveChannels.length > 0) {
      console.log('\n   First channel structure:');
      console.log(JSON.stringify(liveChannels[0], null, 2));
      console.log('\n   Channel keys:', Object.keys(liveChannels[0]).join(', '));
    }
    if (fullOutput) saveToFile('live-channels.json', liveChannels);
    
    // Step 4: Fetch VOD Categories
    console.log('\n🎬 Step 4: Fetching VOD Categories...');
    const vodCatUrl = `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_vod_categories`;
    const vodCatRes = await fetch(vodCatUrl);
    const vodCategories = await vodCatRes.json();
    
    console.log(`   Found ${Array.isArray(vodCategories) ? vodCategories.length : 0} VOD categories`);
    if (Array.isArray(vodCategories) && vodCategories.length > 0) {
      console.log('\n   First VOD category structure:');
      console.log(JSON.stringify(vodCategories[0], null, 2));
    }
    if (fullOutput) saveToFile('vod-categories.json', vodCategories);
    
    // Step 5: Fetch VOD Streams
    console.log('\n🎬 Step 5: Fetching VOD Streams (Movies)...');
    const vodUrl = `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_vod_streams`;
    const vodRes = await fetch(vodUrl);
    const vodStreams = await vodRes.json();
    
    console.log(`   Found ${Array.isArray(vodStreams) ? vodStreams.length : 0} movies`);
    if (Array.isArray(vodStreams) && vodStreams.length > 0) {
      console.log('\n   First movie structure:');
      console.log(JSON.stringify(vodStreams[0], null, 2));
      console.log('\n   Movie keys:', Object.keys(vodStreams[0]).join(', '));
    }
    if (fullOutput) saveToFile('vod-streams.json', vodStreams);
    
    // Step 6: Fetch Series Categories
    console.log('\n📺 Step 6: Fetching Series Categories...');
    const seriesCatUrl = `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_series_categories`;
    const seriesCatRes = await fetch(seriesCatUrl);
    const seriesCategories = await seriesCatRes.json();
    
    console.log(`   Found ${Array.isArray(seriesCategories) ? seriesCategories.length : 0} series categories`);
    if (Array.isArray(seriesCategories) && seriesCategories.length > 0) {
      console.log('\n   First series category structure:');
      console.log(JSON.stringify(seriesCategories[0], null, 2));
    }
    if (fullOutput) saveToFile('series-categories.json', seriesCategories);
    
    // Step 7: Fetch Series
    console.log('\n📺 Step 7: Fetching Series...');
    const seriesUrl = `${baseUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_series`;
    const seriesRes = await fetch(seriesUrl);
    const seriesList = await seriesRes.json();
    
    console.log(`   Found ${Array.isArray(seriesList) ? seriesList.length : 0} series`);
    if (Array.isArray(seriesList) && seriesList.length > 0) {
      console.log('\n   First series structure:');
      console.log(JSON.stringify(seriesList[0], null, 2));
      console.log('\n   Series keys:', Object.keys(seriesList[0]).join(', '));
    }
    if (fullOutput) saveToFile('series-list.json', seriesList);
    
    // Summary
    console.log('\n' + '═'.repeat(50));
    console.log('📊 SUMMARY');
    console.log('═'.repeat(50));
    console.log(`   Live Categories: ${Array.isArray(liveCategories) ? liveCategories.length : 0}`);
    console.log(`   Live Channels:   ${Array.isArray(liveChannels) ? liveChannels.length : 0}`);
    console.log(`   VOD Categories:  ${Array.isArray(vodCategories) ? vodCategories.length : 0}`);
    console.log(`   Movies:          ${Array.isArray(vodStreams) ? vodStreams.length : 0}`);
    console.log(`   Series Cats:     ${Array.isArray(seriesCategories) ? seriesCategories.length : 0}`);
    console.log(`   Series:          ${Array.isArray(seriesList) ? seriesList.length : 0}`);
    console.log('═'.repeat(50));
    
    // Simulate what the app transforms
    console.log('\n🔄 SIMULATING APP TRANSFORMATION...');
    console.log('═'.repeat(50));
    
    // Transform channels like the app does
    const transformedChannels = (liveChannels || []).slice(0, 5).map((ch, idx) => {
      const category = liveCategories?.find(c => c.category_id === ch.category_id);
      return {
        id: ch.stream_id,
        name: ch.name,
        category: category?.category_name || 'Uncategorized',
        categoryId: ch.category_id,
        program: ch.epg_channel_id ? 'Live' : 'No EPG',
        time: 'Now',
        progress: Math.floor(Math.random() * 100),
        color: ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#eab308', '#db2777'][idx % 6],
        next: 'Up Next',
        url: `${baseUrl}/live/${username}/${password}/${ch.stream_id}.m3u8`,
        logo: ch.stream_icon || null,
        epgChannelId: ch.epg_channel_id
      };
    });
    
    console.log('\n   Transformed Channel Sample (first 2):');
    console.log(JSON.stringify(transformedChannels.slice(0, 2), null, 2));
    
    // Transform movies like the app does
    const transformedMovies = (vodStreams || []).slice(0, 3).map(vod => {
      const category = vodCategories?.find(c => c.category_id === vod.category_id);
      return {
        id: vod.stream_id,
        title: vod.name,
        year: vod.release_date?.substring(0, 4) || '',
        rating: vod.rating || 'NR',
        duration: vod.duration || '',
        image: vod.stream_icon || vod.cover_big || null,
        category: category?.category_name || 'Movies',
        categoryId: vod.category_id,
        description: vod.plot || '',
        url: `${baseUrl}/movie/${username}/${password}/${vod.stream_id}.${vod.container_extension || 'mp4'}`
      };
    });
    
    console.log('\n   Transformed Movie Sample (first 2):');
    console.log(JSON.stringify(transformedMovies.slice(0, 2), null, 2));
    
    // Transform series like the app does
    const transformedSeries = (seriesList || []).slice(0, 3).map(s => {
      const category = seriesCategories?.find(c => c.category_id === s.category_id);
      return {
        id: s.series_id,
        title: s.name,
        seasons: parseInt(s.last_modified) || 1,
        rating: s.rating || 'TV-MA',
        description: s.plot || '',
        image: s.cover || null,
        category: category?.category_name || 'Series',
        categoryId: s.category_id,
        episodes: []
      };
    });
    
    console.log('\n   Transformed Series Sample (first 2):');
    console.log(JSON.stringify(transformedSeries.slice(0, 2), null, 2));
    
    // Check for potential issues
    console.log('\n⚠️  POTENTIAL ISSUES CHECK:');
    console.log('═'.repeat(50));
    
    let issues = [];
    
    // Check channel IDs
    if (liveChannels?.length > 0 && typeof liveChannels[0].stream_id !== 'number') {
      issues.push(`Channel stream_id is ${typeof liveChannels[0].stream_id}, expected number`);
    }
    
    // Check for null/undefined names
    if (liveChannels?.some(c => !c.name)) {
      issues.push('Some channels have null/undefined names');
    }
    
    // Check movie stream_id
    if (vodStreams?.length > 0 && typeof vodStreams[0].stream_id !== 'number') {
      issues.push(`Movie stream_id is ${typeof vodStreams[0].stream_id}, expected number`);
    }
    
    // Check series_id
    if (seriesList?.length > 0 && typeof seriesList[0].series_id !== 'number') {
      issues.push(`Series series_id is ${typeof seriesList[0].series_id}, expected number`);
    }
    
    // Check category_id types
    if (liveCategories?.length > 0) {
      const catIdType = typeof liveCategories[0].category_id;
      if (catIdType === 'string') {
        issues.push('category_id is string (may need parseInt for comparisons)');
      }
    }
    
    if (issues.length === 0) {
      console.log('   ✅ No obvious issues detected');
    } else {
      issues.forEach(issue => console.log(`   ⚠️  ${issue}`));
    }
    
    // Generate sample stream URLs
    if (Array.isArray(liveChannels) && liveChannels.length > 0) {
      const ch = liveChannels[0];
      console.log('\n🔗 Sample Stream URLs:');
      console.log(`   Live:  ${baseUrl}/live/${username}/${password}/${ch.stream_id}.m3u8`);
    }
    if (Array.isArray(vodStreams) && vodStreams.length > 0) {
      const vod = vodStreams[0];
      console.log(`   Movie: ${baseUrl}/movie/${username}/${password}/${vod.stream_id}.${vod.container_extension || 'mp4'}`);
    }
    
    if (fullOutput) {
      // Save the transformed data as well
      saveToFile('transformed-sample.json', {
        channels: transformedChannels,
        movies: transformedMovies,
        series: transformedSeries
      });
    }
    
    console.log('\n✅ API test complete!\n');
    
  } catch (error) {
    console.log('\n❌ Error:', error.message);
    console.log('\nFull error:', error);
    
    if (error.message.includes('fetch')) {
      console.log('\n💡 Tips:');
      console.log('   - Check if the server URL is correct');
      console.log('   - Make sure the server is online');
      console.log('   - Try with http:// or https://');
      console.log('   - Check if a port is needed (e.g., :8080)');
    }
    
    console.log('\n');
    process.exit(1);
  }
}

testAPI();
