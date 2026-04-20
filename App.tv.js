import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  StyleSheet, Text, View, TextInput, ScrollView,
  Image, StatusBar, Pressable, ActivityIndicator,
  useWindowDimensions, FlatList, Modal,
  BackHandler, Platform, Linking, Animated, findNodeHandle
} from 'react-native';
import * as RN from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import { LinearGradient } from 'expo-linear-gradient';
import { Tv, Film, Layers, Play, X, ChevronRight, Calendar, Home, TrendingUp, Star, Sparkles, Clock, Heart, Flame, Zap, Trophy, Download, RefreshCw } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import TVRecommendations, { addToWatchNext, initializeHomeScreenIntegration } from './utils/TVRecommendations';
import { checkForUpdate, downloadApk, installApk, CURRENT_VERSION } from './utils/UpdateChecker';

const isTV = Platform.isTV || Platform.OS === 'android';
// TVFocusGuideView may not be available on all platforms - use View as fallback
const TVFocusGuideView = RN.TVFocusGuideView || RN.View;
const CREDENTIALS_KEY = '@streamos_credentials';
const WATCH_HISTORY_KEY = '@streamos_watch_history';
const FAVORITES_KEY = '@streamos_favorites';

/* ============================================
   CREDENTIALS STORAGE
   ============================================ */

const saveCredentials = async (server, username, password) => {
  try {
    await AsyncStorage.setItem(CREDENTIALS_KEY, JSON.stringify({ server, username, password }));
  } catch (e) {
    console.log('Failed to save credentials:', e);
  }
};

