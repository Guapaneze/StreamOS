/**
 * TV Recommendations Module
 * 
 * Provides access to Android TV's home screen integration:
 * - Watch Next (Continue Watching)
 * - Home Screen Channels
 * - Deep linking
 */

import { NativeModules, Platform } from 'react-native';

const { TVRecommendation } = NativeModules;

// Only available on Android TV
const isAndroidTV = Platform.OS === 'android' && Platform.isTV;

/**
 * Create or update the app's home screen channel
 * @param {string} channelName - Display name for the channel
 * @param {string} channelDescription - Description of the channel
 * @returns {Promise<number>} Channel ID
 */
export const createOrUpdateChannel = async (channelName, channelDescription) => {
  if (!isAndroidTV || !TVRecommendation) {
    console.log('TV Recommendations not available on this platform');
    return -1;
  }
  
  try {
    const channelId = await TVRecommendation.createOrUpdateChannel(channelName, channelDescription);
    console.log('Created/updated channel:', channelId);
    return channelId;
  } catch (error) {
    console.error('Failed to create channel:', error);
    return -1;
  }
};

/**
 * Add programs to the home screen channel
 * @param {number} channelId - The channel ID to add programs to
 * @param {Array} programs - Array of program objects
 */
export const addProgramsToChannel = async (channelId, programs) => {
  if (!isAndroidTV || !TVRecommendation || channelId === -1) {
    return false;
  }
  
  try {
    await TVRecommendation.addProgramsToChannel(channelId, programs);
    console.log('Added', programs.length, 'programs to channel');
    return true;
  } catch (error) {
    console.error('Failed to add programs:', error);
    return false;
  }
};

/**
 * Add an item to Watch Next (Continue Watching)
 * @param {Object} item - The item to add
 * @param {string} item.id - Unique identifier
 * @param {string} item.title - Display title
 * @param {string} item.type - Content type (movie|series|episode|live)
 * @param {string} [item.image] - Poster image URL
 * @param {number} [item.progress] - Playback position in milliseconds
 * @param {number} [item.duration] - Total duration in milliseconds
 */
export const addToWatchNext = async (item) => {
  if (!isAndroidTV || !TVRecommendation) {
    return false;
  }
  
  try {
    await TVRecommendation.addToWatchNext(item);
    console.log('Added to Watch Next:', item.title);
    return true;
  } catch (error) {
    console.error('Failed to add to Watch Next:', error);
    return false;
  }
};

/**
 * Remove an item from Watch Next
 * @param {string} contentId - The content ID to remove
 */
export const removeFromWatchNext = async (contentId) => {
  if (!isAndroidTV || !TVRecommendation) {
    return false;
  }
  
  try {
    await TVRecommendation.removeFromWatchNext(contentId);
    console.log('Removed from Watch Next:', contentId);
    return true;
  } catch (error) {
    console.error('Failed to remove from Watch Next:', error);
    return false;
  }
};

/**
 * Clear all Watch Next items for this app
 */
export const clearWatchNext = async () => {
  if (!isAndroidTV || !TVRecommendation) {
    return false;
  }
  
  try {
    await TVRecommendation.clearWatchNext();
    console.log('Cleared Watch Next');
    return true;
  } catch (error) {
    console.error('Failed to clear Watch Next:', error);
    return false;
  }
};

/**
 * Initialize home screen integration
 * Creates a channel and populates it with content
 * @param {Array} trendingContent - Array of trending items to show
 * @param {Array} watchHistory - Array of watch history items
 */
export const initializeHomeScreenIntegration = async (trendingContent = [], watchHistory = []) => {
  if (!isAndroidTV || !TVRecommendation) {
    console.log('Skipping home screen integration - not on Android TV');
    return;
  }
  
  console.log('Initializing Android TV home screen integration...');
  
  try {
    // Create the app's channel
    const channelId = await createOrUpdateChannel(
      'StreamOS',
      'Trending movies and series from your library'
    );
    
    if (channelId !== -1 && trendingContent.length > 0) {
      // Add trending content to the channel
      const programs = trendingContent.slice(0, 10).map(item => ({
        id: String(item.stream_id || item.series_id || item.id),
        title: item.title || item.name,
        type: item.series_id ? 'series' : 'movie',
        image: item.image || item.cover || item.stream_icon,
        description: item.plot || item.description || '',
        rating: item.rating || 0,
      }));
      
      await addProgramsToChannel(channelId, programs);
    }
    
    // Add watch history to Watch Next
    for (const historyItem of watchHistory.slice(0, 5)) {
      if (historyItem.position > 0) {
        await addToWatchNext({
          id: String(historyItem.id),
          title: historyItem.title,
          type: historyItem.type,
          image: historyItem.image,
          progress: historyItem.position,
          duration: historyItem.duration,
        });
      }
    }
    
    console.log('Home screen integration complete');
  } catch (error) {
    console.error('Home screen integration failed:', error);
  }
};

export default {
  createOrUpdateChannel,
  addProgramsToChannel,
  addToWatchNext,
  removeFromWatchNext,
  clearWatchNext,
  initializeHomeScreenIntegration,
  isAvailable: isAndroidTV && !!TVRecommendation,
};