const loadCredentials = async () => {
  try {
    const saved = await AsyncStorage.getItem(CREDENTIALS_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch (e) {
    console.log('Failed to load credentials:', e);
    return null;
  }
};

const clearCredentials = async () => {
  try {
    await AsyncStorage.removeItem(CREDENTIALS_KEY);
  } catch (e) {
    console.log('Failed to clear credentials:', e);
  }
};

/* ============================================
   WATCH HISTORY STORAGE
   ============================================ */

const saveWatchHistory = async (history) => {
  try {
    await AsyncStorage.setItem(WATCH_HISTORY_KEY, JSON.stringify(history));
  } catch (e) {
    console.log('Failed to save watch history:', e);
  }
};

const loadWatchHistory = async () => {
  try {
    const saved = await AsyncStorage.getItem(WATCH_HISTORY_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch (e) {
    console.log('Failed to load watch history:', e);
    return [];
  }
};

const updateWatchProgress = async (item, type, position, duration) => {
  const history = await loadWatchHistory();
  const existingIndex = history.findIndex(h => h.id === item.id && h.type === type);
  
  const entry = {
    id: item.id,
    type,
    title: item.title || item.name,
    image: item.image || item.logo,
    url: item.url,
    category: item.category,
    position,
    duration,
    progress: duration > 0 ? (position / duration) * 100 : 0,
    lastWatched: Date.now(),
  };
  
  if (existingIndex >= 0) {
    history[existingIndex] = entry;
  } else {
    history.unshift(entry);
  }
  
  // Keep only last 50 items, remove completed (>95%)
  const filtered = history
    .filter(h => h.progress < 95)
    .slice(0, 50);
  
  await saveWatchHistory(filtered);
  return filtered;
};

/* ============================================
   FAVORITES STORAGE
   ============================================ */

const saveFavorites = async (favorites) => {
  try {
    await AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
  } catch (e) {
    console.log('Failed to save favorites:', e);
  }
};

const loadFavorites = async () => {
  try {
    const saved = await AsyncStorage.getItem(FAVORITES_KEY);
    return saved ? JSON.parse(saved) : { channels: [], movies: [], series: [] };
  } catch (e) {
    console.log('Failed to load favorites:', e);
    return { channels: [], movies: [], series: [] };
  }
};

const toggleFavorite = async (item, type) => {
  const favorites = await loadFavorites();
  const key = type === 'live' ? 'channels' : type === 'movie' ? 'movies' : 'series';
  const existingIndex = favorites[key].findIndex(f => f.id === item.id);
  
  if (existingIndex >= 0) {
    favorites[key].splice(existingIndex, 1);
  } else {
    favorites[key].unshift({
      id: item.id,
      name: item.name,
      title: item.title,
      image: item.image || item.logo,
      url: item.url,
      category: item.category,
      color: item.color,
      logo: item.logo,
      year: item.year,
    });
  }
  
  await saveFavorites(favorites);
  return favorites;
};

/* ============================================
   EPG (ELECTRONIC PROGRAM GUIDE) FETCH
   ============================================ */

const fetchEPG = async (serverUrl, username, password, streamId) => {
  try {
    const url = `${serverUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_short_epg&stream_id=${streamId}&limit=2`;
    const response = await fetch(url);
    const text = await response.text();
    if (text.trim().startsWith('<')) return null;
    const data = JSON.parse(text);
    return data?.epg_listings || [];
  } catch (e) {
    return null;
  }
};

const fetchAllEPG = async (serverUrl, username, password, channels) => {
  // Fetch EPG for all channels
  const channelsToFetch = channels;
  const epgData = {};
  
  // Fetch in parallel batches of 10
  for (let i = 0; i < channelsToFetch.length; i += 10) {
    const batch = channelsToFetch.slice(i, i + 10);
    const results = await Promise.all(
      batch.map(ch => fetchEPG(serverUrl, username, password, ch.id))
    );
    batch.forEach((ch, idx) => {
      if (results[idx] && results[idx].length > 0) {
        epgData[ch.id] = results[idx];
      }
    });
  }
  
  return epgData;
};

/* ============================================
   EXTERNAL API CONFIGURATION
   ============================================ */

// API Keys - Configure these for enhanced features
const API_CONFIG = {
  // TMDB API (themoviedb.org) - Free, 1000 req/day
  TMDB_API_KEY: '', // Get free key at https://www.themoviedb.org/settings/api
  TMDB_BASE_URL: 'https://api.themoviedb.org/3',
  TMDB_IMAGE_BASE: 'https://image.tmdb.org/t/p/w500',
  
  // Streaming Availability API (movieofthenight.com) - Has free tier
  STREAMING_API_KEY: '', // Get key at https://www.movieofthenight.com/about/api
  STREAMING_BASE_URL: 'https://streaming-availability.p.rapidapi.com',
  
  // Watchmode API - 1000 free requests/month
  WATCHMODE_API_KEY: '', // Get key at https://api.watchmode.com/
  WATCHMODE_BASE_URL: 'https://api.watchmode.com/v1',
  
  // Cache duration (1 hour)
  CACHE_DURATION: 60 * 60 * 1000,
};

const TRENDING_CACHE_KEY = '@streamos_trending_cache_v2'; // v2 = library matching

/* ============================================
   TMDB API - TRENDING & POPULAR
   ============================================ */

const fetchTMDBTrending = async (mediaType = 'all', timeWindow = 'week') => {
  if (!API_CONFIG.TMDB_API_KEY) return null;
  
  try {
    const url = `${API_CONFIG.TMDB_BASE_URL}/trending/${mediaType}/${timeWindow}?api_key=${API_CONFIG.TMDB_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();
    
    return (data.results || []).map(item => ({
      id: `tmdb-${item.id}`,
      title: item.title || item.name,
      image: item.poster_path ? `${API_CONFIG.TMDB_IMAGE_BASE}${item.poster_path}` : null,
      backdrop: item.backdrop_path ? `${API_CONFIG.TMDB_IMAGE_BASE}${item.backdrop_path}` : null,
      year: (item.release_date || item.first_air_date || '').substring(0, 4),
      rating: item.vote_average,
      overview: item.overview,
      mediaType: item.media_type || mediaType,
      source: 'tmdb',
    }));
  } catch (e) {
    console.log('TMDB fetch error:', e);
    return null;
  }
};

const fetchTMDBPopular = async (mediaType = 'movie') => {
  if (!API_CONFIG.TMDB_API_KEY) return null;
  
  try {
    const url = `${API_CONFIG.TMDB_BASE_URL}/${mediaType}/popular?api_key=${API_CONFIG.TMDB_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();
    
    return (data.results || []).map(item => ({
      id: `tmdb-${item.id}`,
      title: item.title || item.name,
      image: item.poster_path ? `${API_CONFIG.TMDB_IMAGE_BASE}${item.poster_path}` : null,
      backdrop: item.backdrop_path ? `${API_CONFIG.TMDB_IMAGE_BASE}${item.backdrop_path}` : null,
      year: (item.release_date || item.first_air_date || '').substring(0, 4),
      rating: item.vote_average,
      overview: item.overview,
      mediaType: mediaType,
      source: 'tmdb',
    }));
  } catch (e) {
    console.log('TMDB popular fetch error:', e);
    return null;
  }
};

const fetchTMDBNowPlaying = async () => {
  if (!API_CONFIG.TMDB_API_KEY) return null;
  
  try {
    const url = `${API_CONFIG.TMDB_BASE_URL}/movie/now_playing?api_key=${API_CONFIG.TMDB_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();
    
    return (data.results || []).map(item => ({
      id: `tmdb-${item.id}`,
      title: item.title,
      image: item.poster_path ? `${API_CONFIG.TMDB_IMAGE_BASE}${item.poster_path}` : null,
      backdrop: item.backdrop_path ? `${API_CONFIG.TMDB_IMAGE_BASE}${item.backdrop_path}` : null,
      year: (item.release_date || '').substring(0, 4),
      rating: item.vote_average,
      overview: item.overview,
      mediaType: 'movie',
      source: 'tmdb',
      badge: 'In Theaters',
    }));
  } catch (e) {
    console.log('TMDB now playing fetch error:', e);
    return null;
  }
};

/* ============================================
   STREAMING AVAILABILITY API
   ============================================ */

const fetchStreamingAvailability = async (country = 'us', services = 'netflix,prime,hulu,disney') => {
  if (!API_CONFIG.STREAMING_API_KEY) return null;
  
  try {
    const url = `${API_CONFIG.STREAMING_BASE_URL}/shows/search/filters?country=${country}&services=${services}&order_by=rating&desc=true`;
    const response = await fetch(url, {
      headers: {
        'X-RapidAPI-Key': API_CONFIG.STREAMING_API_KEY,
        'X-RapidAPI-Host': 'streaming-availability.p.rapidapi.com',
      },
    });
    const data = await response.json();
    
    return (data.result || []).map(item => ({
      id: `stream-${item.id}`,
      title: item.title,
      image: item.posterURLs?.['500'] || item.posterURLs?.original,
      year: item.year,
      rating: item.rating,
      overview: item.overview,
      mediaType: item.type,
      streamingOn: Object.keys(item.streamingInfo?.[country] || {}),
      source: 'streaming',
    }));
  } catch (e) {
    console.log('Streaming availability fetch error:', e);
    return null;
  }
};

/* ============================================
   WATCHMODE API - WHAT'S NEW ON STREAMING
   ============================================ */

const fetchWatchmodeReleases = async (type = 'movie') => {
  if (!API_CONFIG.WATCHMODE_API_KEY) return null;
  
  try {
    const url = `${API_CONFIG.WATCHMODE_BASE_URL}/releases/?apiKey=${API_CONFIG.WATCHMODE_API_KEY}&type=${type}`;
    const response = await fetch(url);
    const data = await response.json();
    
    return (data.releases || []).slice(0, 20).map(item => ({
      id: `watchmode-${item.id}`,
      title: item.title,
      image: item.poster_url,
      year: item.release_date?.substring(0, 4),
      mediaType: type,
      source: 'watchmode',
      releaseDate: item.release_date,
      sourceNames: item.source_names,
    }));
  } catch (e) {
    console.log('Watchmode fetch error:', e);
    return null;
  }
};

/* ============================================
   LIVE SPORTS & EVENTS - FREE APIs
   ============================================ */

const fetchLiveSportsEvents = async () => {
  // Using free sports API for live events
  try {
    // TheSportsDB has a free tier
    const today = new Date().toISOString().split('T')[0];
    const url = `https://www.thesportsdb.com/api/v1/json/3/eventsday.php?d=${today}`;
    const response = await fetch(url);
    const data = await response.json();
    
    return (data.events || []).slice(0, 30).map(event => ({
      id: `sport-${event.idEvent}`,
      title: event.strEvent,
      subtitle: event.strLeague,
      league: event.strLeague,
      time: event.strTime,
      date: event.dateEvent,
      sport: event.strSport,
      homeTeam: event.strHomeTeam,
      awayTeam: event.strAwayTeam,
      thumbnail: event.strThumb || event.strPoster,
      source: 'sports',
      // Keywords for matching to channels
      keywords: [
        event.strSport?.toLowerCase(),
        event.strLeague?.toLowerCase(),
        event.strHomeTeam?.toLowerCase(),
        event.strAwayTeam?.toLowerCase(),
        // Common channel name patterns
        event.strSport === 'Soccer' ? 'football' : null,
        event.strSport === 'American Football' ? 'nfl' : null,
        event.strSport === 'Basketball' ? 'nba' : null,
        event.strSport === 'Ice Hockey' ? 'nhl' : null,
        event.strSport === 'Baseball' ? 'mlb' : null,
        event.strLeague?.includes('Premier') ? 'premier' : null,
        event.strLeague?.includes('Champions') ? 'champions' : null,
        event.strLeague?.includes('NBA') ? 'nba' : null,
        event.strLeague?.includes('NFL') ? 'nfl' : null,
        event.strLeague?.includes('UFC') ? 'ufc' : null,
        event.strLeague?.includes('WWE') ? 'wwe' : null,
      ].filter(Boolean),
    }));
  } catch (e) {
    console.log('Sports events fetch error:', e);
    return null;
  }
};

/* ============================================
   LIBRARY MATCHING UTILITIES
   ============================================ */

// Normalize title for matching (remove special chars, lowercase)
const normalizeTitle = (title) => {
  if (!title) return '';
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')  // Remove special chars
    .replace(/\s+/g, ' ')          // Collapse whitespace
    .replace(/^the\s+/, '')        // Remove leading "the "
    .replace(/^a\s+/, '')          // Remove leading "a "
    .trim();
};

// Calculate title similarity score (0-1)
const titleSimilarity = (title1, title2) => {
  const norm1 = normalizeTitle(title1);
  const norm2 = normalizeTitle(title2);
  
  // Exact match
  if (norm1 === norm2) return 1;
  
  // One contains the other
  if (norm1.includes(norm2) || norm2.includes(norm1)) return 0.9;
  
  // Check if one starts with the other (common for series with year suffixes)
  const shorter = norm1.length < norm2.length ? norm1 : norm2;
  const longer = norm1.length >= norm2.length ? norm1 : norm2;
  if (longer.startsWith(shorter)) return 0.85;
  
  // Word overlap scoring
  const words1 = new Set(norm1.split(' ').filter(w => w.length > 2));
  const words2 = new Set(norm2.split(' ').filter(w => w.length > 2));
  
  if (words1.size === 0 || words2.size === 0) return 0;
  
  const intersection = [...words1].filter(w => words2.has(w));
  const union = new Set([...words1, ...words2]);
  
  // Jaccard similarity with bonus for longer matches
  const jaccard = intersection.length / union.size;
  const lengthBonus = intersection.length >= 2 ? 0.1 : 0;
  
  return Math.min(jaccard + lengthBonus, 1);
};

// Match trending items to library
const matchTrendingToLibrary = (trendingItems, libraryItems, threshold = 0.5) => {
  const matched = [];
  const usedLibItems = new Set();
  
  console.log(`Matching ${trendingItems?.length || 0} trending titles against ${libraryItems?.length || 0} library items...`);
  
  for (const trending of trendingItems) {
    let bestMatch = null;
    let bestScore = 0;
    
    for (const libItem of libraryItems) {
      if (usedLibItems.has(libItem.stream_id || libItem.series_id)) continue;
      
      const libTitle = libItem.title || libItem.name;
      const score = titleSimilarity(trending.title, libTitle);
      
      // Also check if year matches for better accuracy
      if (score > threshold && score > bestScore) {
        // Bonus for year match
        const yearMatch = trending.year && libItem.year && 
          trending.year.toString() === libItem.year?.toString();
        const finalScore = yearMatch ? score + 0.1 : score;
        
        if (finalScore > bestScore) {
          bestScore = finalScore;
          bestMatch = libItem;
        }
      }
    }
    
    if (bestMatch) {
      console.log(`  ✓ Matched "${trending.title}" -> "${bestMatch.title || bestMatch.name}" (score: ${bestScore.toFixed(2)})`);
      usedLibItems.add(bestMatch.stream_id || bestMatch.series_id);
      matched.push({
        ...bestMatch,
        trendingRank: matched.length + 1,
        trendingScore: trending.rating,
        trendingBadge: trending.badge,
        matchScore: bestScore,
        externalImage: trending.image, // Fallback to TMDB image if needed
      });
    }
  }
  
  console.log(`Matched ${matched.length} items total`);
  return matched;
};

// Match sports events to channels via EPG and channel names
const matchSportsToChannels = (sportsEvents, channels, epgData) => {
  const matchedEvents = [];
  
  // Common sports channel patterns
  const sportsChannelPatterns = [
    'espn', 'fox sports', 'sky sports', 'bt sport', 'bein', 'dazn',
    'nbc sports', 'cbs sports', 'tnt', 'tbs', 'usa network',
    'fs1', 'fs2', 'espn2', 'espnu', 'nfl network', 'nba tv',
    'mlb network', 'nhl network', 'golf channel', 'tennis channel',
    'fight', 'ufc', 'wwe', 'boxing', 'sport', 'supersport',
  ];
  
  for (const event of sportsEvents || []) {
    const eventMatches = [];
    
    for (const channel of channels) {
      const channelNameLower = (channel.name || '').toLowerCase();
      const channelCategoryLower = (channel.category_name || channel.category || '').toLowerCase();
      
      // Check if channel is a sports channel
      const isSportsChannel = sportsChannelPatterns.some(pattern => 
        channelNameLower.includes(pattern) || channelCategoryLower.includes('sport')
      );
      
      if (!isSportsChannel) continue;
      
      // Check EPG data for this channel
      const channelEpg = epgData?.[channel.stream_id] || [];
      let epgMatch = null;
      
      for (const program of channelEpg) {
        // Decode EPG title if base64 encoded
        let programTitle = '';
        try {
          programTitle = program.title ? decodeURIComponent(escape(atob(program.title))).toLowerCase() : '';
        } catch {
          programTitle = (program.title || '').toLowerCase();
        }
        
        // Check if EPG program matches the sports event
        const matchesEvent = event.keywords?.some(keyword => 
          keyword && (programTitle.includes(keyword) || channelNameLower.includes(keyword))
        );
        
        if (matchesEvent) {
          epgMatch = {
            title: programTitle,
            start: program.start,
            end: program.end,
          };
          break;
        }
      }
      
      // Check if channel name matches sport/league keywords
      const nameMatchScore = (event.keywords || []).filter(keyword => 
        keyword && channelNameLower.includes(keyword)
      ).length;
      
      if (nameMatchScore > 0 || epgMatch) {
        eventMatches.push({
          channel,
          epgMatch,
          matchScore: nameMatchScore + (epgMatch ? 2 : 0),
        });
      }
    }
    
    // Sort by match score and take best matches
    eventMatches.sort((a, b) => b.matchScore - a.matchScore);
    
    if (eventMatches.length > 0) {
      matchedEvents.push({
        ...event,
        matchedChannels: eventMatches.slice(0, 3), // Top 3 channel matches
        bestChannel: eventMatches[0].channel,
        epgInfo: eventMatches[0].epgMatch,
      });
    }
  }
  
  return matchedEvents;
};

/* ============================================
   CURATED TRENDING DATA (FALLBACK TITLES)
   ============================================ */

// Fallback trending titles for matching (just titles for library matching)
const getFallbackTrendingTitles = () => [
  { title: 'Dune: Part Two', year: '2024', rating: 8.5, badge: 'Trending #1', mediaType: 'movie' },
  { title: 'Oppenheimer', year: '2023', rating: 8.4, badge: 'Award Winner', mediaType: 'movie' },
  { title: 'Poor Things', year: '2023', rating: 8.0, badge: 'Oscar Winner', mediaType: 'movie' },
  { title: 'The Holdovers', year: '2023', rating: 7.9, mediaType: 'movie' },
  { title: 'Killers of the Flower Moon', year: '2023', rating: 7.8, mediaType: 'movie' },
  { title: 'Barbie', year: '2023', rating: 7.5, mediaType: 'movie' },
  { title: 'Anyone But You', year: '2024', rating: 6.8, mediaType: 'movie' },
  { title: 'Godzilla x Kong', year: '2024', rating: 7.0, badge: 'New Release', mediaType: 'movie' },
  { title: 'Kung Fu Panda 4', year: '2024', rating: 7.1, mediaType: 'movie' },
  { title: 'Argylle', year: '2024', rating: 6.5, mediaType: 'movie' },
  { title: 'The Beekeeper', year: '2024', rating: 7.0, mediaType: 'movie' },
  { title: 'Wonka', year: '2023', rating: 7.2, mediaType: 'movie' },
  { title: 'Migration', year: '2023', rating: 7.0, mediaType: 'movie' },
  { title: 'Aquaman and the Lost Kingdom', year: '2023', rating: 6.5, mediaType: 'movie' },
  { title: 'Mean Girls', year: '2024', rating: 6.8, mediaType: 'movie' },
  // Series
  { title: 'Shogun', year: '2024', rating: 9.0, badge: 'Top Rated', mediaType: 'tv' },
  { title: 'True Detective', year: '2024', rating: 8.3, badge: 'New Season', mediaType: 'tv' },
  { title: 'The Bear', year: '2023', rating: 8.7, badge: 'Emmy Winner', mediaType: 'tv' },
  { title: 'Fallout', year: '2024', rating: 8.5, mediaType: 'tv' },
  { title: '3 Body Problem', year: '2024', rating: 8.1, mediaType: 'tv' },
  { title: 'House of the Dragon', year: '2024', rating: 8.4, mediaType: 'tv' },
  { title: 'The Last of Us', year: '2023', rating: 8.8, mediaType: 'tv' },
  { title: 'Slow Horses', year: '2024', rating: 8.2, mediaType: 'tv' },
  { title: 'The Gentlemen', year: '2024', rating: 8.2, mediaType: 'tv' },
  { title: 'Griselda', year: '2024', rating: 7.9, mediaType: 'tv' },
  { title: 'Reacher', year: '2024', rating: 8.1, mediaType: 'tv' },
  { title: 'Avatar: The Last Airbender', year: '2024', rating: 7.8, mediaType: 'tv' },
  { title: 'Mr. & Mrs. Smith', year: '2024', rating: 7.5, mediaType: 'tv' },
  { title: 'Halo', year: '2024', rating: 7.3, mediaType: 'tv' },
  { title: 'The Morning Show', year: '2023', rating: 8.0, mediaType: 'tv' },
];

/* ============================================
   UNIFIED TRENDING DATA FETCHER WITH LIBRARY MATCHING
   ============================================ */

const fetchAndMatchTrendingData = async (movies, series, channels, epgData) => {
  console.log('Fetching trending data to match with library...');
  
  // Check cache first for API responses
  let trendingTitles = null;
  try {
    const cached = await AsyncStorage.getItem(TRENDING_CACHE_KEY);
    if (cached) {
      const { data, timestamp } = JSON.parse(cached);
      if (Date.now() - timestamp < API_CONFIG.CACHE_DURATION) {
        console.log('Using cached trending titles');
        trendingTitles = data;
      }
    }
  } catch (e) {
    console.log('Cache read error:', e);
  }

  // Fetch from APIs if not cached
  if (!trendingTitles) {
    const [
      tmdbTrending,
      tmdbPopularMovies,
      tmdbPopularTV,
      sportsEvents,
    ] = await Promise.all([
      fetchTMDBTrending('all', 'week'),
      fetchTMDBPopular('movie'),
      fetchTMDBPopular('tv'),
      fetchLiveSportsEvents(),
    ]);

    const fallbackTitles = getFallbackTrendingTitles();
    
    trendingTitles = {
      trendingAll: tmdbTrending || fallbackTitles,
      popularMovies: tmdbPopularMovies || fallbackTitles.filter(t => t.mediaType !== 'tv'),
      popularSeries: tmdbPopularTV || fallbackTitles.filter(t => t.mediaType === 'tv'),
      sportsEvents: sportsEvents || [],
      lastUpdated: Date.now(),
    };

    // Cache the trending titles
    try {
      await AsyncStorage.setItem(TRENDING_CACHE_KEY, JSON.stringify({
        data: trendingTitles,
        timestamp: Date.now(),
      }));
    } catch (e) {
      console.log('Cache write error:', e);
    }
  }

  // Now match trending titles to library items
  console.log(`Matching ${trendingTitles.trendingAll?.length || 0} trending items to ${movies?.length || 0} movies and ${series?.length || 0} series`);
  
  const matchedTrendingMovies = matchTrendingToLibrary(
    (trendingTitles.trendingAll || []).filter(t => t.mediaType !== 'tv'),
    movies || [],
    0.4
  );
  
  const matchedTrendingSeries = matchTrendingToLibrary(
    (trendingTitles.popularSeries || []),
    series || [],
    0.4
  );
  
  const matchedPopularMovies = matchTrendingToLibrary(
    trendingTitles.popularMovies || [],
    movies || [],
    0.4
  );

  // Match sports events to channels
  const matchedSportsEvents = matchSportsToChannels(
    trendingTitles.sportsEvents,
    channels || [],
    epgData
  );
  
  console.log(`Matched: ${matchedTrendingMovies.length} movies, ${matchedTrendingSeries.length} series, ${matchedSportsEvents.length} sports events`);

  return {
    trendingMovies: matchedTrendingMovies,
    trendingSeries: matchedTrendingSeries,
    popularMovies: matchedPopularMovies,
    sportsEvents: matchedSportsEvents,
    hasMatches: matchedTrendingMovies.length > 0 || matchedTrendingSeries.length > 0,
    rawTrendingTitles: trendingTitles, // Keep raw data for debugging
  };
};

/* ============================================
   PREMIUM TV NAVIGATION SYSTEM
   ============================================ */

// Enhanced TVButton with smooth animations and proper focus handling
const TVButton = React.forwardRef(({ 
  onPress, 
  style, 
  focusedStyle, 
  children, 
  hasTVPreferredFocus = false,
  onFocus,
  onBlur,
  nextFocusUp,
  nextFocusDown,
  nextFocusLeft,
  nextFocusRight,
  disabled = false,
  scaleOnFocus = 1.05,
  testID,
}, ref) => {
  const [focused, setFocused] = useState(false);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const opacityAnim = useRef(new Animated.Value(1)).current;
  const pressableRef = useRef(null);
  
  // Expose the pressable ref for focus management
  React.useImperativeHandle(ref, () => pressableRef.current);
  
  const handleFocus = useCallback(() => {
    setFocused(true);
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: scaleOnFocus,
        friction: 8,
        tension: 100,
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start();
    onFocus?.();
  }, [scaleAnim, opacityAnim, scaleOnFocus, onFocus]);

  const handleBlur = useCallback(() => {
    setFocused(false);
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 8,
        tension: 100,
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: 0.9,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start();
    onBlur?.();
  }, [scaleAnim, opacityAnim, onBlur]);

  const handlePress = useCallback(() => {
    if (disabled) return;
    // Quick press feedback
    Animated.sequence([
      Animated.timing(scaleAnim, {
        toValue: scaleOnFocus * 0.95,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: scaleOnFocus,
        friction: 5,
        tension: 100,
        useNativeDriver: true,
      }),
    ]).start();
    onPress?.();
  }, [disabled, scaleAnim, scaleOnFocus, onPress]);

  return (
    <Animated.View
      style={[
        { transform: [{ scale: scaleAnim }], opacity: opacityAnim },
      ]}
    >
      <Pressable
        ref={pressableRef}
        onPress={handlePress}
        onFocus={handleFocus}
        onBlur={handleBlur}
        hasTVPreferredFocus={hasTVPreferredFocus}
        nextFocusUp={nextFocusUp}
        nextFocusDown={nextFocusDown}
        nextFocusLeft={nextFocusLeft}
        nextFocusRight={nextFocusRight}
        disabled={disabled}
        testID={testID}
        style={[
          style,
          focused && (focusedStyle || styles.tvFocused),
          disabled && styles.tvDisabled,
        ]}
      >
        {typeof children === 'function' ? children(focused) : children}
      </Pressable>
    </Animated.View>
  );
});

// Focusable Row with scroll-to-focused behavior
const FocusableRow = React.memo(({ 
  title, 
  data, 
  renderItem, 
  keyExtractor,
  icon,
  iconColor = '#6366f1',
  emptyMessage,
  itemWidth = 160,
}) => {
  const flatListRef = useRef(null);
  const [focusedIndex, setFocusedIndex] = useState(-1);

  const handleItemFocus = useCallback((index) => {
    setFocusedIndex(index);
    // Scroll to show focused item with some padding
    if (flatListRef.current && index >= 0) {
      flatListRef.current.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0.3, // Show item at 30% from left
      });
    }
  }, []);

  const getItemLayout = useCallback((_, index) => ({
    length: itemWidth + 12, // item width + margin
    offset: (itemWidth + 12) * index,
    index,
  }), [itemWidth]);

  if (!data || data.length === 0) {
    if (!emptyMessage) return null;
    return (
      <View style={styles.categoryRow}>
        {title && (
          <View style={styles.categoryHeader}>
            {icon}
            <Text style={styles.categoryTitle}>{title}</Text>
          </View>
        )}
        <Text style={styles.emptyRowText}>{emptyMessage}</Text>
      </View>
    );
  }

  return (
    <View style={styles.categoryRow}>
      {title && (
        <View style={styles.categoryHeader}>
          {icon}
          <Text style={styles.categoryTitle}>{title}</Text>
          <Text style={styles.categoryCount}>{data.length}</Text>
        </View>
      )}
      <TVFocusGuideView style={styles.rowFocusGuide} autoFocus>
        <FlatList
          ref={flatListRef}
          horizontal
          data={data}
          keyExtractor={keyExtractor || ((item) => String(item.id))}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rowContent}
          removeClippedSubviews={true}
          maxToRenderPerBatch={8}
          windowSize={5}
          initialNumToRender={6}
          getItemLayout={getItemLayout}
          onScrollToIndexFailed={(info) => {
            // Fallback for scroll failures
            setTimeout(() => {
              flatListRef.current?.scrollToIndex({
                index: info.index,
                animated: true,
              });
            }, 100);
          }}
          renderItem={({ item, index }) => 
            renderItem({ item, index, onFocus: () => handleItemFocus(index) })
          }
        />
      </TVFocusGuideView>
    </View>
  );
});

/* ============================================
   XTREME CODES API
   ============================================ */

const fetchXtremeCodes = async (serverUrl, username, password) => {
  let baseUrl = serverUrl.trim().replace(/\/$/, '');
  
  // Handle URL formats - some providers use different port/path formats
  if (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://')) {
    baseUrl = `http://${baseUrl}`;
  }
  
  // If no port specified and no path, try common ports
  const urlObj = new URL(baseUrl);
  const hasPort = urlObj.port !== '';
  const basePath = urlObj.pathname === '/' ? '' : urlObj.pathname;
  
  console.log('Connecting to:', baseUrl);
  
  const authUrl = `${baseUrl}${basePath}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
  console.log('Auth URL:', authUrl);
  
  const authResponse = await fetch(authUrl);
  const responseText = await authResponse.text();
  
  // Check if response is HTML (error page)
  if (responseText.trim().startsWith('<') || responseText.trim().startsWith('<!')) {
    console.log('Server returned HTML:', responseText.substring(0, 200));
    throw new Error('Server returned HTML instead of JSON. Check your server URL - it may need a port (e.g., :8080) or different path.');
  }
  
  let authData;
  try {
    authData = JSON.parse(responseText);
  } catch (e) {
    console.log('Invalid JSON response:', responseText.substring(0, 200));
    throw new Error('Invalid response from server. Response: ' + responseText.substring(0, 100));
  }
  
  if (authData.user_info?.auth !== 1) {
    throw new Error(authData.user_info?.message || 'Authentication failed');
  }
  
  console.log('Auth successful, fetching content...');
  
  // Helper to safely fetch and parse JSON
  const safeFetch = async (url) => {
    const res = await fetch(url);
    const text = await res.text();
    if (text.trim().startsWith('<')) return [];
    try { return JSON.parse(text); } catch { return []; }
  };
  
  const [liveCategories, liveChannels, vodCategories, vodStreams, seriesCategories, seriesList] = await Promise.all([
    safeFetch(`${baseUrl}${basePath}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_live_categories`),
    safeFetch(`${baseUrl}${basePath}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_live_streams`),
    safeFetch(`${baseUrl}${basePath}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_vod_categories`),
    safeFetch(`${baseUrl}${basePath}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_vod_streams`),
    safeFetch(`${baseUrl}${basePath}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_series_categories`),
    safeFetch(`${baseUrl}${basePath}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_series`)
  ]);

  console.log(`Raw: ${(liveChannels||[]).length} channels, ${(vodStreams||[]).length} movies, ${(seriesList||[]).length} series`);

  const channels = (Array.isArray(liveChannels) ? liveChannels : []).map((ch, idx) => ({
    id: ch.stream_id,
    name: ch.name || 'Unknown',
    category: (liveCategories || []).find(c => String(c.category_id) === String(ch.category_id))?.category_name || 'Live',
    categoryId: String(ch.category_id),
    url: `${baseUrl}/live/${username}/${password}/${ch.stream_id}.m3u8`,
    logo: ch.stream_icon || null,
    color: ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#eab308', '#db2777'][idx % 6],
  }));

  const movies = (Array.isArray(vodStreams) ? vodStreams : []).map(vod => ({
    id: vod.stream_id,
    title: vod.name || 'Unknown',
    year: vod.release_date?.substring(0, 4) || '',
    releaseDate: vod.release_date || '',
    image: vod.stream_icon || vod.cover_big || null,
    category: (vodCategories || []).find(c => String(c.category_id) === String(vod.category_id))?.category_name || 'Movies',
    categoryId: String(vod.category_id),
    url: `${baseUrl}/movie/${username}/${password}/${vod.stream_id}.${vod.container_extension || 'mp4'}`,
    rating: vod.rating || vod.rating_5based || 0,
    added: vod.added || 0,
  }));

  const series = (Array.isArray(seriesList) ? seriesList : []).map(s => ({
    id: s.series_id,
    title: s.name || 'Unknown',
    image: s.cover || null,
    category: (seriesCategories || []).find(c => String(c.category_id) === String(s.category_id))?.category_name || 'Series',
    categoryId: String(s.category_id),
    rating: s.rating || s.rating_5based || 0,
    added: s.last_modified || s.added || 0,
    releaseDate: s.releaseDate || '',
  }));

  return {
    serverUrl: baseUrl,
    username,
    password,
    channels,
    movies,
    series,
    liveCategories: liveCategories || [],
    vodCategories: vodCategories || [],
    seriesCategories: seriesCategories || [],
  };
};

/* ============================================
   LOGIN SCREEN
   ============================================ */

// Default credentials for development
const DEFAULT_SERVER = 'http://kytv.xyz';
const DEFAULT_USERNAME = 'crystalclear';
const DEFAULT_PASSWORD = '654488795613';

const LoginScreen = ({ onLogin }) => {
  const [server, setServer] = useState(DEFAULT_SERVER);
  const [username, setUsername] = useState(DEFAULT_USERNAME);
  const [password, setPassword] = useState(DEFAULT_PASSWORD);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [focusedField, setFocusedField] = useState(null);
  const [loadingCreds, setLoadingCreds] = useState(true);

  // Load saved credentials on mount (overrides defaults if saved)
  useEffect(() => {
    loadCredentials().then(creds => {
      if (creds) {
        setServer(creds.server || DEFAULT_SERVER);
        setUsername(creds.username || DEFAULT_USERNAME);
        setPassword(creds.password || DEFAULT_PASSWORD);
      }
      setLoadingCreds(false);
    });
  }, []);

  const handleLogin = async () => {
    if (!server || !username || !password) {
      setError('Please fill in all fields');
      return;
    }
    
    setLoading(true);
    setError('');
    
    try {
      const content = await fetchXtremeCodes(server, username, password);
      // Save credentials on successful login
      await saveCredentials(server, username, password);
      onLogin(content);
    } catch (err) {
      console.error('Login error:', err);
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = () => {
    onLogin({
      channels: [
        { id: 1, name: 'Demo Channel 1', category: 'Demo', categoryId: '1', url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', logo: null, color: '#2563eb' },
        { id: 2, name: 'Demo Channel 2', category: 'Demo', categoryId: '1', url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', logo: null, color: '#dc2626' },
        { id: 3, name: 'Demo Channel 3', category: 'Sports', categoryId: '2', url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', logo: null, color: '#16a34a' },
      ],
      movies: [
        { id: 1, title: 'Demo Movie 1', year: '2024', image: 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg', category: 'Action', categoryId: '1', url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
        { id: 2, title: 'Demo Movie 2', year: '2023', image: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg', category: 'Drama', categoryId: '2', url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
      ],
      series: [
        { id: 1, title: 'Demo Series', image: 'https://image.tmdb.org/t/p/w500/lFf6LLrQjYldcZItzOkGmMMigP7.jpg', category: 'Drama', categoryId: '1' },
      ],
      liveCategories: [{ category_id: '1', category_name: 'Demo' }, { category_id: '2', category_name: 'Sports' }],
      vodCategories: [],
      seriesCategories: [],
      isDemo: true,
    });
  };

  return (
    <View style={styles.container}>
      <StatusBar hidden />
      <LinearGradient colors={['#0a0a0b', '#1a1a2e', '#0a0a0b']} style={StyleSheet.absoluteFill} />
      
      <View style={styles.loginLayout}>
        {/* Left side - Branding */}
        <View style={styles.loginBranding}>
          <Text style={styles.logoLarge}>StreamOS</Text>
          <Text style={styles.logoTagline}>Your Premium IPTV Experience</Text>
        </View>

        {/* Right side - Form */}
        <View style={styles.loginFormContainer}>
          <View style={styles.loginForm}>
            <Text style={styles.formTitle}>Sign In</Text>

            <Text style={styles.inputLabel}>Server URL</Text>
            <TextInput
              style={[styles.tvInput, focusedField === 'server' && styles.tvInputFocused]}
              value={server}
              onChangeText={setServer}
              onFocus={() => setFocusedField('server')}
              onBlur={() => setFocusedField(null)}
              placeholder="http://yourprovider.com:8080"
              placeholderTextColor="#555"
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.inputLabel}>Username</Text>
            <TextInput
              style={[styles.tvInput, focusedField === 'username' && styles.tvInputFocused]}
              value={username}
              onChangeText={setUsername}
              onFocus={() => setFocusedField('username')}
              onBlur={() => setFocusedField(null)}
              placeholder="Enter username"
              placeholderTextColor="#555"
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.inputLabel}>Password</Text>
            <TextInput
              style={[styles.tvInput, focusedField === 'password' && styles.tvInputFocused]}
              value={password}
              onChangeText={setPassword}
              onFocus={() => setFocusedField('password')}
              onBlur={() => setFocusedField(null)}
              placeholder="Enter password"
              placeholderTextColor="#555"
              secureTextEntry
              autoCapitalize="none"
            />

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.loginButtons}>
              <TVButton
                style={styles.primaryButton}
                focusedStyle={styles.primaryButtonFocused}
                onPress={handleLogin}
              >
                {loading ? (
                  <ActivityIndicator color="#000" />
                ) : (
                  <Text style={styles.primaryButtonText}>Sign In</Text>
                )}
              </TVButton>

              <TVButton
                style={styles.secondaryButton}
                focusedStyle={styles.secondaryButtonFocused}
                onPress={handleDemo}
              >
                <Text style={styles.secondaryButtonText}>Demo Mode</Text>
              </TVButton>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
};

/* ============================================
   VIDEO PLAYER
   ============================================ */

const VideoPlayer = ({ item, type, onClose, onProgressUpdate }) => {
  const videoRef = useRef(null);
  const [showOverlay, setShowOverlay] = useState(true);
  const overlayTimeout = useRef(null);
  const progressInterval = useRef(null);

  // Auto-hide overlay after 3 seconds
  const hideOverlayLater = () => {
    if (overlayTimeout.current) clearTimeout(overlayTimeout.current);
    overlayTimeout.current = setTimeout(() => setShowOverlay(false), 3000);
  };

  // Show overlay on any interaction
  const handleInteraction = () => {
    setShowOverlay(true);
    hideOverlayLater();
  };

  // Track playback progress
  const handlePlaybackStatus = (status) => {
    if (status.isLoaded && status.positionMillis && status.durationMillis) {
      // Save progress every update (throttled by expo-av)
      if (onProgressUpdate && status.durationMillis > 0) {
        onProgressUpdate(item, type, status.positionMillis, status.durationMillis);
      }
    }
  };

  useEffect(() => {
    hideOverlayLater();
    return () => {
      if (overlayTimeout.current) clearTimeout(overlayTimeout.current);
      if (progressInterval.current) clearInterval(progressInterval.current);
    };
  }, []);

  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => backHandler.remove();
  }, [onClose]);

  return (
    <Pressable style={styles.playerContainer} onPress={handleInteraction}>
      <StatusBar hidden />
      <Video
        ref={videoRef}
        source={{ uri: item.url }}
        style={StyleSheet.absoluteFill}
        resizeMode={ResizeMode.CONTAIN}
        shouldPlay
        useNativeControls={true}
        onPlaybackStatusUpdate={handlePlaybackStatus}
        progressUpdateIntervalMillis={5000}
      />
      {showOverlay && (
        <View style={styles.playerOverlay} pointerEvents="box-none">
          <TVButton
            style={styles.closeButton}
            focusedStyle={styles.closeButtonFocused}
            onPress={onClose}
            hasTVPreferredFocus
          >
            <X color="#fff" size={24} />
          </TVButton>
          <View style={styles.playerTitle}>
            <Text style={styles.playerTitleText}>{item.name || item.title}</Text>
            <Text style={styles.playerSubtitle}>{item.category}</Text>
          </View>
        </View>
      )}
    </Pressable>
  );
};

/* ============================================
   LIVE TV PLAYER (TiviMate-style)
   Full-screen player with slide-in channel list
   and EPG overlay, D-pad triggered
   ============================================ */

// Decode base64-encoded EPG title safely
const decodeEPGTitle = (raw) => {
  if (!raw) return '';
  try { return decodeURIComponent(escape(atob(raw))); } catch { return raw; }
};

const LiveTVPlayer = ({
  initialChannel,
  channels,
  epgData,
  onClose,
  onProgressUpdate,
  onRequestMoreEPG,
}) => {
  const [currentChannel, setCurrentChannel] = useState(initialChannel);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showChannelList, setShowChannelList] = useState(false);
  const [focusedChannelIndex, setFocusedChannelIndex] = useState(
    () => channels.findIndex(c => c.id === initialChannel.id)
  );
  const [epgNow, setEpgNow] = useState(null);
  const [epgNext, setEpgNext] = useState(null);
  const videoRef = useRef(null);
  const overlayTimeout = useRef(null);
  const channelListRef = useRef(null);
  const closeButtonRef = useRef(null);
  const firstChannelRef = useRef(null);

  // Category filter
  const categories = useMemo(() => {
    const cats = ['All', ...new Set(channels.map(c => c.category).filter(Boolean))];
    return cats;
  }, [channels]);
  const [activeCategory, setActiveCategory] = useState('All');

  const filteredChannels = useMemo(() => {
    if (activeCategory === 'All') return channels;
    return channels.filter(c => c.category === activeCategory);
  }, [channels, activeCategory]);

  // Update EPG when channel changes
  useEffect(() => {
    const epg = epgData?.[currentChannel.id] || [];
    const now = Date.now() / 1000;
    const current = epg.find(e => {
      const start = parseInt(e.start_timestamp || e.start);
      const end = parseInt(e.stop_timestamp || e.end);
      return start <= now && end > now;
    });
    const next = epg.find(e => {
      const start = parseInt(e.start_timestamp || e.start);
      return start > now;
    });
    setEpgNow(current || null);
    setEpgNext(next || null);
  }, [currentChannel, epgData]);

  // Sync focused index when category changes
  useEffect(() => {
    const idx = filteredChannels.findIndex(c => c.id === currentChannel.id);
    setFocusedChannelIndex(idx >= 0 ? idx : 0);
  }, [activeCategory]);

  const showOverlayBriefly = useCallback(() => {
    setShowOverlay(true);
    if (overlayTimeout.current) clearTimeout(overlayTimeout.current);
    overlayTimeout.current = setTimeout(() => {
      if (!showChannelList) setShowOverlay(false);
    }, 4000);
  }, [showChannelList]);

  useEffect(() => {
    showOverlayBriefly();
    return () => { if (overlayTimeout.current) clearTimeout(overlayTimeout.current); };
  }, [currentChannel]);

  // Stop hiding overlay while channel list is open
  useEffect(() => {
    if (showChannelList) {
      if (overlayTimeout.current) clearTimeout(overlayTimeout.current);
      setShowOverlay(true);
    } else {
      showOverlayBriefly();
    }
  }, [showChannelList]);

  const switchChannel = useCallback((ch) => {
    setCurrentChannel(ch);
    setShowChannelList(false);
    const idx = filteredChannels.findIndex(c => c.id === ch.id);
    setFocusedChannelIndex(idx);
  }, [filteredChannels]);

  const handlePlaybackStatus = useCallback((status) => {
    if (status.isLoaded) {
      if (onProgressUpdate && status.positionMillis && status.durationMillis) {
        onProgressUpdate(currentChannel, 'live', status.positionMillis, status.durationMillis);
      }
    }
  }, [currentChannel, onProgressUpdate]);

  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showChannelList) { setShowChannelList(false); return true; }
      onClose();
      return true;
    });
    return () => backHandler.remove();
  }, [showChannelList, onClose]);

  const nowTitle = epgNow ? decodeEPGTitle(epgNow.title) : (currentChannel.name || 'Live');
  const nextTitle = epgNext ? decodeEPGTitle(epgNext.title) : '';

  // Progress through current EPG program
  const epgProgress = useMemo(() => {
    if (!epgNow) return 0;
    const now = Date.now() / 1000;
    const start = parseInt(epgNow.start_timestamp || epgNow.start);
    const end = parseInt(epgNow.stop_timestamp || epgNow.end);
    if (!start || !end || end <= start) return 0;
    return Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100));
  }, [epgNow]);

  return (
    <View style={styles.playerContainer}>
      <StatusBar hidden />
      <Video
        ref={videoRef}
        source={{ uri: currentChannel.url }}
        style={StyleSheet.absoluteFill}
        resizeMode={ResizeMode.CONTAIN}
        shouldPlay
        onPlaybackStatusUpdate={handlePlaybackStatus}
        progressUpdateIntervalMillis={5000}
      />

      {/* Tap to show overlay */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => { setShowChannelList(false); showOverlayBriefly(); }}
      />

      {/* Top Bar Overlay */}
      {showOverlay && (
        <View style={styles.liveTVTopBar} pointerEvents="box-none">
          <View style={styles.liveTVTopLeft}>
            <TVButton
              ref={closeButtonRef}
              style={styles.liveCloseButton}
              focusedStyle={styles.liveCloseButtonFocused}
              onPress={onClose}
              hasTVPreferredFocus={!showChannelList}
            >
              <X color="#fff" size={22} />
            </TVButton>
          </View>

          <View style={styles.liveTVTopCenter}>
            {currentChannel.logo ? (
              <Image source={{ uri: currentChannel.logo }} style={styles.liveChannelLogoSmall} resizeMode="contain" />
            ) : (
              <View style={[styles.liveChannelLogoSmallPlaceholder, { backgroundColor: currentChannel.color }]}>
                <Tv color="#fff" size={18} />
              </View>
            )}
            <View>
              <Text style={styles.liveChannelNameTop}>{currentChannel.name}</Text>
              <Text style={styles.liveChannelCategory}>{currentChannel.category}</Text>
            </View>
          </View>

          <View style={styles.liveTVTopRight}>
            <TVButton
              style={styles.liveChannelListButton}
              focusedStyle={styles.liveChannelListButtonFocused}
              onPress={() => setShowChannelList(v => !v)}
            >
              <Tv color="#fff" size={18} />
              <Text style={styles.liveChannelListButtonText}>Channels</Text>
            </TVButton>
          </View>
        </View>
      )}

      {/* Bottom EPG Bar */}
      {showOverlay && (
        <View style={styles.liveEPGBar} pointerEvents="none">
          <LinearGradient
            colors={['transparent', 'rgba(0,0,0,0.95)']}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.liveEPGContent}>
            <View style={styles.liveEPGNow}>
              <View style={styles.liveEPGBadge}>
                <Text style={styles.liveEPGBadgeText}>NOW</Text>
              </View>
              <Text style={styles.liveEPGTitle} numberOfLines={1}>{nowTitle}</Text>
              {epgNow && (
                <View style={styles.liveEPGProgressBar}>
                  <View style={[styles.liveEPGProgress, { width: `${epgProgress}%` }]} />
                </View>
              )}
            </View>
            {nextTitle ? (
              <View style={styles.liveEPGNext}>
                <View style={[styles.liveEPGBadge, styles.liveEPGBadgeNext]}>
                  <Text style={styles.liveEPGBadgeText}>NEXT</Text>
                </View>
                <Text style={styles.liveEPGNextTitle} numberOfLines={1}>{nextTitle}</Text>
              </View>
            ) : null}
          </View>
        </View>
      )}

      {/* Channel List Panel (slides in from right) */}
      {showChannelList && (
        <View style={styles.channelListPanel} pointerEvents="box-none">
          <LinearGradient
            colors={['rgba(0,0,0,0.0)', 'rgba(10,10,15,0.97)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />

          {/* Category tabs */}
          <View style={styles.channelListCategories}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {categories.map(cat => (
                <TVButton
                  key={cat}
                  style={[styles.channelCatTab, activeCategory === cat && styles.channelCatTabActive]}
                  focusedStyle={styles.channelCatTabFocused}
                  onPress={() => setActiveCategory(cat)}
                >
                  <Text style={[styles.channelCatTabText, activeCategory === cat && styles.channelCatTabTextActive]}>
                    {cat}
                  </Text>
                </TVButton>
              ))}
            </ScrollView>
          </View>

          {/* Channel list */}
          <FlatList
            ref={channelListRef}
            data={filteredChannels}
            keyExtractor={(item) => String(item.id)}
            showsVerticalScrollIndicator={false}
            style={styles.channelListFlatList}
            getItemLayout={(_, index) => ({ length: 72, offset: 72 * index, index })}
            initialScrollIndex={Math.max(0, focusedChannelIndex - 3)}
            onScrollToIndexFailed={() => {}}
            renderItem={({ item, index }) => {
              const isActive = item.id === currentChannel.id;
              const epg = epgData?.[item.id] || [];
              const now = Date.now() / 1000;
              const prog = epg.find(e => {
                const s = parseInt(e.start_timestamp || e.start);
                const en = parseInt(e.stop_timestamp || e.end);
                return s <= now && en > now;
              });
              const progTitle = prog ? decodeEPGTitle(prog.title) : '';
              return (
                <TVButton
                  ref={index === focusedChannelIndex ? firstChannelRef : null}
                  hasTVPreferredFocus={showChannelList && index === focusedChannelIndex}
                  style={[styles.channelListItem, isActive && styles.channelListItemActive]}
                  focusedStyle={styles.channelListItemFocused}
                  onPress={() => switchChannel(item)}
                  onFocus={() => {
                    setFocusedChannelIndex(index);
                    channelListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.4 });
                  }}
                >
                  {item.logo ? (
                    <Image source={{ uri: item.logo }} style={styles.channelListLogo} resizeMode="contain" />
                  ) : (
                    <View style={[styles.channelListLogoPlaceholder, { backgroundColor: item.color }]}>
                      <Tv color="#fff" size={16} />
                    </View>
                  )}
                  <View style={styles.channelListInfo}>
                    <Text style={[styles.channelListName, isActive && styles.channelListNameActive]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {progTitle ? (
                      <Text style={styles.channelListEPG} numberOfLines={1}>{progTitle}</Text>
                    ) : null}
                  </View>
                  {isActive && <Play color="#6366f1" size={16} fill="#6366f1" />}
                </TVButton>
              );
            }}
          />
        </View>
      )}
    </View>
  );
};

/* ============================================
   EPG GRID (TiviMate-style timeline)
   Channels on left, time slots scrolling right
   ============================================ */

const EPG_CHANNEL_WIDTH = 180;
const EPG_SLOT_MINUTES = 30;
const EPG_SLOT_WIDTH = 200; // px per 30-min slot
const EPG_ROW_HEIGHT = 68;

const EPGGrid = ({ channels, epgData, loadingEPG, onPlayChannel }) => {
  const scrollViewRef = useRef(null);
  const channelScrollRef = useRef(null);
  const [focusedRow, setFocusedRow] = useState(0);

  // Build time slots: past 30 min to +3 hours from now
  const timeSlots = useMemo(() => {
    const now = new Date();
    // round down to nearest 30-min
    const start = new Date(now);
    start.setMinutes(now.getMinutes() < 30 ? 0 : 30, 0, 0);
    start.setTime(start.getTime() - 30 * 60 * 1000); // one slot back
    const slots = [];
    for (let i = 0; i < 10; i++) {
      const slot = new Date(start.getTime() + i * EPG_SLOT_MINUTES * 60 * 1000);
      slots.push(slot);
    }
    return slots;
  }, []);

  const nowX = useMemo(() => {
    const now = new Date();
    const startTime = timeSlots[0]?.getTime() || 0;
    const diffMs = now.getTime() - startTime;
    return (diffMs / (EPG_SLOT_MINUTES * 60 * 1000)) * EPG_SLOT_WIDTH;
  }, [timeSlots]);

  const getPrograms = useCallback((channelId) => {
    const epg = epgData?.[channelId] || [];
    if (epg.length === 0) return [];

    const startTime = timeSlots[0]?.getTime() / 1000 || 0;
    const endTime = (timeSlots[timeSlots.length - 1]?.getTime() + EPG_SLOT_MINUTES * 60 * 1000) / 1000;

    return epg
      .filter(e => {
        const s = parseInt(e.start_timestamp || e.start);
        const en = parseInt(e.stop_timestamp || e.end);
        return en > startTime && s < endTime;
      })
      .map(e => {
        const s = parseInt(e.start_timestamp || e.start) * 1000;
        const en = parseInt(e.stop_timestamp || e.end) * 1000;
        const slotStart = timeSlots[0]?.getTime() || 0;
        const leftPx = Math.max(0, ((s - slotStart) / (EPG_SLOT_MINUTES * 60 * 1000)) * EPG_SLOT_WIDTH);
        const widthPx = Math.max(60, ((en - s) / (EPG_SLOT_MINUTES * 60 * 1000)) * EPG_SLOT_WIDTH);
        return {
          title: decodeEPGTitle(e.title),
          start: s,
          end: en,
          left: leftPx,
          width: widthPx,
          isNow: Date.now() >= s && Date.now() < en,
        };
      });
  }, [epgData, timeSlots]);

  const displayedChannels = channels.slice(0, 50);
  const totalWidth = timeSlots.length * EPG_SLOT_WIDTH;

  // Sync vertical scroll between channel column and program rows
  const handleProgramScroll = useCallback((e) => {
    const y = e.nativeEvent.contentOffset.y;
    channelScrollRef.current?.scrollTo({ y, animated: false });
  }, []);

  return (
    <View style={styles.epgGrid}>
      {loadingEPG && (
        <View style={styles.epgGridLoadingBar}>
          <ActivityIndicator size="small" color="#6366f1" />
          <Text style={styles.epgGridLoadingText}>Loading program guide...</Text>
        </View>
      )}

      {/* Header row: time slots */}
      <View style={styles.epgHeaderRow}>
        <View style={styles.epgChannelColHeader}>
          <Text style={styles.epgChannelColHeaderText}>Channel</Text>
        </View>
        <ScrollView
          horizontal
          scrollEnabled={false}
          ref={scrollViewRef}
          showsHorizontalScrollIndicator={false}
          style={{ flex: 1 }}
        >
          <View style={{ flexDirection: 'row', width: totalWidth }}>
            {timeSlots.map((slot, i) => (
              <View key={i} style={styles.epgTimeSlot}>
                <Text style={styles.epgTimeText}>
                  {slot.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>
            ))}
            {/* Now indicator line in header */}
            <View style={[styles.epgNowLineHeader, { left: nowX }]} />
          </View>
        </ScrollView>
      </View>

      {/* Body: channels + programs */}
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {/* Channel column */}
        <ScrollView
          ref={channelScrollRef}
          scrollEnabled={false}
          showsVerticalScrollIndicator={false}
          style={styles.epgChannelCol}
        >
          {displayedChannels.map((ch, idx) => (
            <TVButton
              key={ch.id}
              style={[styles.epgChannelRow, focusedRow === idx && styles.epgChannelRowFocused]}
              focusedStyle={styles.epgChannelRowFocused}
              onPress={() => onPlayChannel(ch)}
              onFocus={() => setFocusedRow(idx)}
            >
              {ch.logo ? (
                <Image source={{ uri: ch.logo }} style={styles.epgChannelLogo} resizeMode="contain" />
              ) : (
                <View style={[styles.epgChannelLogoPlaceholder, { backgroundColor: ch.color }]}>
                  <Tv color="#fff" size={14} />
                </View>
              )}
              <Text style={styles.epgChannelName} numberOfLines={2}>{ch.name}</Text>
            </TVButton>
          ))}
        </ScrollView>

        {/* Programs area: horizontal + vertical scroll */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          onScroll={(e) => {
            // Mirror horizontal scroll to header
            scrollViewRef.current?.scrollTo({ x: e.nativeEvent.contentOffset.x, animated: false });
          }}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            onScroll={handleProgramScroll}
            scrollEventThrottle={16}
            style={{ flex: 1 }}
          >
            <View style={{ width: totalWidth }}>
              {/* Now line */}
              <View style={[styles.epgNowLine, { left: nowX, height: displayedChannels.length * EPG_ROW_HEIGHT }]} />

              {displayedChannels.map((ch, rowIdx) => {
                const programs = getPrograms(ch.id);
                return (
                  <View key={ch.id} style={[styles.epgProgramRow, focusedRow === rowIdx && styles.epgProgramRowFocused]}>
                    {programs.length > 0 ? programs.map((prog, pIdx) => (
                      <TVButton
                        key={pIdx}
                        style={[
                          styles.epgProgramBlock,
                          { left: prog.left, width: prog.width - 4 },
                          prog.isNow && styles.epgProgramBlockNow,
                        ]}
                        focusedStyle={styles.epgProgramBlockFocused}
                        onPress={() => onPlayChannel(ch)}
                        onFocus={() => setFocusedRow(rowIdx)}
                      >
                        <Text style={[styles.epgProgramTitle, prog.isNow && styles.epgProgramTitleNow]} numberOfLines={2}>
                          {prog.title}
                        </Text>
                        <Text style={styles.epgProgramTime}>
                          {new Date(prog.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {' – '}
                          {new Date(prog.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Text>
                      </TVButton>
                    )) : (
                      <View style={[styles.epgProgramBlock, styles.epgProgramBlockEmpty, { width: totalWidth - 8 }]}>
                        <Text style={styles.epgProgramEmptyText}>No guide data</Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </ScrollView>
      </View>
    </View>
  );
};

/* ============================================
   FETCH SERIES INFO (SEASONS & EPISODES)
   ============================================ */

const fetchSeriesInfo = async (serverUrl, username, password, seriesId) => {
  const url = `${serverUrl}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_series_info&series_id=${seriesId}`;
  console.log('Fetching series info:', url);
  
  const response = await fetch(url);
  const text = await response.text();
  
  if (text.trim().startsWith('<')) {
    throw new Error('Server returned HTML instead of JSON');
  }
  
  const data = JSON.parse(text);
  return data;
};

/* ============================================
   SERIES DETAIL VIEW
   ============================================ */

const SeriesDetail = ({ series, serverUrl, username, password, onPlay, onClose }) => {
  const [loading, setLoading] = useState(true);
  const [seriesInfo, setSeriesInfo] = useState(null);
  const [selectedSeason, setSelectedSeason] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadSeriesInfo();
  }, [series.id]);

  const loadSeriesInfo = async () => {
    setLoading(true);
    setError(null);
    try {
      const info = await fetchSeriesInfo(serverUrl, username, password, series.id);
      setSeriesInfo(info);
      // Auto-select first season
      const seasons = Object.keys(info.episodes || {});
      if (seasons.length > 0) {
        setSelectedSeason(seasons[0]);
      }
    } catch (err) {
      console.error('Failed to load series info:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const seasons = seriesInfo ? Object.keys(seriesInfo.episodes || {}) : [];
  const episodes = selectedSeason && seriesInfo?.episodes?.[selectedSeason] || [];

  // Build episode URL
  const getEpisodeUrl = (episode) => {
    const ext = episode.container_extension || 'mp4';
    return `${serverUrl}/series/${username}/${password}/${episode.id}.${ext}`;
  };

  return (
    <View style={styles.seriesDetailContainer}>
      <LinearGradient colors={['#0a0a0b', '#12121a']} style={StyleSheet.absoluteFill} />
      
      {/* Header */}
      <View style={styles.seriesDetailHeader}>
        <TVButton
          style={styles.backButton}
          focusedStyle={styles.backButtonFocused}
          onPress={onClose}
          hasTVPreferredFocus
        >
          <X color="#fff" size={24} />
          <Text style={styles.backButtonText}>Back</Text>
        </TVButton>
      </View>

      {loading ? (
        <View style={styles.seriesLoading}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.loadingText}>Loading series info...</Text>
        </View>
      ) : error ? (
        <View style={styles.seriesError}>
          <Text style={styles.errorText}>{error}</Text>
          <TVButton style={styles.retryButton} focusedStyle={styles.retryButtonFocused} onPress={loadSeriesInfo}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </TVButton>
        </View>
      ) : (
        <View style={styles.seriesContent}>
          {/* Series Info */}
          <View style={styles.seriesInfoPanel}>
            {series.image && (
              <Image source={{ uri: series.image }} style={styles.seriesPoster} />
            )}
            <View style={styles.seriesMetadata}>
              <Text style={styles.seriesTitle}>{series.title}</Text>
              <Text style={styles.seriesCategory}>{series.category}</Text>
              {seriesInfo?.info?.plot && (
                <Text style={styles.seriesPlot} numberOfLines={4}>{seriesInfo.info.plot}</Text>
              )}
              <Text style={styles.seriesSeasonCount}>{seasons.length} Season{seasons.length !== 1 ? 's' : ''}</Text>
            </View>
          </View>

          {/* Seasons */}
          <View style={styles.seasonsContainer}>
            <Text style={styles.sectionTitle}>Seasons</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.seasonsList}>
              {seasons.map((season) => (
                <TVButton
                  key={season}
                  style={[styles.seasonButton, selectedSeason === season && styles.seasonButtonActive]}
                  focusedStyle={styles.seasonButtonFocused}
                  onPress={() => setSelectedSeason(season)}
                >
                  <Text style={[styles.seasonButtonText, selectedSeason === season && styles.seasonButtonTextActive]}>
                    Season {season}
                  </Text>
                </TVButton>
              ))}
            </ScrollView>
          </View>

          {/* Episodes */}
          <View style={styles.episodesContainer}>
            <Text style={styles.sectionTitle}>Episodes</Text>
            <FlatList
              data={episodes}
              keyExtractor={(item) => String(item.id)}
              numColumns={2}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.episodesList}
              renderItem={({ item: episode }) => (
                <TVButton
                  style={styles.episodeCard}
                  focusedStyle={styles.episodeCardFocused}
                  onPress={() => onPlay({
                    id: episode.id,
                    title: episode.title || `Episode ${episode.episode_num}`,
                    name: `${series.title} - S${selectedSeason}E${episode.episode_num}`,
                    url: getEpisodeUrl(episode),
                    category: series.category,
                  })}
                >
                  <View style={styles.episodeThumbnail}>
                    {episode.info?.movie_image ? (
                      <Image source={{ uri: episode.info.movie_image }} style={styles.episodeImage} />
                    ) : (
                      <View style={styles.episodeImagePlaceholder}>
                        <Play color="#666" size={32} />
                      </View>
                    )}
                    <View style={styles.episodeNumber}>
                      <Text style={styles.episodeNumberText}>E{episode.episode_num}</Text>
                    </View>
                  </View>
                  <Text style={styles.episodeTitle} numberOfLines={2}>
                    {episode.title || `Episode ${episode.episode_num}`}
                  </Text>
                  {episode.info?.duration && (
                    <Text style={styles.episodeDuration}>{episode.info.duration}</Text>
                  )}
                </TVButton>
              )}
            />
          </View>
        </View>
      )}
    </View>
  );
};

/* ============================================
   MAIN TV APP
   ============================================ */

const MainApp = ({ content, onLogout }) => {
  const [activeTab, setActiveTab] = useState('home');
  const [playing, setPlaying] = useState(null);
  const [playingType, setPlayingType] = useState(null);
  const [selectedSeries, setSelectedSeries] = useState(null);
  const [watchHistory, setWatchHistory] = useState([]);
  const [favorites, setFavorites] = useState({ channels: [], movies: [], series: [] });
  const [epgData, setEpgData] = useState({});
  const [loadingEPG, setLoadingEPG] = useState(false);
  const [trendingData, setTrendingData] = useState(null);
  const [loadingTrending, setLoadingTrending] = useState(true);
  const { width, height } = useWindowDimensions();

  // Refs for sidebar-content focus navigation
  const sidebarHomeRef = useRef(null);
  const sidebarLiveRef = useRef(null);
  const sidebarMoviesRef = useRef(null);
  const sidebarSeriesRef = useRef(null);
  const sidebarGuideRef = useRef(null);
  const contentFirstRef = useRef(null);

  // Load watch history, favorites, and trending data on mount
  useEffect(() => {
    loadWatchHistory().then(setWatchHistory);
    loadFavorites().then(setFavorites);
  }, []);

  // Load trending data after content is loaded (need library to match against)
  useEffect(() => {
    if (content?.movies?.length > 0 || content?.series?.length > 0) {
      setLoadingTrending(true);
      fetchAndMatchTrendingData(
        content.movies || [],
        content.series || [],
        content.channels || [],
        epgData
      )
        .then(data => {
          setTrendingData(data);
          setLoadingTrending(false);
          
          // Initialize Android TV home screen integration
          const trendingForHome = [
            ...(data.trendingMovies || []),
            ...(data.trendingSeries || []),
          ].slice(0, 10);
          initializeHomeScreenIntegration(trendingForHome, watchHistory);
        })
        .catch((e) => {
          console.log('Trending data fetch error:', e);
          setLoadingTrending(false);
        });
    }
  }, [content?.movies?.length, content?.series?.length]);

  // Handle deep links from Android TV home screen recommendations
  useEffect(() => {
    const handleDeepLink = (event) => {
      const url = event.url || event;
      console.log('Deep link received:', url);
      
      // Parse streamos://play/{type}/{id} format
      const match = url.match(/streamos:\/\/play\/(\w+)\/(\d+)/);
      if (match) {
        const [, type, id] = match;
        console.log('Playing from deep link:', type, id);
        
        if (type === 'movie') {
          const movie = movies.find(m => String(m.id) === id);
          if (movie) {
            setPlaying(movie);
            setPlayingType('movie');
          }
        } else if (type === 'series') {
          const seriesItem = series.find(s => String(s.id) === id);
          if (seriesItem) {
            setSelectedSeries(seriesItem);
          }
        } else if (type === 'live') {
          const channel = channels.find(c => String(c.id) === id);
          if (channel) {
            setPlaying(channel);
            setPlayingType('live');
          }
        }
      }
    };
    
    // Handle initial URL (app launched via deep link)
    Linking.getInitialURL().then(url => {
      if (url) handleDeepLink(url);
    });
    
    // Handle URL while app is running
    const subscription = Linking.addEventListener('url', handleDeepLink);
    
    return () => subscription?.remove();
  }, [movies, series, channels]);

  // Load EPG when switching to guide tab
  useEffect(() => {
    if (activeTab === 'guide' && Object.keys(epgData).length === 0 && !loadingEPG && content?.channels?.length > 0) {
      setLoadingEPG(true);
      fetchAllEPG(content.serverUrl, content.username, content.password, content.channels)
        .then(data => {
          setEpgData(data);
          setLoadingEPG(false);
        })
        .catch(() => setLoadingEPG(false));
    }
  }, [activeTab, content]);

  // Handle progress updates from video player
  const handleProgressUpdate = async (item, type, position, duration) => {
    const updated = await updateWatchProgress(item, type, position, duration);
    setWatchHistory(updated);
    
    // Update Watch Next on Android TV home screen
    if (position > 0 && duration > 0) {
      addToWatchNext({
        id: String(item.id || item.stream_id || item.series_id),
        title: item.title || item.name,
        type: type,
        image: item.image || item.cover || item.stream_icon,
        progress: Math.floor(position * 1000), // Convert to ms
        duration: Math.floor(duration * 1000), // Convert to ms
      });
    }
  };

  // Handle favorite toggle
  const handleToggleFavorite = async (item, type) => {
    const updated = await toggleFavorite(item, type);
    setFavorites(updated);
  };

  // Check if item is favorited
  const isFavorited = (item, type) => {
    const key = type === 'live' ? 'channels' : type === 'movie' ? 'movies' : 'series';
    return favorites[key].some(f => f.id === item.id);
  };

  const channels = content?.channels || [];
  const movies = content?.movies || [];
  const series = content?.series || [];

  // Group by category
  const groupByCategory = (items, nameKey = 'name') => {
    const groups = {};
    items.forEach(item => {
      const cat = item.category || 'Other';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    });
    return Object.entries(groups); // All categories
  };

  // Curated sections - Netflix/Prime style
  const getTopRated = (items, limit = 20) => 
    [...items].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, limit);
  
  const getNewReleases = (items, limit = 20) => 
    [...items].sort((a, b) => {
      const yearA = parseInt(a.year || a.releaseDate?.substring(0, 4) || '0');
      const yearB = parseInt(b.year || b.releaseDate?.substring(0, 4) || '0');
      return yearB - yearA;
    }).slice(0, limit);
  
  const getRecentlyAdded = (items, limit = 20) => 
    [...items].sort((a, b) => (parseInt(b.added) || 0) - (parseInt(a.added) || 0)).slice(0, limit);
  
  const getTrending = (items, limit = 20) => {
    // Simulate trending by mixing recent + rated
    const recent = getRecentlyAdded(items, 40);
    return recent.sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, limit);
  };

  // Featured item for hero banner (highest rated recent item)
  const featuredMovie = movies.length > 0 ? getTopRated(getNewReleases(movies, 50), 1)[0] : null;
  const featuredSeries = series.length > 0 ? getTopRated(getNewReleases(series, 50), 1)[0] : null;

  // Curated rows
  const topSeries = getTopRated(series);
  const trendingSeries = getTrending(series);
  const newSeries = getNewReleases(series);
  const popularMovies = getTopRated(movies);
  const newMovies = getNewReleases(movies);
  const recentlyAddedMovies = getRecentlyAdded(movies);
  const trendingMovies = getTrending(movies);

  const channelGroups = groupByCategory(channels);
  const movieGroups = groupByCategory(movies, 'title');
  const seriesGroups = groupByCategory(series, 'title');

  // Handle back button
  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (playing) {
        setPlaying(null);
        setPlayingType(null);
        return true;
      }
      if (selectedSeries) {
        setSelectedSeries(null);
        return true;
      }
      return false;
    });
    return () => backHandler.remove();
  }, [playing, selectedSeries]);

  if (playing && playingType === 'live') {
    return (
      <LiveTVPlayer
        initialChannel={playing}
        channels={channels}
        epgData={epgData}
        onClose={() => { setPlaying(null); setPlayingType(null); }}
        onProgressUpdate={handleProgressUpdate}
      />
    );
  }

  if (playing) {
    return (
      <VideoPlayer
        item={playing}
        type={playingType}
        onClose={() => { setPlaying(null); setPlayingType(null); }}
        onProgressUpdate={handleProgressUpdate}
      />
    );
  }

  if (selectedSeries) {
    return (
      <SeriesDetail
        series={selectedSeries}
        serverUrl={content.serverUrl}
        username={content.username}
        password={content.password}
        onPlay={(episode) => {
          setPlaying(episode);
          setPlayingType('series');
        }}
        onClose={() => setSelectedSeries(null)}
      />
    );
  }

  // Channel Row Item - memoized with focus callback for scroll-to-focused
  const ChannelItem = React.memo(({ item, index, onFocus }) => (
    <TVButton
      style={styles.channelItem}
      focusedStyle={styles.channelItemFocused}
      onPress={() => { setPlaying(item); setPlayingType('live'); }}
      onFocus={onFocus}
      scaleOnFocus={1.08}
    >
      {(focused) => (
        <>
          <Pressable
            style={styles.favoriteButton}
            onPress={(e) => { e.stopPropagation(); handleToggleFavorite(item, 'live'); }}
          >
            <Heart 
              color={isFavorited(item, 'live') ? '#ef4444' : '#666'} 
              size={18} 
              fill={isFavorited(item, 'live') ? '#ef4444' : 'transparent'}
            />
          </Pressable>
          {item.logo ? (
            <Image source={{ uri: item.logo }} style={styles.channelLogo} resizeMode="contain" />
          ) : (
            <View style={[styles.channelLogoPlaceholder, { backgroundColor: item.color }]}>
              <Tv color="#fff" size={28} />
            </View>
          )}
          <Text style={[styles.channelName, focused && styles.channelNameFocused]} numberOfLines={2}>
            {item.name}
          </Text>
          {focused && (
            <View style={styles.focusIndicator}>
              <Play color="#fff" size={16} fill="#fff" />
            </View>
          )}
        </>
      )}
    </TVButton>
  ));

  // Movie/Series Card - memoized with focus callback for scroll-to-focused
  const MediaCard = React.memo(({ item, type, badge, onFocus }) => (
    <TVButton
      style={styles.mediaCard}
      focusedStyle={styles.mediaCardFocused}
      onPress={() => { 
        if (type === 'series') {
          setSelectedSeries(item);
        } else {
          setPlaying(item); 
          setPlayingType(type); 
        }
      }}
      onFocus={onFocus}
      scaleOnFocus={1.08}
    >
      {(focused) => (
        <>
          <Pressable
            style={styles.favoriteButtonMedia}
            onPress={(e) => { e.stopPropagation(); handleToggleFavorite(item, type); }}
          >
            <Heart 
              color={isFavorited(item, type) ? '#ef4444' : '#fff'} 
              size={18} 
              fill={isFavorited(item, type) ? '#ef4444' : 'transparent'}
            />
          </Pressable>
          {badge && (
            <View style={styles.trendingRankBadge}>
              <Text style={styles.trendingRankText}>{badge}</Text>
            </View>
          )}
          {item.image || item.externalImage ? (
            <Image 
              source={{ uri: item.image || item.externalImage }} 
              style={styles.mediaImage}
            />
          ) : (
            <View style={styles.mediaImagePlaceholder}>
              {type === 'movie' ? <Film color="#444" size={40} /> : <Layers color="#444" size={40} />}
            </View>
          )}
          <View style={styles.mediaInfo}>
            <Text style={[styles.mediaTitle, focused && styles.mediaTitleFocused]} numberOfLines={1}>
              {item.title || item.name}
            </Text>
            <Text style={styles.mediaYear}>{item.year || item.category}</Text>
          </View>
          {focused && (
            <View style={styles.mediaFocusOverlay}>
              <Play color="#fff" size={32} fill="#fff" />
            </View>
          )}
        </>
      )}
    </TVButton>
  ));

  // Category Row with enhanced TV navigation
  const CategoryRow = React.memo(({ title, data, type }) => {
    const flatListRef = useRef(null);
    const itemWidth = type === 'channel' ? 140 : 160;
    
    const handleItemFocus = useCallback((index) => {
      if (flatListRef.current && index >= 0) {
        flatListRef.current.scrollToIndex({
          index,
          animated: true,
          viewPosition: 0.3,
        });
      }
    }, []);

    const getItemLayout = useCallback((_, index) => ({
      length: itemWidth + 12,
      offset: (itemWidth + 12) * index,
      index,
    }), [itemWidth]);

    if (!data || data.length === 0) return null;

    return (
      <View style={styles.categoryRow}>
        <View style={styles.categoryHeader}>
          <Text style={styles.categoryTitle}>{title}</Text>
          <Text style={styles.categoryCount}>{data.length}</Text>
        </View>
        <TVFocusGuideView style={styles.rowFocusGuide} autoFocus>
          <FlatList
            ref={flatListRef}
            horizontal
            data={data}
            keyExtractor={(item) => String(item.id)}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.rowContent}
            removeClippedSubviews={true}
            maxToRenderPerBatch={8}
            windowSize={5}
            initialNumToRender={6}
            getItemLayout={getItemLayout}
            onScrollToIndexFailed={(info) => {
              setTimeout(() => {
                flatListRef.current?.scrollToIndex({ index: Math.min(info.index, data.length - 1), animated: true });
              }, 100);
            }}
            renderItem={({ item, index }) => (
              type === 'channel' 
                ? <ChannelItem item={item} index={index} onFocus={() => handleItemFocus(index)} />
                : <MediaCard item={item} type={type} onFocus={() => handleItemFocus(index)} />
            )}
          />
        </TVFocusGuideView>
      </View>
    );
  });

  return (
    <View style={styles.container}>
      <StatusBar hidden />
      <LinearGradient colors={['#0a0a0b', '#12121a']} style={StyleSheet.absoluteFill} />

      {/* Sidebar with proper focus guide */}
      <View style={styles.sidebar}>
        <Text style={styles.sidebarLogo}>StreamOS</Text>
        
        <View style={styles.sidebarNav}>
          <TVButton
            ref={sidebarHomeRef}
            style={[styles.navItem, activeTab === 'home' && styles.navItemActive]}
            focusedStyle={styles.navItemFocused}
            onPress={() => setActiveTab('home')}
            hasTVPreferredFocus={activeTab === 'home'}
            nextFocusRight={findNodeHandle(contentFirstRef.current)}
            scaleOnFocus={1.02}
          >
            {(focused) => (
              <>
                <Home color={focused || activeTab === 'home' ? '#fff' : '#888'} size={24} />
                <Text style={[styles.navText, (focused || activeTab === 'home') && styles.navTextActive]}>Home</Text>
              </>
            )}
          </TVButton>

          <TVButton
            ref={sidebarLiveRef}
            style={[styles.navItem, activeTab === 'live' && styles.navItemActive]}
            focusedStyle={styles.navItemFocused}
            onPress={() => setActiveTab('live')}
            nextFocusRight={findNodeHandle(contentFirstRef.current)}
            scaleOnFocus={1.02}
          >
            {(focused) => (
              <>
                <Tv color={focused || activeTab === 'live' ? '#fff' : '#888'} size={24} />
                <Text style={[styles.navText, (focused || activeTab === 'live') && styles.navTextActive]}>Live TV</Text>
                <Text style={styles.navCount}>{channels.length}</Text>
              </>
            )}
          </TVButton>

          <TVButton
            ref={sidebarMoviesRef}
            style={[styles.navItem, activeTab === 'movies' && styles.navItemActive]}
            focusedStyle={styles.navItemFocused}
            onPress={() => setActiveTab('movies')}
            nextFocusRight={findNodeHandle(contentFirstRef.current)}
            scaleOnFocus={1.02}
          >
            {(focused) => (
              <>
                <Film color={focused || activeTab === 'movies' ? '#fff' : '#888'} size={24} />
                <Text style={[styles.navText, (focused || activeTab === 'movies') && styles.navTextActive]}>Movies</Text>
                <Text style={styles.navCount}>{movies.length}</Text>
              </>
            )}
          </TVButton>

          <TVButton
            ref={sidebarSeriesRef}
            style={[styles.navItem, activeTab === 'series' && styles.navItemActive]}
            focusedStyle={styles.navItemFocused}
            onPress={() => setActiveTab('series')}
            nextFocusRight={findNodeHandle(contentFirstRef.current)}
            scaleOnFocus={1.02}
          >
            {(focused) => (
              <>
                <Layers color={focused || activeTab === 'series' ? '#fff' : '#888'} size={24} />
                <Text style={[styles.navText, (focused || activeTab === 'series') && styles.navTextActive]}>Series</Text>
                <Text style={styles.navCount}>{series.length}</Text>
              </>
            )}
          </TVButton>

          <TVButton
            ref={sidebarGuideRef}
            style={[styles.navItem, activeTab === 'guide' && styles.navItemActive]}
            focusedStyle={styles.navItemFocused}
            onPress={() => setActiveTab('guide')}
            nextFocusRight={findNodeHandle(contentFirstRef.current)}
            scaleOnFocus={1.02}
          >
            {(focused) => (
              <>
                <Calendar color={focused || activeTab === 'guide' ? '#fff' : '#888'} size={24} />
                <Text style={[styles.navText, (focused || activeTab === 'guide') && styles.navTextActive]}>Guide</Text>
              </>
            )}
          </TVButton>
        </View>

        <TVButton
          style={styles.logoutButton}
          focusedStyle={styles.logoutButtonFocused}
          onPress={onLogout}
          scaleOnFocus={1.02}
        >
          <Text style={styles.logoutText}>Logout</Text>
        </TVButton>
      </View>

      {/* Main Content */}
      <View style={styles.mainContent}>
        <ScrollView style={[styles.mainScrollView, activeTab === 'guide' && { display: 'none' }]} showsVerticalScrollIndicator={false}>
        {activeTab === 'home' && (
          <>
            {/* Hero Banner */}
            {featuredMovie && (
              <TVButton
                ref={contentFirstRef}
                style={styles.heroBanner}
                focusedStyle={styles.heroBannerFocused}
                onPress={() => { setPlaying(featuredMovie); setPlayingType('movie'); }}
                nextFocusLeft={findNodeHandle(sidebarHomeRef.current)}
              >
                <Image 
                  source={{ uri: featuredMovie.image }} 
                  style={styles.heroImage}
                  blurRadius={2}
                />
                <LinearGradient 
                  colors={['transparent', 'rgba(0,0,0,0.8)', '#0a0a0b']} 
                  style={styles.heroGradient} 
                />
                <View style={styles.heroContent}>
                  <View style={styles.heroBadge}>
                    <Star color="#fbbf24" size={14} fill="#fbbf24" />
                    <Text style={styles.heroBadgeText}>Featured</Text>
                  </View>
                  <Text style={styles.heroTitle}>{featuredMovie.title}</Text>
                  <View style={styles.heroMeta}>
                    {featuredMovie.year && <Text style={styles.heroYear}>{featuredMovie.year}</Text>}
                    <Text style={styles.heroCategory}>{featuredMovie.category}</Text>
                  </View>
                  <View style={styles.heroActions}>
                    <View style={styles.heroPlayButton}>
                      <Play color="#000" size={20} fill="#000" />
                      <Text style={styles.heroPlayText}>Play Now</Text>
                    </View>
                  </View>
                </View>
              </TVButton>
            )}

            {/* Continue Watching */}
            {watchHistory.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Clock color="#f97316" size={20} />
                  <Text style={styles.categoryTitle}>Continue Watching</Text>
                </View>
                <FlatList
                  horizontal
                  data={watchHistory.slice(0, 10)}
                  keyExtractor={(item) => `continue-${item.id}-${item.type}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => (
                    <TVButton
                      style={styles.continueCard}
                      focusedStyle={styles.continueCardFocused}
                      onPress={() => { setPlaying(item); setPlayingType(item.type); }}
                    >
                      {item.image ? (
                        <Image source={{ uri: item.image }} style={styles.continueImage} />
                      ) : (
                        <View style={styles.continueImagePlaceholder}>
                          <Play color="#666" size={32} />
                        </View>
                      )}
                      <View style={styles.progressBarContainer}>
                        <View style={[styles.progressBar, { width: `${item.progress}%` }]} />
                      </View>
                      <View style={styles.continueInfo}>
                        <Text style={styles.continueTitle} numberOfLines={1}>{item.title}</Text>
                        <Text style={styles.continueProgress}>{Math.round(item.progress)}% watched</Text>
                      </View>
                    </TVButton>
                  )}
                />
              </View>
            )}

            {/* Trending Now */}
            {trendingMovies.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <TrendingUp color="#ef4444" size={20} />
                  <Text style={styles.categoryTitle}>Trending Now</Text>
                </View>
                <FlatList
                  horizontal
                  data={trendingMovies}
                  keyExtractor={(item) => `trending-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => <MediaCard item={item} type="movie" />}
                />
              </View>
            )}

            {/* Top Series */}
            {topSeries.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Star color="#fbbf24" size={20} />
                  <Text style={styles.categoryTitle}>Top Series</Text>
                </View>
                <FlatList
                  horizontal
                  data={topSeries}
                  keyExtractor={(item) => `top-series-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => <MediaCard item={item} type="series" />}
                />
              </View>
            )}

            {/* New Releases - Movies */}
            {newMovies.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Sparkles color="#a855f7" size={20} />
                  <Text style={styles.categoryTitle}>New Releases</Text>
                </View>
                <FlatList
                  horizontal
                  data={newMovies}
                  keyExtractor={(item) => `new-movie-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => <MediaCard item={item} type="movie" />}
                />
              </View>
            )}

            {/* Popular Movies */}
            {popularMovies.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Film color="#3b82f6" size={20} />
                  <Text style={styles.categoryTitle}>Popular Movies</Text>
                </View>
                <FlatList
                  horizontal
                  data={popularMovies}
                  keyExtractor={(item) => `popular-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => <MediaCard item={item} type="movie" />}
                />
              </View>
            )}

            {/* New Series */}
            {newSeries.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Sparkles color="#10b981" size={20} />
                  <Text style={styles.categoryTitle}>New Series</Text>
                </View>
                <FlatList
                  horizontal
                  data={newSeries}
                  keyExtractor={(item) => `new-series-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => <MediaCard item={item} type="series" />}
                />
              </View>
            )}

            {/* Trending Series */}
            {trendingSeries.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Layers color="#ec4899" size={20} />
                  <Text style={styles.categoryTitle}>Binge-Worthy Series</Text>
                </View>
                <FlatList
                  horizontal
                  data={trendingSeries}
                  keyExtractor={(item) => `trending-series-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => <MediaCard item={item} type="series" />}
                />
              </View>
            )}

            {/* Recently Added */}
            {recentlyAddedMovies.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Calendar color="#6366f1" size={20} />
                  <Text style={styles.categoryTitle}>Recently Added</Text>
                </View>
                <FlatList
                  horizontal
                  data={recentlyAddedMovies}
                  keyExtractor={(item) => `recent-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => <MediaCard item={item} type="movie" />}
                />
              </View>
            )}

            {/* ========== LIBRARY-MATCHED TRENDING SECTIONS ========== */}
            
            {/* Trending Movies (matched to library - playable!) */}
            {trendingData?.trendingMovies?.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Flame color="#f97316" size={20} />
                  <Text style={styles.categoryTitle}>🔥 Trending Movies in Your Library</Text>
                </View>
                <FlatList
                  horizontal
                  data={trendingData.trendingMovies}
                  keyExtractor={(item) => `trending-movie-${item.stream_id || item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => (
                    <MediaCard 
                      item={item} 
                      type="movie" 
                      badge={item.trendingBadge || `#${item.trendingRank}`}
                    />
                  )}
                />
              </View>
            )}

            {/* Trending Series (matched to library - playable!) */}
            {trendingData?.trendingSeries?.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <TrendingUp color="#8b5cf6" size={20} />
                  <Text style={styles.categoryTitle}>📺 Trending Series in Your Library</Text>
                </View>
                <FlatList
                  horizontal
                  data={trendingData.trendingSeries}
                  keyExtractor={(item) => `trending-series-${item.series_id || item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => (
                    <MediaCard 
                      item={item} 
                      type="series" 
                      badge={item.trendingBadge || `#${item.trendingRank}`}
                    />
                  )}
                />
              </View>
            )}

            {/* Live Sports with Channel Matches */}
            {trendingData?.sportsEvents?.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Trophy color="#22c55e" size={20} />
                  <Text style={styles.categoryTitle}>⚽ Live Sports - Watch Now</Text>
                </View>
                <FlatList
                  horizontal
                  data={trendingData.sportsEvents}
                  keyExtractor={(item) => `sport-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => (
                    <TVButton
                      onPress={() => {
                        if (item.bestChannel) {
                          setPlaying(item.bestChannel);
                          setPlayingType('live');
                        }
                      }}
                    >
                      <View style={[styles.eventCard, item.bestChannel && styles.eventCardPlayable]}>
                        {item.thumbnail ? (
                          <Image source={{ uri: item.thumbnail }} style={styles.eventImage} />
                        ) : (
                          <View style={styles.eventImagePlaceholder}>
                            <Trophy color="#22c55e" size={32} />
                          </View>
                        )}
                        <View style={[styles.eventBadge, styles.eventBadgeLive]}>
                          <Text style={styles.eventBadgeText}>
                            {item.time || 'LIVE'}
                          </Text>
                        </View>
                        <View style={styles.eventInfo}>
                          <Text style={styles.eventTitle} numberOfLines={2}>{item.title}</Text>
                          <View style={styles.eventMeta}>
                            <Text style={styles.eventSport}>{item.sport}</Text>
                            {item.league && <Text style={styles.eventLeague}>{item.league}</Text>}
                          </View>
                          {item.bestChannel && (
                            <View style={styles.eventChannelMatch}>
                              <Tv color="#22c55e" size={12} />
                              <Text style={styles.eventChannelName} numberOfLines={1}>
                                {item.bestChannel.name}
                              </Text>
                            </View>
                          )}
                          {!item.bestChannel && (
                            <Text style={styles.eventNoChannel}>No channel found</Text>
                          )}
                        </View>
                      </View>
                    </TVButton>
                  )}
                />
              </View>
            )}

            {/* Matching Stats (Debug info - remove in production) */}
            {trendingData?.hasMatches === false && !loadingTrending && (
              <View style={styles.matchingInfo}>
                <Text style={styles.matchingInfoText}>
                  No trending matches found in your library. The trending API returned titles that do not match your IPTV content.
                </Text>
              </View>
            )}

            {/* Loading indicator for trending */}
            {loadingTrending && (
              <View style={styles.trendingLoading}>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={styles.trendingLoadingText}>Loading trending content...</Text>
              </View>
            )}
          </>
        )}

        {activeTab === 'live' && (
          <>
            <Text style={styles.pageTitle}>Live TV</Text>
            
            {/* Favorite Channels */}
            {favorites.channels.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Heart color="#ef4444" size={20} fill="#ef4444" />
                  <Text style={styles.categoryTitle}>Favorite Channels</Text>
                </View>
                <FlatList
                  horizontal
                  data={favorites.channels}
                  keyExtractor={(item) => `fav-ch-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item, index }) => <ChannelItem item={item} index={index} />}
                />
              </View>
            )}

            {channelGroups.length > 0 ? (
              channelGroups.map(([category, items]) => (
                <CategoryRow key={category} title={category} data={items} type="channel" />
              ))
            ) : (
              <View style={styles.emptyState}>
                <Tv color="#444" size={64} />
                <Text style={styles.emptyText}>No channels available</Text>
              </View>
            )}
          </>
        )}

        {activeTab === 'movies' && (
          <>
            <Text style={styles.pageTitle}>Movies</Text>
            
            {/* Favorite Movies */}
            {favorites.movies.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Heart color="#ef4444" size={20} fill="#ef4444" />
                  <Text style={styles.categoryTitle}>Favorite Movies</Text>
                </View>
                <FlatList
                  horizontal
                  data={favorites.movies}
                  keyExtractor={(item) => `fav-mov-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => <MediaCard item={item} type="movie" />}
                />
              </View>
            )}

            {movieGroups.length > 0 ? (
              movieGroups.map(([category, items]) => (
                <CategoryRow key={category} title={category} data={items} type="movie" />
              ))
            ) : (
              <View style={styles.emptyState}>
                <Film color="#444" size={64} />
                <Text style={styles.emptyText}>No movies available</Text>
              </View>
            )}
          </>
        )}

        {activeTab === 'series' && (
          <>
            <Text style={styles.pageTitle}>Series</Text>
            
            {/* Favorite Series */}
            {favorites.series.length > 0 && (
              <View style={styles.categoryRow}>
                <View style={styles.categoryHeader}>
                  <Heart color="#ef4444" size={20} fill="#ef4444" />
                  <Text style={styles.categoryTitle}>Favorite Series</Text>
                </View>
                <FlatList
                  horizontal
                  data={favorites.series}
                  keyExtractor={(item) => `fav-ser-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  renderItem={({ item }) => <MediaCard item={item} type="series" />}
                />
              </View>
            )}

            {seriesGroups.length > 0 ? (
              seriesGroups.map(([category, items]) => (
                <CategoryRow key={category} title={category} data={items} type="series" />
              ))
            ) : (
              <View style={styles.emptyState}>
                <Layers color="#444" size={64} />
                <Text style={styles.emptyText}>No series available</Text>
              </View>
            )}
          </>
        )}

        <View style={{ height: 60 }} />
        </ScrollView>

      {/* EPG Grid — rendered outside ScrollView so it can manage its own scroll */}
      {activeTab === 'guide' && (
        <EPGGrid
          channels={channels}
          epgData={epgData}
          loadingEPG={loadingEPG}
          onPlayChannel={(ch) => { setPlaying(ch); setPlayingType('live'); }}
        />
      )}
      </View>
    </View>
  );
};

/* ============================================
   UPDATE MODAL
   ============================================ */

const UpdateModal = ({ update, onDismiss }) => {
  const [phase, setPhase] = useState('prompt'); // 'prompt' | 'downloading' | 'error'
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  const handleInstall = async () => {
    setPhase('downloading');
    setProgress(0);
    try {
      const filePath = await downloadApk(update.apkUrl, update.assetName, setProgress);
      await installApk(filePath);
      // installer takes over; modal stays behind
    } catch (e) {
      setErrorMsg(e.message || 'Download failed');
      setPhase('error');
    }
  };

  return (
    <Modal transparent animationType="fade" visible>
      <View style={styles.updateOverlay}>
        <View style={styles.updateCard}>
          <LinearGradient
            colors={['#1a1a2e', '#0a0a1a']}
            style={StyleSheet.absoluteFill}
          />

          {/* Header */}
          <View style={styles.updateHeader}>
            <Download color="#6366f1" size={32} />
            <Text style={styles.updateTitle}>Update Available</Text>
          </View>

          <Text style={styles.updateVersion}>
            v{CURRENT_VERSION}  →  v{update.version}
          </Text>

          {update.releaseNotes ? (
            <ScrollView style={styles.updateNotes} showsVerticalScrollIndicator={false}>
              <Text style={styles.updateNotesText}>{update.releaseNotes}</Text>
            </ScrollView>
          ) : null}

          {phase === 'prompt' && (
            <View style={styles.updateButtons}>
              <TVButton
                style={styles.updateInstallButton}
                focusedStyle={styles.updateInstallButtonFocused}
                onPress={handleInstall}
                hasTVPreferredFocus
              >
                <Download color="#000" size={18} />
                <Text style={styles.updateInstallText}>Download & Install</Text>
              </TVButton>
              <TVButton
                style={styles.updateLaterButton}
                focusedStyle={styles.updateLaterButtonFocused}
                onPress={onDismiss}
              >
                <Text style={styles.updateLaterText}>Later</Text>
              </TVButton>
            </View>
          )}

          {phase === 'downloading' && (
            <View style={styles.updateProgressArea}>
              <Text style={styles.updateProgressLabel}>
                Downloading... {Math.round(progress * 100)}%
              </Text>
              <View style={styles.updateProgressTrack}>
                <View style={[styles.updateProgressFill, { width: `${progress * 100}%` }]} />
              </View>
            </View>
          )}

          {phase === 'error' && (
            <View style={styles.updateErrorArea}>
              <Text style={styles.updateErrorText}>{errorMsg}</Text>
              <View style={styles.updateButtons}>
                <TVButton
                  style={styles.updateInstallButton}
                  focusedStyle={styles.updateInstallButtonFocused}
                  onPress={handleInstall}
                  hasTVPreferredFocus
                >
                  <RefreshCw color="#000" size={18} />
                  <Text style={styles.updateInstallText}>Retry</Text>
                </TVButton>
                <TVButton
                  style={styles.updateLaterButton}
                  focusedStyle={styles.updateLaterButtonFocused}
                  onPress={onDismiss}
                >
                  <Text style={styles.updateLaterText}>Cancel</Text>
                </TVButton>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

/* ============================================
   ROOT COMPONENT
   ============================================ */

export default function StreamOS() {
  const [content, setContent] = useState(null);
  const [pendingUpdate, setPendingUpdate] = useState(null);

  // Check for updates once on mount, then every 6 hours
  useEffect(() => {
    const check = async () => {
      const update = await checkForUpdate();
      if (update) setPendingUpdate(update);
    };
    check();
    const interval = setInterval(check, 6 * 60 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  const handleLogout = async (clearCreds = false) => {
    if (clearCreds) {
      await clearCredentials();
    }
    setContent(null);
  };

  return (
    <>
      {!content
        ? <LoginScreen onLogin={setContent} />
        : <MainApp content={content} onLogout={handleLogout} />
      }
      {pendingUpdate && (
        <UpdateModal
          update={pendingUpdate}
          onDismiss={() => setPendingUpdate(null)}
        />
      )}
    </>
  );
}

/* ============================================
   STYLES
   ============================================ */

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#0a0a0b',
  },

  // TV Focus - Enhanced for premium experience
  tvFocused: {
    borderColor: '#fff',
    borderWidth: 3,
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 20,
    elevation: 10,
  },
  tvDisabled: {
    opacity: 0.5,
  },

  // Row Focus Guide
  rowFocusGuide: {
    flex: 1,
  },
  
  // Empty row text
  emptyRowText: {
    color: '#666',
    fontSize: 14,
    paddingHorizontal: 20,
    fontStyle: 'italic',
  },

  // Login
  loginLayout: {
    flex: 1,
    flexDirection: 'row',
  },
  loginBranding: {
    flex: 1,
    justifyContent: 'center',
    paddingLeft: 80,
  },
  logoLarge: {
    fontSize: 72,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -2,
  },
  logoTagline: {
    fontSize: 24,
    color: '#666',
    marginTop: 8,
  },
  loginFormContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingRight: 80,
  },
  loginForm: {
    width: 400,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 16,
    padding: 32,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  formTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 24,
  },
  inputLabel: {
    color: '#888',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  tvInput: {
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderRadius: 8,
    padding: 16,
    color: '#fff',
    fontSize: 18,
    marginBottom: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  tvInputFocused: {
    borderColor: '#fff',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  errorText: {
    color: '#ef4444',
    textAlign: 'center',
    marginBottom: 16,
    fontSize: 14,
  },
  loginButtons: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 8,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 16,
    alignItems: 'center',
  },
  primaryButtonFocused: {
    transform: [{ scale: 1.05 }],
    backgroundColor: '#e0e0e0',
  },
  primaryButtonText: {
    color: '#000',
    fontSize: 18,
    fontWeight: '700',
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: 'transparent',
    borderRadius: 8,
    padding: 16,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  secondaryButtonFocused: {
    borderColor: '#fff',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  secondaryButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },

  // Sidebar
  sidebar: {
    width: 240,
    backgroundColor: 'rgba(0,0,0,0.4)',
    paddingVertical: 32,
    paddingHorizontal: 16,
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.1)',
  },
  sidebarLogo: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
    marginBottom: 48,
    paddingHorizontal: 12,
  },
  sidebarNav: {
    flex: 1,
    gap: 4,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    gap: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  navItemActive: {
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    borderColor: 'rgba(99, 102, 241, 0.3)',
  },
  navItemFocused: {
    backgroundColor: 'rgba(99, 102, 241, 0.25)',
    borderColor: '#6366f1',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 4,
  },
  navText: {
    flex: 1,
    color: '#888',
    fontSize: 16,
    fontWeight: '600',
  },
  navTextActive: {
    color: '#fff',
  },
  navCount: {
    color: '#555',
    fontSize: 13,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  logoutButton: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  logoutButtonFocused: {
    borderColor: '#ef4444',
    backgroundColor: 'rgba(239,68,68,0.15)',
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 4,
  },
  logoutText: {
    color: '#888',
    fontSize: 14,
    textAlign: 'center',
  },

  // Main Content
  mainContent: {
    flex: 1,
  },
  mainScrollView: {
    flex: 1,
    paddingHorizontal: 32,
    paddingTop: 32,
  },
  pageTitle: {
    fontSize: 36,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 24,
  },

  // Hero Banner - Enhanced
  heroBanner: {
    height: 400,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 40,
    borderWidth: 4,
    borderColor: 'transparent',
  },
  heroBannerFocused: {
    borderColor: '#6366f1',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 24,
    elevation: 10,
  },
  heroImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  heroGradient: {
    ...StyleSheet.absoluteFillObject,
  },
  heroContent: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 32,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    alignSelf: 'flex-start',
    gap: 6,
    marginBottom: 12,
  },
  heroBadgeText: {
    color: '#fbbf24',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontSize: 48,
    fontWeight: '800',
    color: '#fff',
    marginBottom: 8,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  heroMeta: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 20,
  },
  heroYear: {
    color: '#aaa',
    fontSize: 16,
    fontWeight: '600',
  },
  heroCategory: {
    color: '#888',
    fontSize: 16,
  },
  heroActions: {
    flexDirection: 'row',
    gap: 16,
  },
  heroPlayButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    gap: 8,
  },
  heroPlayText: {
    color: '#000',
    fontSize: 16,
    fontWeight: '700',
  },

  // Category Row
  categoryRow: {
    marginBottom: 32,
  },
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  categoryTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#fff',
    flex: 1,
  },
  categoryCount: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  rowContent: {
    paddingRight: 32,
    gap: 12,
  },

  // Channel Item - Enhanced
  channelItem: {
    width: 140,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 3,
    borderColor: 'transparent',
  },
  channelItemFocused: {
    backgroundColor: 'rgba(99, 102, 241, 0.2)',
    borderColor: '#6366f1',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 16,
    elevation: 8,
  },
  channelLogo: {
    width: 80,
    height: 60,
    marginBottom: 12,
  },
  channelLogoPlaceholder: {
    width: 80,
    height: 60,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  channelName: {
    color: '#ccc',
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
  channelNameFocused: {
    color: '#fff',
    fontWeight: '600',
  },
  focusIndicator: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: '#6366f1',
    borderRadius: 20,
    padding: 6,
  },

  // Favorite Button
  favoriteButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 12,
    padding: 6,
    zIndex: 10,
  },
  favoriteButtonMedia: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 12,
    padding: 6,
    zIndex: 10,
  },

  // Media Card - Enhanced
  mediaCard: {
    width: 160,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: 'transparent',
    backgroundColor: '#1a1a1a',
  },
  mediaCardFocused: {
    borderColor: '#6366f1',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 16,
    elevation: 8,
  },
  mediaImage: {
    width: '100%',
    aspectRatio: 2/3,
    backgroundColor: '#222',
  },
  mediaImagePlaceholder: {
    width: '100%',
    aspectRatio: 2/3,
    backgroundColor: '#1a1a1a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mediaInfo: {
    padding: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  mediaTitle: {
    color: '#ccc',
    fontSize: 13,
    fontWeight: '500',
  },
  mediaTitleFocused: {
    color: '#fff',
    fontWeight: '600',
  },
  mediaYear: {
    color: '#888',
    fontSize: 11,
    marginTop: 2,
  },
  mediaFocusOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 60,
    backgroundColor: 'rgba(99, 102, 241, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Continue Watching Card
  continueCard: {
    width: 220,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  continueCardFocused: {
    borderColor: '#f97316',
    transform: [{ scale: 1.05 }],
  },
  continueImage: {
    width: '100%',
    aspectRatio: 16/9,
    backgroundColor: '#222',
  },
  continueImagePlaceholder: {
    width: '100%',
    aspectRatio: 16/9,
    backgroundColor: '#1a1a1a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressBarContainer: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  progressBar: {
    height: '100%',
    backgroundColor: '#f97316',
  },
  continueInfo: {
    padding: 12,
  },
  continueTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  continueProgress: {
    color: '#888',
    fontSize: 12,
    marginTop: 4,
  },

  // Trending Cards (External API)
  trendingCard: {
    width: 150,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  trendingImage: {
    width: '100%',
    aspectRatio: 2/3,
    backgroundColor: '#222',
  },
  trendingImagePlaceholder: {
    width: '100%',
    aspectRatio: 2/3,
    backgroundColor: '#1a1a1a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  trendingBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#f97316',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  trendingBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  trendingInfo: {
    padding: 10,
  },
  trendingTitle: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  trendingMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  trendingYear: {
    color: '#888',
    fontSize: 11,
  },
  trendingRating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  trendingRatingText: {
    color: '#fbbf24',
    fontSize: 11,
    fontWeight: '600',
  },

  // Service Badges (Netflix, Prime, etc)
  serviceBadge: {
    width: 24,
    height: 24,
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  serviceBadgeText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
  },

  // Trending Rank Badge on Media Cards
  trendingRankBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#f97316',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    zIndex: 10,
  },
  trendingRankText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
  },

  // Event Cards (Sports/Live)
  eventCard: {
    width: 280,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  eventCardPlayable: {
    borderWidth: 2,
    borderColor: '#22c55e',
  },
  eventImage: {
    width: '100%',
    aspectRatio: 16/9,
    backgroundColor: '#222',
  },
  eventImagePlaceholder: {
    width: '100%',
    aspectRatio: 16/9,
    backgroundColor: '#1a1a1a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  eventBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#6366f1',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
  },
  eventBadgeLive: {
    backgroundColor: '#ef4444',
  },
  eventBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  eventInfo: {
    padding: 12,
  },
  eventTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  eventMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 6,
  },
  eventSport: {
    color: '#22c55e',
    fontSize: 12,
    fontWeight: '600',
  },
  eventLeague: {
    color: '#888',
    fontSize: 11,
  },
  eventTime: {
    color: '#888',
    fontSize: 12,
  },
  eventChannelMatch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  eventChannelName: {
    color: '#22c55e',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  eventNoChannel: {
    color: '#666',
    fontSize: 11,
    marginTop: 8,
    fontStyle: 'italic',
  },

  // Matching Info
  matchingInfo: {
    padding: 20,
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    borderRadius: 8,
    margin: 16,
  },
  matchingInfoText: {
    color: '#888',
    fontSize: 13,
    textAlign: 'center',
  },

  // Trending Loading
  trendingLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 10,
  },
  trendingLoadingText: {
    color: '#666',
    fontSize: 14,
  },

  // Empty State
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 100,
  },
  emptyText: {
    color: '#555',
    fontSize: 18,
    marginTop: 16,
  },

  // Player
  playerContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  playerOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
    padding: 32,
  },
  closeButton: {
    alignSelf: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 24,
    padding: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  closeButtonFocused: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderColor: '#fff',
  },
  playerTitle: {
    backgroundColor: 'rgba(0,0,0,0.7)',
    padding: 20,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  playerTitleText: {
    color: '#fff',
    fontSize: 24,
    fontWeight: '700',
  },
  playerSubtitle: {
    color: '#888',
    fontSize: 16,
    marginTop: 4,
  },

  // Guide
  guideContainer: {
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: 12,
    overflow: 'hidden',
  },
  guideHeader: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  guideHeaderChannel: {
    width: 220,
  },
  guideHeaderProgram: {
    flex: 1,
    paddingHorizontal: 16,
  },
  guideHeaderNext: {
    width: 200,
    paddingRight: 40,
  },
  guideTimeHeader: {
    color: '#888',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  guideRowFocused: {
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  guideChannelInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 220,
  },
  guideFavoriteButton: {
    padding: 4,
    marginRight: 8,
  },
  guideChannelLogo: {
    width: 40,
    height: 30,
    marginRight: 12,
  },
  guideChannelLogoPlaceholder: {
    width: 40,
    height: 30,
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  guideChannelName: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
    flex: 1,
  },
  guideProgram: {
    flex: 1,
    paddingHorizontal: 16,
  },
  guideProgramTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
  },
  guideProgramTime: {
    color: '#666',
    fontSize: 12,
    marginTop: 2,
  },
  guideNextProgram: {
    width: 200,
    paddingRight: 16,
  },
  guideNextTitle: {
    color: '#aaa',
    fontSize: 13,
  },
  guideNextTime: {
    color: '#555',
    fontSize: 11,
    marginTop: 2,
  },
  epgLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    gap: 10,
    marginBottom: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 8,
  },
  epgLoadingText: {
    color: '#888',
    fontSize: 14,
  },

  // Series Detail View
  seriesDetailContainer: {
    flex: 1,
  },
  seriesDetailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 24,
    paddingTop: 40,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    gap: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  backButtonFocused: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderColor: '#fff',
  },
  backButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  seriesLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#888',
    fontSize: 16,
    marginTop: 16,
  },
  seriesError: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButton: {
    marginTop: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  retryButtonFocused: {
    borderColor: '#fff',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
  },
  seriesContent: {
    flex: 1,
    paddingHorizontal: 32,
  },
  seriesInfoPanel: {
    flexDirection: 'row',
    gap: 24,
    marginBottom: 32,
  },
  seriesPoster: {
    width: 180,
    height: 270,
    borderRadius: 12,
    backgroundColor: '#222',
  },
  seriesMetadata: {
    flex: 1,
    justifyContent: 'center',
  },
  seriesTitle: {
    fontSize: 36,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 8,
  },
  seriesCategory: {
    color: '#888',
    fontSize: 16,
    marginBottom: 12,
  },
  seriesPlot: {
    color: '#aaa',
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 16,
  },
  seriesSeasonCount: {
    color: '#666',
    fontSize: 14,
  },
  seasonsContainer: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 12,
  },
  seasonsList: {
    flexDirection: 'row',
  },
  seasonButton: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    marginRight: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  seasonButtonActive: {
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  seasonButtonFocused: {
    borderColor: '#fff',
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  seasonButtonText: {
    color: '#888',
    fontSize: 14,
    fontWeight: '600',
  },
  seasonButtonTextActive: {
    color: '#fff',
  },
  episodesContainer: {
    flex: 1,
  },
  episodesList: {
    paddingBottom: 40,
  },
  episodeCard: {
    width: '48%',
    marginRight: '2%',
    marginBottom: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  episodeCardFocused: {
    borderColor: '#fff',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  episodeThumbnail: {
    width: '100%',
    aspectRatio: 16/9,
    position: 'relative',
  },
  episodeImage: {
    width: '100%',
    height: '100%',
    backgroundColor: '#222',
  },
  episodeImagePlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#1a1a1a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  episodeNumber: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(0,0,0,0.8)',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  episodeNumberText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  episodeTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    padding: 12,
    paddingBottom: 4,
  },
  episodeDuration: {
    color: '#666',
    fontSize: 12,
    paddingHorizontal: 12,
    paddingBottom: 12,
  },

  // ============================================
  // LIVE TV PLAYER STYLES
  // ============================================

  liveTVTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 16,
    backgroundColor: 'rgba(0,0,0,0.7)',
    zIndex: 10,
  },
  liveTVTopLeft: {
    width: 60,
  },
  liveCloseButton: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 20,
    padding: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  liveCloseButtonFocused: {
    borderColor: '#fff',
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  liveTVTopCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  liveChannelLogoSmall: {
    width: 48,
    height: 32,
  },
  liveChannelLogoSmallPlaceholder: {
    width: 48,
    height: 32,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  liveChannelNameTop: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
  },
  liveChannelCategory: {
    color: '#aaa',
    fontSize: 13,
    marginTop: 2,
  },
  liveTVTopRight: {
    width: 140,
    alignItems: 'flex-end',
  },
  liveChannelListButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(99,102,241,0.3)',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  liveChannelListButtonFocused: {
    borderColor: '#6366f1',
    backgroundColor: 'rgba(99,102,241,0.5)',
  },
  liveChannelListButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },

  // EPG bottom bar
  liveEPGBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 120,
    justifyContent: 'flex-end',
    zIndex: 10,
  },
  liveEPGContent: {
    padding: 20,
    paddingBottom: 24,
    gap: 8,
  },
  liveEPGNow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  liveEPGBadge: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  liveEPGBadgeNext: {
    backgroundColor: '#6366f1',
  },
  liveEPGBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
  },
  liveEPGTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
  },
  liveEPGProgressBar: {
    width: 120,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  liveEPGProgress: {
    height: '100%',
    backgroundColor: '#ef4444',
    borderRadius: 2,
  },
  liveEPGNext: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  liveEPGNextTitle: {
    color: '#aaa',
    fontSize: 14,
    flex: 1,
  },

  // Channel list panel
  channelListPanel: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: 420,
    zIndex: 20,
  },
  channelListCategories: {
    paddingTop: 72,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  channelCatTab: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 16,
    marginRight: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  channelCatTabActive: {
    backgroundColor: 'rgba(99,102,241,0.3)',
    borderColor: 'rgba(99,102,241,0.5)',
  },
  channelCatTabFocused: {
    borderColor: '#6366f1',
    backgroundColor: 'rgba(99,102,241,0.4)',
  },
  channelCatTabText: {
    color: '#888',
    fontSize: 13,
    fontWeight: '600',
  },
  channelCatTabTextActive: {
    color: '#fff',
  },
  channelListFlatList: {
    flex: 1,
    paddingHorizontal: 12,
  },
  channelListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    height: 72,
    borderWidth: 2,
    borderColor: 'transparent',
    marginBottom: 2,
  },
  channelListItemActive: {
    backgroundColor: 'rgba(99,102,241,0.15)',
    borderColor: 'rgba(99,102,241,0.3)',
  },
  channelListItemFocused: {
    backgroundColor: 'rgba(99,102,241,0.3)',
    borderColor: '#6366f1',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 4,
  },
  channelListLogo: {
    width: 48,
    height: 36,
  },
  channelListLogoPlaceholder: {
    width: 48,
    height: 36,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  channelListInfo: {
    flex: 1,
  },
  channelListName: {
    color: '#ccc',
    fontSize: 14,
    fontWeight: '600',
  },
  channelListNameActive: {
    color: '#fff',
  },
  channelListEPG: {
    color: '#666',
    fontSize: 12,
    marginTop: 3,
  },

  // ============================================
  // EPG GRID STYLES
  // ============================================

  epgGrid: {
    position: 'absolute',
    top: 0,
    left: 240, // sidebar width
    right: 0,
    bottom: 0,
    backgroundColor: '#0a0a0b',
  },
  epgGridLoadingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 10,
    backgroundColor: 'rgba(99,102,241,0.1)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(99,102,241,0.2)',
  },
  epgGridLoadingText: {
    color: '#888',
    fontSize: 13,
  },
  epgHeaderRow: {
    flexDirection: 'row',
    height: 44,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  epgChannelColHeader: {
    width: EPG_CHANNEL_WIDTH,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.08)',
  },
  epgChannelColHeaderText: {
    color: '#666',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  epgTimeSlot: {
    width: EPG_SLOT_WIDTH,
    justifyContent: 'center',
    paddingLeft: 12,
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.05)',
  },
  epgTimeText: {
    color: '#888',
    fontSize: 12,
    fontWeight: '600',
  },
  epgNowLineHeader: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: '#ef4444',
  },
  epgChannelCol: {
    width: EPG_CHANNEL_WIDTH,
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.08)',
  },
  epgChannelRow: {
    height: EPG_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  epgChannelRowFocused: {
    backgroundColor: 'rgba(99,102,241,0.15)',
    borderColor: '#6366f1',
  },
  epgChannelLogo: {
    width: 36,
    height: 26,
  },
  epgChannelLogoPlaceholder: {
    width: 36,
    height: 26,
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  epgChannelName: {
    flex: 1,
    color: '#ccc',
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
  epgProgramRow: {
    height: EPG_ROW_HEIGHT,
    position: 'relative',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  epgProgramRowFocused: {
    backgroundColor: 'rgba(99,102,241,0.06)',
  },
  epgProgramBlock: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.07)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  epgProgramBlockNow: {
    backgroundColor: 'rgba(99,102,241,0.25)',
    borderColor: 'rgba(99,102,241,0.5)',
  },
  epgProgramBlockFocused: {
    backgroundColor: 'rgba(99,102,241,0.45)',
    borderColor: '#6366f1',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 8,
    elevation: 4,
  },
  epgProgramBlockEmpty: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderColor: 'rgba(255,255,255,0.05)',
  },
  epgProgramTitle: {
    color: '#ccc',
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
  epgProgramTitleNow: {
    color: '#fff',
    fontWeight: '700',
  },
  epgProgramTime: {
    color: '#666',
    fontSize: 10,
    marginTop: 2,
  },
  epgProgramEmptyText: {
    color: '#444',
    fontSize: 12,
    fontStyle: 'italic',
  },
  epgNowLine: {
    position: 'absolute',
    top: 0,
    width: 2,
    backgroundColor: '#ef4444',
    zIndex: 5,
    opacity: 0.8,
  },

  // ============================================
  // UPDATE MODAL STYLES
  // ============================================

  updateOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  updateCard: {
    width: 520,
    maxHeight: 480,
    borderRadius: 20,
    overflow: 'hidden',
    padding: 36,
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.4)',
  },
  updateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 12,
  },
  updateTitle: {
    color: '#fff',
    fontSize: 26,
    fontWeight: '800',
  },
  updateVersion: {
    color: '#aaa',
    fontSize: 16,
    marginBottom: 20,
    letterSpacing: 1,
  },
  updateNotes: {
    maxHeight: 140,
    marginBottom: 24,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 8,
    padding: 12,
  },
  updateNotesText: {
    color: '#bbb',
    fontSize: 13,
    lineHeight: 20,
  },
  updateButtons: {
    flexDirection: 'row',
    gap: 14,
  },
  updateInstallButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingVertical: 16,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  updateInstallButtonFocused: {
    borderColor: '#6366f1',
    backgroundColor: '#e0e0ff',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 12,
    elevation: 4,
  },
  updateInstallText: {
    color: '#000',
    fontSize: 16,
    fontWeight: '700',
  },
  updateLaterButton: {
    paddingVertical: 16,
    paddingHorizontal: 28,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  updateLaterButtonFocused: {
    borderColor: '#fff',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  updateLaterText: {
    color: '#888',
    fontSize: 16,
    fontWeight: '600',
  },
  updateProgressArea: {
    gap: 12,
  },
  updateProgressLabel: {
    color: '#aaa',
    fontSize: 14,
    textAlign: 'center',
  },
  updateProgressTrack: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 4,
    overflow: 'hidden',
  },
  updateProgressFill: {
    height: '100%',
    backgroundColor: '#6366f1',
    borderRadius: 4,
  },
  updateErrorArea: {
    gap: 16,
  },
  updateErrorText: {
    color: '#ef4444',
    fontSize: 14,
    textAlign: 'center',
  },
});
