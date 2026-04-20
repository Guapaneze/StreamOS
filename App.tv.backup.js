import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView,
  Image, Dimensions, FlatList, StatusBar, Modal,
  Platform, ActivityIndicator, Pressable, useWindowDimensions
} from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import { LinearGradient } from 'expo-linear-gradient';
import { Tv, Film, Play, LogOut, Heart, X, Search, ChevronUp, ChevronDown, List, Radio } from 'lucide-react-native';

// --- Dynamic dimensions hook for TV ---
const useScreenDimensions = () => {
  const { width, height } = useWindowDimensions();
  return { width, height };
};

// Base dimensions - will be scaled
const SIDEBAR_WIDTH = 100;
const SIDEBAR_EXPANDED = 280;
const CHANNEL_ROW_HEIGHT = 120;

// --- API Logic ---
const NetworkManager = {
  fetchXtream: async (url, username, password) => {
    try {
      let cleanUrl = url.trim();
      if (!cleanUrl.startsWith('http')) cleanUrl = `http://${cleanUrl}`;
      
      const baseUrl = `${cleanUrl}/player_api.php?username=${username}&password=${password}`;
      
      // Fetch all content types and categories in parallel
      const [liveRes, vodRes, seriesRes, liveCatRes, vodCatRes, seriesCatRes] = await Promise.all([
        fetch(`${baseUrl}&action=get_live_streams`),
        fetch(`${baseUrl}&action=get_vod_streams`),
        fetch(`${baseUrl}&action=get_series`),
        fetch(`${baseUrl}&action=get_live_categories`),
        fetch(`${baseUrl}&action=get_vod_categories`),
        fetch(`${baseUrl}&action=get_series_categories`)
      ]);
      
      const [liveData, vodData, seriesData, liveCatData, vodCatData, seriesCatData] = await Promise.all([
        liveRes.json(),
        vodRes.json(),
        seriesRes.json(),
        liveCatRes.json(),
        vodCatRes.json(),
        seriesCatRes.json()
      ]);

      // Parse categories
      const liveCategories = Array.isArray(liveCatData) ? liveCatData.map(c => ({ id: c.category_id, name: c.category_name })) : [];
      const vodCategories = Array.isArray(vodCatData) ? vodCatData.map(c => ({ id: c.category_id, name: c.category_name })) : [];
      const seriesCategories = Array.isArray(seriesCatData) ? seriesCatData.map(c => ({ id: c.category_id, name: c.category_name })) : [];

      // Parse Live Channels
      const channels = Array.isArray(liveData) ? liveData.map(ch => ({
        id: ch.stream_id,
        name: ch.name,
        logo: ch.stream_icon,
        group: ch.category_id || "General",
        url: `${cleanUrl}/live/${username}/${password}/${ch.stream_id}.ts`
      })) : [];

      // Parse VOD/Movies
      const movies = Array.isArray(vodData) ? vodData.map(vod => ({
        id: vod.stream_id,
        name: vod.name,
        logo: vod.stream_icon,
        group: vod.category_id || "Movies",
        rating: vod.rating || null,
        year: vod.releasedate ? vod.releasedate.substring(0, 4) : null,
        description: vod.plot || null,
        url: `${cleanUrl}/movie/${username}/${password}/${vod.stream_id}.${vod.container_extension || 'mp4'}`
      })) : [];

      // Parse Series  
      const series = Array.isArray(seriesData) ? seriesData.map(s => ({
        id: s.series_id,
        name: s.name,
        logo: s.cover,
        group: s.category_id || "Series",
        rating: s.rating || null,
        year: s.releaseDate ? s.releaseDate.substring(0, 4) : null,
        description: s.plot || null
      })) : [];

      const mock = NetworkManager.getMockData();
      return { 
        channels: channels.length > 0 ? channels : mock.channels,
        movies: movies.length > 0 ? movies : mock.movies,
        series: series.length > 0 ? series : mock.series,
        liveCategories: liveCategories.length > 0 ? liveCategories : mock.liveCategories,
        vodCategories: vodCategories.length > 0 ? vodCategories : mock.vodCategories,
        seriesCategories: seriesCategories.length > 0 ? seriesCategories : mock.seriesCategories,
        credentials: { url: cleanUrl, username, password }
      };
    } catch (e) {
      console.log("API Error, using mock data:", e);
      return NetworkManager.getMockData();
    }
  },

  getMockData: () => ({
    liveCategories: [
      { id: 'sports', name: 'Sports' },
      { id: 'news', name: 'News' },
      { id: 'entertainment', name: 'Entertainment' },
      { id: 'movies', name: 'Movies' },
      { id: 'documentary', name: 'Documentary' },
    ],
    vodCategories: [
      { id: 'action', name: 'Action' },
      { id: 'drama', name: 'Drama' },
      { id: 'comedy', name: 'Comedy' },
      { id: 'horror', name: 'Horror' },
      { id: 'scifi', name: 'Sci-Fi' },
    ],
    seriesCategories: [
      { id: 'drama', name: 'Drama' },
      { id: 'fantasy', name: 'Fantasy' },
      { id: 'thriller', name: 'Thriller' },
      { id: 'comedy', name: 'Comedy' },
    ],
    channels: [
      { id: 1, name: "Sky Sports Main Event", logo: "https://upload.wikimedia.org/wikipedia/en/thumb/c/c8/Sky_Sports_Main_Event.svg/1200px-Sky_Sports_Main_Event.svg.png", group: "Sports", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 2, name: "CNN International", logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b1/CNN.svg/1200px-CNN.svg.png", group: "News", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 3, name: "Discovery Channel", logo: "https://upload.wikimedia.org/wikipedia/en/thumb/f/f6/Discovery_Channel_logo.svg/1200px-Discovery_Channel_logo.svg.png", group: "Documentary", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 4, name: "HBO", logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/d/de/HBO_logo.svg/1200px-HBO_logo.svg.png", group: "Movies", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 5, name: "ESPN", logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/2/2f/ESPN_wordmark.svg/1200px-ESPN_wordmark.svg.png", group: "Sports", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 6, name: "BBC One", logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f7/BBC_One_logo_2021.svg/1200px-BBC_One_logo_2021.svg.png", group: "Entertainment", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
    ],
    movies: [
      { id: 101, name: "Dune: Part Two", logo: "https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg", group: "Action", rating: "8.5", year: "2024", description: "Paul Atreides unites with Chani and the Fremen while on a warpath of revenge.", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 102, name: "Oppenheimer", logo: "https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg", group: "Drama", rating: "8.9", year: "2023", description: "The story of J. Robert Oppenheimer and the atomic bomb.", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 103, name: "The Batman", logo: "https://image.tmdb.org/t/p/w500/74xTEgt7R36Fpooo50r9T25onhq.jpg", group: "Action", rating: "7.8", year: "2022", description: "Batman investigates Gotham's hidden corruption.", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 104, name: "Top Gun: Maverick", logo: "https://image.tmdb.org/t/p/w500/62HCnUTziyWcpDaBO2i1DX17ljH.jpg", group: "Action", rating: "8.3", year: "2022", description: "Pete Mitchell returns as a top Navy aviator.", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
    ],
    series: [
      { id: 201, name: "Breaking Bad", logo: "https://image.tmdb.org/t/p/w500/ggFHVNu6YYI5L9pCfOacjizRGt.jpg", group: "Drama", rating: "9.5", year: "2008-2013", description: "A chemistry teacher turns to manufacturing meth.", seasons: [{ name: "Season 1", episodes: [{ name: "Pilot", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" }, { name: "Cat's in the Bag", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" }] }] },
      { id: 202, name: "Game of Thrones", logo: "https://image.tmdb.org/t/p/w500/7WUHnWGx5OO145IRxPDUkQSh4C7.jpg", group: "Fantasy", rating: "9.3", year: "2011-2019", description: "Noble families fight for control of Westeros.", seasons: [{ name: "Season 1", episodes: [{ name: "Winter Is Coming", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" }] }] },
      { id: 203, name: "The Last of Us", logo: "https://image.tmdb.org/t/p/w500/uKvVjHNqB5VmOrdxqAt2F7J78ED.jpg", group: "Drama", rating: "8.8", year: "2023", description: "Joel and Ellie survive a post-apocalyptic journey.", seasons: [{ name: "Season 1", episodes: [{ name: "When You're Lost in the Darkness", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" }] }] },
    ]
  }),

  generateMockEPG: (channels) => {
    const epg = {};
    const now = new Date();
    const startOffset = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    startOffset.setMinutes(0, 0, 0);

    channels.forEach(ch => {
      const programs = [];
      let currentStart = new Date(startOffset);
      for (let i = 0; i < 20; i++) {
        const durationMins = [30, 60, 90, 120][Math.floor(Math.random() * 4)];
        const end = new Date(currentStart.getTime() + durationMins * 60000);
        const shortName = ch.name.split(' ')[0].replace(/[^a-zA-Z0-9]/g, '') || "Show";
        programs.push({
          id: `${ch.id}_${i}`,
          title: `${shortName} ${i % 2 === 0 ? 'Live' : 'Special'}`,
          description: `Description for ${shortName} episode ${i+1}.`,
          start: new Date(currentStart),
          end: end,
          duration: durationMins
        });
        currentStart = end;
      }
      epg[ch.id] = programs;
    });
    return epg;
  }
};

// --- TV Focusable Component ---
const TVPressable = ({ onPress, onFocus, style, focusedStyle, children }) => {
  const [isFocused, setIsFocused] = useState(false);
  
  return (
    <Pressable
      onPress={onPress}
      onFocus={() => { setIsFocused(true); onFocus?.(); }}
      onBlur={() => setIsFocused(false)}
      style={[style, isFocused && (focusedStyle || styles.focused)]}
    >
      {children}
    </Pressable>
  );
};

// --- TV Login Screen ---
const TVLoginScreen = ({ onLogin }) => {
  const [server, setServer] = useState('http://line.mytv.com');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [focusedInput, setFocusedInput] = useState(null);

  const handleLogin = async () => {
    setLoading(true);
    const data = await NetworkManager.fetchXtream(server, username, password);
    onLogin(data);
    setLoading(false);
  };

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#0c0a1d', '#050508']} style={StyleSheet.absoluteFill} />
      
      <View style={styles.tvLoginLayout}>
        <View style={styles.tvLoginBranding}>
          <Text style={styles.tvBrandTitle}>StreamOS</Text>
          <Text style={styles.tvBrandSubtitle}>Universal IPTV Player</Text>
          <Text style={styles.tvBrandDesc}>
            Access your favorite channels, movies, and series{'\n'}all in one place.
          </Text>
        </View>

        <View style={styles.tvLoginCard}>
          <Text style={styles.tvLoginTitle}>Sign In</Text>
          
          <View style={[styles.tvInputContainer, focusedInput === 'server' && styles.tvInputFocused]}>
            <Text style={styles.tvInputLabel}>Server URL</Text>
            <TextInput
              style={styles.tvInput}
              value={server}
              onChangeText={setServer}
              placeholderTextColor="#666"
              autoCapitalize="none"
              onFocus={() => setFocusedInput('server')}
              onBlur={() => setFocusedInput(null)}
            />
          </View>

          <View style={[styles.tvInputContainer, focusedInput === 'username' && styles.tvInputFocused]}>
            <Text style={styles.tvInputLabel}>Username</Text>
            <TextInput
              style={styles.tvInput}
              value={username}
              onChangeText={setUsername}
              placeholderTextColor="#666"
              autoCapitalize="none"
              onFocus={() => setFocusedInput('username')}
              onBlur={() => setFocusedInput(null)}
            />
          </View>

          <View style={[styles.tvInputContainer, focusedInput === 'password' && styles.tvInputFocused]}>
            <Text style={styles.tvInputLabel}>Password</Text>
            <TextInput
              style={styles.tvInput}
              value={password}
              onChangeText={setPassword}
              placeholderTextColor="#666"
              secureTextEntry
              onFocus={() => setFocusedInput('password')}
              onBlur={() => setFocusedInput(null)}
            />
          </View>

          <TVPressable
            style={styles.tvButton}
            focusedStyle={styles.tvButtonFocused}
            onPress={handleLogin}
          >
            {loading ? (
              <ActivityIndicator color="#fff" size="large" />
            ) : (
              <Text style={styles.tvButtonText}>Sign In</Text>
            )}
          </TVPressable>
        </View>
      </View>
    </View>
  );
};

// --- TV Video Player ---
const TVVideoPlayer = ({ item, onClose, allContent, onChannelChange, currentCategory }) => {
  const [showControls, setShowControls] = useState(true);
  const [showChannelList, setShowChannelList] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [channelInfo, setChannelInfo] = useState(null);
  const { width, height } = useScreenDimensions();

  // Get current playlist based on category
  const getCurrentPlaylist = () => {
    if (!allContent) return [];
    switch (currentCategory) {
      case 'live': return allContent.channels || [];
      case 'vod': return allContent.movies || [];
      case 'series': return allContent.series || [];
      default: return [...(allContent.channels || []), ...(allContent.movies || []), ...(allContent.series || [])];
    }
  };

  const playlist = getCurrentPlaylist();
  const currentIndex = playlist.findIndex(ch => ch.id === item.id);

  const channelUp = () => {
    if (playlist.length === 0) return;
    const nextIndex = currentIndex > 0 ? currentIndex - 1 : playlist.length - 1;
    const nextItem = playlist[nextIndex];
    showChannelInfoBriefly(nextItem);
    onChannelChange?.(nextItem, currentCategory);
  };

  const channelDown = () => {
    if (playlist.length === 0) return;
    const nextIndex = currentIndex < playlist.length - 1 ? currentIndex + 1 : 0;
    const nextItem = playlist[nextIndex];
    showChannelInfoBriefly(nextItem);
    onChannelChange?.(nextItem, currentCategory);
  };

  const showChannelInfoBriefly = (channelItem) => {
    setChannelInfo(channelItem);
    setTimeout(() => setChannelInfo(null), 3000);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!showChannelList) setShowControls(false);
    }, 5000);
    return () => clearTimeout(timer);
  }, [showControls, showChannelList]);

  return (
    <Modal visible={true} animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.tvPlayerContainer} onPress={() => setShowControls(true)}>
        <Video
          source={{ uri: item.url }}
          style={StyleSheet.absoluteFill}
          resizeMode={ResizeMode.CONTAIN}
          shouldPlay={isPlaying}
        />

        {/* Channel Info Overlay - shows when surfing */}
        {channelInfo && (
          <View style={styles.channelInfoOverlay}>
            <LinearGradient colors={['rgba(0,0,0,0.9)', 'transparent']} style={styles.channelInfoGradient}>
              <View style={styles.channelInfoContent}>
                {channelInfo.logo && <Image source={{ uri: channelInfo.logo }} style={styles.channelInfoLogo} />}
                <View style={styles.channelInfoText}>
                  <Text style={styles.channelInfoNumber}>{currentIndex + 1} / {playlist.length}</Text>
                  <Text style={styles.channelInfoName}>{channelInfo.name}</Text>
                  <Text style={styles.channelInfoCategory}>{currentCategory?.toUpperCase()}</Text>
                </View>
              </View>
            </LinearGradient>
          </View>
        )}

        {/* Channel List Sidebar */}
        {showChannelList && (
          <View style={[styles.channelListSidebar, { height: height }]}>
            <LinearGradient colors={['rgba(0,0,0,0.95)', 'rgba(0,0,0,0.8)']} style={StyleSheet.absoluteFill} />
            <View style={styles.channelListHeader}>
              <Text style={styles.channelListTitle}>{currentCategory?.toUpperCase() || 'ALL'}</Text>
              <TVPressable onPress={() => setShowChannelList(false)}>
                <X color="white" size={24} />
              </TVPressable>
            </View>
            <FlatList
              data={playlist}
              keyExtractor={(ch) => ch.id.toString()}
              showsVerticalScrollIndicator={false}
              renderItem={({ item: ch, index }) => (
                <TVPressable
                  style={[styles.channelListItem, ch.id === item.id && styles.channelListItemActive]}
                  onPress={() => { onChannelChange?.(ch, currentCategory); setShowChannelList(false); }}
                >
                  {ch.logo && <Image source={{ uri: ch.logo }} style={styles.channelListItemLogo} />}
                  <View style={styles.channelListItemInfo}>
                    <Text style={styles.channelListItemNum}>{index + 1}</Text>
                    <Text style={styles.channelListItemName} numberOfLines={1}>{ch.name}</Text>
                  </View>
                </TVPressable>
              )}
            />
          </View>
        )}

        {showControls && !showChannelList && (
          <View style={styles.tvPlayerOverlay}>
            <LinearGradient
              colors={['rgba(0,0,0,0.9)', 'transparent', 'transparent', 'rgba(0,0,0,0.9)']}
              style={StyleSheet.absoluteFill}
            />
            
            <View style={styles.tvPlayerTop}>
              <TVPressable style={styles.tvPlayerBackBtn} onPress={onClose}>
                <X color="white" size={32} />
                <Text style={styles.tvPlayerBtnText}>Back</Text>
              </TVPressable>
              <Text style={styles.tvPlayerTitle}>{item.name}</Text>
              <TVPressable style={styles.tvPlayerListBtn} onPress={() => setShowChannelList(true)}>
                <List color="white" size={28} />
              </TVPressable>
            </View>

            <View style={styles.tvPlayerCenter}>
              <TVPressable style={styles.tvPlayerPlayBtn} onPress={() => setIsPlaying(!isPlaying)}>
                <Play fill={isPlaying ? "transparent" : "white"} color="white" size={60} />
              </TVPressable>
            </View>

            {/* Channel Up/Down Controls */}
            <View style={styles.channelControls}>
              <TVPressable style={styles.channelBtn} onPress={channelUp}>
                <ChevronUp color="white" size={40} />
                <Text style={styles.channelBtnText}>CH+</Text>
              </TVPressable>
              <View style={styles.channelIndicator}>
                <Text style={styles.channelIndicatorText}>{currentIndex + 1}</Text>
                <Text style={styles.channelIndicatorTotal}>/ {playlist.length}</Text>
              </View>
              <TVPressable style={styles.channelBtn} onPress={channelDown}>
                <ChevronDown color="white" size={40} />
                <Text style={styles.channelBtnText}>CH-</Text>
              </TVPressable>
            </View>
          </View>
        )}
      </Pressable>
    </Modal>
  );
};

// --- TV Content Row ---
const TVContentRow = ({ title, items, onItemPress, onItemFocus, type = 'poster' }) => {
  const { width } = useScreenDimensions();
  // Scale card sizes based on screen width (1920 is typical TV width)
  const scale = Math.max(1, width / 1920);
  const cardWidth = type === 'poster' ? 200 * scale : 280 * scale;
  const cardHeight = type === 'poster' ? 300 * scale : 160 * scale;

  return (
    <View style={styles.tvRow}>
      <Text style={styles.tvRowTitle}>{title}</Text>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(item) => item.id.toString()}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tvRowContent}
        renderItem={({ item }) => (
          <TVPressable
            onPress={() => onItemPress(item)}
            onFocus={() => onItemFocus?.(item)}
            style={[styles.tvCard, { width: cardWidth, height: cardHeight }]}
          >
            <Image source={{ uri: item.logo }} style={styles.tvCardImage} />
            <LinearGradient colors={['transparent', 'rgba(8,8,10,0.95)']} style={styles.tvCardGradient}>
              <Text numberOfLines={2} style={styles.tvCardTitle}>{item.name}</Text>
              {item.rating && <Text style={styles.tvCardMeta}>{item.rating} ★</Text>}
            </LinearGradient>
          </TVPressable>
        )}
      />
    </View>
  );
};

// --- TV Channel Row ---
const TVChannelRow = ({ channels, epg, onChannelPress, onChannelFocus }) => {
  const { width } = useScreenDimensions();
  const scale = Math.max(1, width / 1920);
  const cardWidth = 320 * scale;
  const cardHeight = 120 * scale;
  
  return (
    <View style={styles.tvRow}>
      <Text style={styles.tvRowTitle}>Live Channels</Text>
      <FlatList
        horizontal
        data={channels}
        keyExtractor={(item) => item.id.toString()}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tvRowContent}
        renderItem={({ item }) => {
          const currentProgram = epg[item.id]?.find(p => new Date() >= p.start && new Date() < p.end);
          
          return (
            <TVPressable
              onPress={() => onChannelPress(item)}
              onFocus={() => onChannelFocus?.(item)}
              style={[styles.tvChannelCard, { width: cardWidth, height: cardHeight }]}
            >
              <View style={styles.tvChannelContent}>
                <Image source={{ uri: item.logo }} style={styles.tvChannelLogo} />
                <View style={styles.tvChannelInfo}>
                  <Text style={styles.tvChannelName}>{item.name}</Text>
                  <Text style={styles.tvChannelProgram} numberOfLines={1}>
                    {currentProgram?.title || 'Live'}
                  </Text>
                  <View style={styles.tvLiveBadge}>
                    <View style={styles.tvLiveDot} />
                    <Text style={styles.tvLiveText}>LIVE</Text>
                  </View>
                </View>
              </View>
            </TVPressable>
          );
        }}
      />
    </View>
  );
};

// --- Category Content Browser ---
const CategoryContentBrowser = ({ title, items, categories, type, onItemPress, onItemFocus, onPlay }) => {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const { width } = useScreenDimensions();

  // Extract unique groups from items for fallback
  const itemGroups = [...new Set(items.map(i => i.group).filter(Boolean))];
  const displayCategories = categories?.length > 0 
    ? [{ id: 'all', name: 'All' }, ...categories]
    : [{ id: 'all', name: 'All' }, ...itemGroups.map(g => ({ id: g, name: typeof g === 'string' ? g : `Category ${g}` }))];

  const filteredItems = items.filter(item => {
    const matchesSearch = searchQuery === '' || 
      item.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === 'all' || 
      item.group === selectedCategory ||
      item.group?.toString() === selectedCategory?.toString();
    return matchesSearch && matchesCategory;
  });

  return (
    <View style={styles.categoryBrowserContainer}>
      {/* Header with title and search */}
      <View style={styles.categoryBrowserHeader}>
        <Text style={styles.categoryBrowserTitle}>{title}</Text>
        <View style={styles.categoryBrowserSearch}>
          <Search color="#888" size={20} />
          <TextInput
            style={styles.categoryBrowserInput}
            placeholder={`Search ${title}...`}
            placeholderTextColor="#666"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
        <Text style={styles.categoryBrowserCount}>{filteredItems.length} items</Text>
      </View>

      {/* Category Pills */}
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false} 
        style={styles.categoryBrowserPillsScroll}
        contentContainerStyle={styles.categoryBrowserPills}
      >
        {displayCategories.slice(0, 20).map((cat) => (
          <TVPressable
            key={cat.id}
            style={[styles.categoryBrowserPill, selectedCategory === cat.id && styles.categoryBrowserPillActive]}
            onPress={() => setSelectedCategory(cat.id)}
          >
            <Text style={[styles.categoryBrowserPillText, selectedCategory === cat.id && styles.categoryBrowserPillTextActive]}>
              {cat.name}
            </Text>
          </TVPressable>
        ))}
      </ScrollView>

      {/* Content Grid */}
      <FlatList
        horizontal
        data={filteredItems}
        keyExtractor={(item) => item.id.toString()}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryBrowserContent}
        renderItem={({ item }) => (
          <TVPressable
            style={styles.categoryBrowserItem}
            onPress={() => type === 'channel' ? onPlay?.(item, 'live') : onItemPress?.(item)}
            onFocus={() => onItemFocus?.(item)}
          >
            <Image source={{ uri: item.logo }} style={styles.categoryBrowserImage} />
            <LinearGradient colors={['transparent', 'rgba(8,8,10,0.95)']} style={styles.categoryBrowserGradient}>
              <Text style={styles.categoryBrowserItemName} numberOfLines={2}>{item.name}</Text>
              {item.rating && <Text style={styles.categoryBrowserItemRating}>{item.rating} ★</Text>}
              <Text style={styles.categoryBrowserItemGroup}>{typeof item.group === 'string' ? item.group : ''}</Text>
            </LinearGradient>
            {type === 'channel' && (
              <View style={styles.categoryBrowserLiveBadge}>
                <View style={styles.categoryBrowserLiveDot} />
                <Text style={styles.categoryBrowserLiveText}>LIVE</Text>
              </View>
            )}
          </TVPressable>
        )}
        ListEmptyComponent={
          <View style={styles.categoryBrowserEmpty}>
            <Text style={styles.categoryBrowserEmptyText}>No items found</Text>
          </View>
        }
      />
    </View>
  );
};

// --- Search & Category Browser ---
const SearchBrowser = ({ content, onPlay, onClose, onSelectItem }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('live');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const { width, height } = useScreenDimensions();

  const tabs = [
    { key: 'live', label: 'Live TV', categories: content?.liveCategories || [], items: content?.channels || [] },
    { key: 'vod', label: 'Movies', categories: content?.vodCategories || [], items: content?.movies || [] },
    { key: 'series', label: 'Series', categories: content?.seriesCategories || [], items: content?.series || [] },
  ];

  const currentTab = tabs.find(t => t.key === activeTab);
  const categories = [{ id: 'all', name: 'All' }, ...(currentTab?.categories || [])];
  
  // Filter items by search and category
  const filteredItems = (currentTab?.items || []).filter(item => {
    const matchesSearch = searchQuery === '' || 
      item.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === 'all' || 
      item.group === selectedCategory || 
      item.group?.toString() === selectedCategory?.toString();
    return matchesSearch && matchesCategory;
  });

  // Extract unique groups from items for fallback categories
  const itemGroups = [...new Set((currentTab?.items || []).map(i => i.group).filter(Boolean))];
  const displayCategories = categories.length > 1 ? categories : 
    [{ id: 'all', name: 'All' }, ...itemGroups.map(g => ({ id: g, name: g }))];

  return (
    <Modal visible={true} animationType="slide" onRequestClose={onClose}>
      <View style={styles.searchContainer}>
        <LinearGradient colors={['#08080c', '#0c0c12']} style={StyleSheet.absoluteFill} />
        
        {/* Header */}
        <View style={styles.searchHeader}>
          <TVPressable style={styles.searchCloseBtn} onPress={onClose}>
            <X color="white" size={28} />
          </TVPressable>
          
          {/* Search Input */}
          <View style={styles.searchInputContainer}>
            <Search color="#888" size={24} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search..."
              placeholderTextColor="#666"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
            />
            {searchQuery !== '' && (
              <TVPressable onPress={() => setSearchQuery('')}>
                <X color="#888" size={20} />
              </TVPressable>
            )}
          </View>
          
          {/* Content Type Tabs */}
          <View style={styles.searchTabs}>
            {tabs.map((tab) => (
              <TVPressable
                key={tab.key}
                style={[styles.searchTab, activeTab === tab.key && styles.searchTabActive]}
                onPress={() => { setActiveTab(tab.key); setSelectedCategory('all'); }}
              >
                <Text style={[styles.searchTabText, activeTab === tab.key && styles.searchTabTextActive]}>
                  {tab.label}
                </Text>
                <Text style={styles.searchTabCount}>{tab.items.length}</Text>
              </TVPressable>
            ))}
          </View>
        </View>

        {/* Category Pills */}
        <View style={styles.categoryPillsContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryPills}>
            {displayCategories.map((cat) => (
              <TVPressable
                key={cat.id}
                style={[styles.categoryPill, selectedCategory === cat.id && styles.categoryPillActive]}
                onPress={() => setSelectedCategory(cat.id)}
              >
                <Text style={[styles.categoryPillText, selectedCategory === cat.id && styles.categoryPillTextActive]}>
                  {cat.name}
                </Text>
              </TVPressable>
            ))}
          </ScrollView>
        </View>

        {/* Results Count */}
        <View style={styles.searchResultsHeader}>
          <Text style={styles.searchResultsCount}>
            {filteredItems.length} {activeTab === 'live' ? 'Channels' : activeTab === 'vod' ? 'Movies' : 'Series'}
            {selectedCategory !== 'all' && ` in ${displayCategories.find(c => c.id === selectedCategory)?.name || selectedCategory}`}
          </Text>
        </View>

        {/* Results Grid */}
        <View style={styles.searchResultsGrid}>
          <FlatList
            data={filteredItems}
            numColumns={6}
            keyExtractor={(item) => item.id.toString()}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.searchGridContent}
            renderItem={({ item, index }) => (
              <TVPressable
                style={styles.searchResultItem}
                onPress={() => {
                  if (activeTab === 'live') {
                    onPlay(item, 'live');
                    onClose();
                  } else {
                    onSelectItem(item, activeTab === 'series' ? 'series' : 'movie');
                    onClose();
                  }
                }}
              >
                <Image source={{ uri: item.logo }} style={styles.searchResultImage} />
                <LinearGradient colors={['transparent', 'rgba(8,8,10,0.95)']} style={styles.searchResultGradient}>
                  <Text style={styles.searchResultName} numberOfLines={2}>{item.name}</Text>
                  {item.rating && <Text style={styles.searchResultRating}>{item.rating} ★</Text>}
                  <Text style={styles.searchResultGroup}>{item.group}</Text>
                </LinearGradient>
                {activeTab === 'live' && (
                  <View style={styles.searchLiveBadge}>
                    <View style={styles.searchLiveDot} />
                    <Text style={styles.searchLiveText}>LIVE</Text>
                  </View>
                )}
              </TVPressable>
            )}
            ListEmptyComponent={
              <View style={styles.searchEmpty}>
                <Search color="#444" size={60} />
                <Text style={styles.searchEmptyText}>No results found</Text>
                <Text style={styles.searchEmptySubtext}>Try a different search or category</Text>
              </View>
            }
          />
        </View>
      </View>
    </Modal>
  );
};

// --- Category Surfer ---
const CategorySurfer = ({ content, onPlay, onClose }) => {
  const [activeCategory, setActiveCategory] = useState('live');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const { width, height } = useScreenDimensions();

  const categories = [
    { key: 'live', label: 'Live TV', icon: Radio, data: content?.channels || [] },
    { key: 'vod', label: 'Movies', icon: Film, data: content?.movies || [] },
    { key: 'series', label: 'Series', icon: Tv, data: content?.series || [] },
  ];

  const currentCategory = categories.find(c => c.key === activeCategory);
  const currentItems = currentCategory?.data || [];
  const selectedItem = currentItems[selectedIndex];

  const handleCategoryChange = (key) => {
    setActiveCategory(key);
    setSelectedIndex(0);
  };

  return (
    <Modal visible={true} animationType="slide" onRequestClose={onClose}>
      <View style={styles.surferContainer}>
        <LinearGradient colors={['#08080c', '#0a0a10', '#06060a']} style={StyleSheet.absoluteFill} />
        
        {/* Header with categories */}
        <View style={styles.surferHeader}>
          <TVPressable style={styles.surferCloseBtn} onPress={onClose}>
            <X color="white" size={28} />
          </TVPressable>
          <Text style={styles.surferTitle}>Channel Surfer</Text>
          <View style={styles.surferCategories}>
            {categories.map((cat) => (
              <TVPressable
                key={cat.key}
                style={[styles.surferCategoryTab, activeCategory === cat.key && styles.surferCategoryTabActive]}
                onPress={() => handleCategoryChange(cat.key)}
              >
                <cat.icon color={activeCategory === cat.key ? '#e50914' : '#888'} size={24} />
                <Text style={[styles.surferCategoryText, activeCategory === cat.key && styles.surferCategoryTextActive]}>
                  {cat.label}
                </Text>
                <Text style={styles.surferCategoryCount}>{cat.data.length}</Text>
              </TVPressable>
            ))}
          </View>
        </View>

        {/* Main content area */}
        <View style={styles.surferContent}>
          {/* Preview area */}
          <View style={[styles.surferPreview, { height: height * 0.4 }]}>
            {selectedItem && (
              <>
                {selectedItem.url && activeCategory === 'live' ? (
                  <Video
                    source={{ uri: selectedItem.url }}
                    style={StyleSheet.absoluteFill}
                    resizeMode={ResizeMode.COVER}
                    shouldPlay
                    isMuted
                  />
                ) : (
                  <Image source={{ uri: selectedItem.logo }} style={styles.surferPreviewImage} />
                )}
                <LinearGradient colors={['transparent', 'rgba(8,8,10,0.95)']} style={styles.surferPreviewGradient}>
                  <View style={styles.surferPreviewInfo}>
                    <Text style={styles.surferPreviewNumber}>{selectedIndex + 1} / {currentItems.length}</Text>
                    <Text style={styles.surferPreviewName}>{selectedItem.name}</Text>
                    {selectedItem.description && (
                      <Text style={styles.surferPreviewDesc} numberOfLines={2}>{selectedItem.description}</Text>
                    )}
                    <TVPressable 
                      style={styles.surferPlayBtn} 
                      onPress={() => { onPlay(selectedItem, activeCategory); onClose(); }}
                    >
                      <Play fill="black" color="black" size={24} />
                      <Text style={styles.surferPlayText}>Play</Text>
                    </TVPressable>
                  </View>
                </LinearGradient>
              </>
            )}
          </View>

          {/* Channel grid */}
          <View style={styles.surferGrid}>
            <FlatList
              data={currentItems}
              numColumns={5}
              keyExtractor={(item) => item.id.toString()}
              showsVerticalScrollIndicator={false}
              renderItem={({ item, index }) => (
                <TVPressable
                  style={[styles.surferGridItem, selectedIndex === index && styles.surferGridItemActive]}
                  onPress={() => { onPlay(item, activeCategory); onClose(); }}
                  onFocus={() => setSelectedIndex(index)}
                >
                  <Image source={{ uri: item.logo }} style={styles.surferGridImage} />
                  <View style={styles.surferGridInfo}>
                    <Text style={styles.surferGridNum}>{index + 1}</Text>
                    <Text style={styles.surferGridName} numberOfLines={1}>{item.name}</Text>
                  </View>
                </TVPressable>
              )}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

// --- TV Sidebar ---
const TVSidebar = ({ activeTab, onTabChange, expanded, onExpandChange }) => {
  const tabs = [
    { key: 'home', icon: Tv, label: 'Home' },
    { key: 'search', icon: Search, label: 'Search' },
    { key: 'surfer', icon: Radio, label: 'Surfer' },
    { key: 'live', icon: Play, label: 'Live TV' },
    { key: 'movies', icon: Film, label: 'Movies' },
    { key: 'series', icon: Tv, label: 'Series' },
    { key: 'favorites', icon: Heart, label: 'My List' },
  ];

  return (
    <View style={[styles.tvSidebar, expanded && styles.tvSidebarExpanded]}>
      {tabs.map((tab) => (
        <TVPressable
          key={tab.key}
          style={[styles.tvSidebarItem, activeTab === tab.key && styles.tvSidebarItemActive]}
          onPress={() => onTabChange(tab.key)}
          onFocus={() => onExpandChange(true)}
        >
          <tab.icon color={activeTab === tab.key ? '#e50914' : '#888'} size={28} />
          {expanded && (
            <Text style={[styles.tvSidebarLabel, activeTab === tab.key && styles.tvSidebarLabelActive]}>
              {tab.label}
            </Text>
          )}
        </TVPressable>
      ))}
      
      <View style={{ flex: 1 }} />
      
      <TVPressable style={styles.tvSidebarItem} onPress={() => onTabChange('logout')}>
        <LogOut color="#888" size={28} />
        {expanded && <Text style={styles.tvSidebarLabel}>Exit</Text>}
      </TVPressable>
    </View>
  );
};

// --- TV Hero ---
const TVHero = ({ item, onPlay }) => {
  const { height } = useScreenDimensions();
  
  if (!item) return null;

  return (
    <View style={[styles.tvHero, { height: height * 0.55 }]}>
      <Video
        source={{ uri: item.url }}
        style={StyleSheet.absoluteFill}
        resizeMode={ResizeMode.COVER}
        shouldPlay
        isMuted
        isLooping
      />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.4)', 'rgba(8,8,10,0.98)']} style={styles.tvHeroGradient}>
        <View style={styles.tvHeroContent}>
          <Text style={styles.tvHeroTitle}>{item.name}</Text>
          {item.description && <Text numberOfLines={3} style={styles.tvHeroDesc}>{item.description}</Text>}
          <View style={styles.tvHeroMeta}>
            {item.rating && <Text style={styles.tvHeroRating}>{item.rating} ★</Text>}
            {item.year && <Text style={styles.tvHeroYear}>{item.year}</Text>}
            {item.group && <Text style={styles.tvHeroGenre}>{item.group}</Text>}
          </View>
          <View style={styles.tvHeroActions}>
            <TVPressable style={styles.tvHeroPlayBtn} focusedStyle={styles.tvHeroPlayBtnFocused} onPress={() => onPlay(item, 'vod')}>
              <Play fill="black" color="black" size={28} />
              <Text style={styles.tvHeroPlayText}>Play</Text>
            </TVPressable>
            <TVPressable style={styles.tvHeroInfoBtn}>
              <Heart color="white" size={24} />
              <Text style={styles.tvHeroInfoText}>My List</Text>
            </TVPressable>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
};

// --- TV Detail Modal ---
const TVDetailModal = ({ item, type, category, onClose, onPlay, isFavorite, toggleFavorite }) => {
  const { width, height } = useScreenDimensions();
  
  if (!item) return null;

  return (
    <Modal visible={true} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.tvModalOverlay}>
        <View style={[styles.tvModalContent, { width: width * 0.85, height: height * 0.85 }]}>
          <Image source={{ uri: item.logo }} style={styles.tvModalBg} blurRadius={20} />
          <View style={styles.tvModalInner}>
            <TVPressable style={styles.tvModalClose} onPress={onClose}>
              <X color="white" size={28} />
            </TVPressable>

            <View style={styles.tvModalLayout}>
              <Image source={{ uri: item.logo }} style={styles.tvModalPoster} />
              <View style={styles.tvModalDetails}>
                <Text style={styles.tvModalTitle}>{item.name}</Text>
                <View style={styles.tvModalMeta}>
                  {item.rating && <Text style={styles.tvModalRating}>{item.rating} ★</Text>}
                  {item.year && <Text style={styles.tvModalYear}>{item.year}</Text>}
                  {item.group && <Text style={styles.tvModalGenre}>{item.group}</Text>}
                </View>
                <Text style={styles.tvModalDesc} numberOfLines={4}>{item.description}</Text>

                <View style={styles.tvModalActions}>
                  <TVPressable style={styles.tvModalPlayBtn} focusedStyle={styles.tvModalPlayBtnFocused} onPress={() => onPlay(item, category)}>
                    <Play fill="black" color="black" size={24} />
                    <Text style={styles.tvModalPlayText}>Play</Text>
                  </TVPressable>
                  <TVPressable style={styles.tvModalFavBtn} onPress={() => toggleFavorite(item.id)}>
                    <Heart fill={isFavorite ? '#e50914' : 'transparent'} color={isFavorite ? '#e50914' : 'white'} size={24} />
                    <Text style={styles.tvModalFavText}>{isFavorite ? 'In My List' : 'Add to List'}</Text>
                  </TVPressable>
                </View>

                {type === 'series' && item.seasons && (
                  <View style={styles.tvModalEpisodes}>
                    <Text style={styles.tvModalEpisodesTitle}>Episodes</Text>
                    <FlatList
                      horizontal
                      data={item.seasons[0]?.episodes || []}
                      keyExtractor={(ep, idx) => idx.toString()}
                      renderItem={({ item: ep, index }) => (
                        <TVPressable style={styles.tvEpisodeCard} onPress={() => onPlay({ ...item, url: ep.url }, 'series')}>
                          <Text style={styles.tvEpisodeNum}>E{index + 1}</Text>
                          <Text style={styles.tvEpisodeTitle}>{ep.name}</Text>
                        </TVPressable>
                      )}
                    />
                  </View>
                )}
              </View>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

// --- Main TV App ---
export default function TVApp() {
  const [content, setContent] = useState(null);
  const [epg, setEpg] = useState({});
  const [tab, setTab] = useState('home');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [favorites, setFavorites] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedType, setSelectedType] = useState(null);
  const [playingItem, setPlayingItem] = useState(null);
  const [playingCategory, setPlayingCategory] = useState(null);
  const [heroItem, setHeroItem] = useState(null);
  const [showCategorySurfer, setShowCategorySurfer] = useState(false);
  const [showSearch, setShowSearch] = useState(false);

  useEffect(() => {
    if (content?.channels) {
      setEpg(NetworkManager.generateMockEPG(content.channels));
      if (content.movies?.length > 0) {
        setHeroItem(content.movies[0]);
      }
    }
  }, [content]);

  const toggleFavorite = (id) => {
    setFavorites(prev => prev.includes(id) ? prev.filter(f => f !== id) : [...prev, id]);
  };

  const handleTabChange = (newTab) => {
    if (newTab === 'logout') {
      setContent(null);
    } else if (newTab === 'surfer') {
      setShowCategorySurfer(true);
    } else if (newTab === 'search') {
      setShowSearch(true);
    } else {
      setTab(newTab);
    }
  };

  const handlePlay = (item, category = null) => {
    setSelectedItem(null);
    setPlayingItem(item);
    setPlayingCategory(category);
  };

  if (!content) return <TVLoginScreen onLogin={setContent} />;
  if (playingItem) return (
    <TVVideoPlayer 
      item={playingItem} 
      onClose={() => { setPlayingItem(null); setPlayingCategory(null); }}
      allContent={content}
      currentCategory={playingCategory}
      onChannelChange={(newItem, category) => {
        setPlayingItem(newItem);
        setPlayingCategory(category);
      }}
    />
  );

  return (
    <View style={styles.container}>
      <StatusBar hidden />
      
      {showCategorySurfer && (
        <CategorySurfer
          content={content}
          onPlay={handlePlay}
          onClose={() => setShowCategorySurfer(false)}
        />
      )}
      
      {showSearch && (
        <SearchBrowser
          content={content}
          onPlay={handlePlay}
          onClose={() => setShowSearch(false)}
          onSelectItem={(item, type) => { setSelectedItem(item); setSelectedType(type); }}
        />
      )}
      
      <TVSidebar
        activeTab={tab}
        onTabChange={handleTabChange}
        expanded={sidebarExpanded}
        onExpandChange={setSidebarExpanded}
      />

      <View style={[styles.tvMain, sidebarExpanded && styles.tvMainShifted]}>
        <ScrollView showsVerticalScrollIndicator={false} onScrollBeginDrag={() => setSidebarExpanded(false)}>
          {tab === 'home' && <TVHero item={heroItem} onPlay={handlePlay} />}

          {/* Home Tab - Show rows */}
          {tab === 'home' && (
            <>
              <TVChannelRow
                channels={content.channels}
                epg={epg}
                onChannelPress={(item) => handlePlay(item, 'live')}
                onChannelFocus={(item) => setHeroItem(item)}
              />
              <TVContentRow
                title="Movies"
                items={content.movies}
                type="poster"
                onItemPress={(item) => { setSelectedItem(item); setSelectedType('movie'); }}
                onItemFocus={(item) => setHeroItem(item)}
              />
              <TVContentRow
                title="TV Series"
                items={content.series}
                type="poster"
                onItemPress={(item) => { setSelectedItem(item); setSelectedType('series'); }}
                onItemFocus={(item) => setHeroItem(item)}
              />
            </>
          )}

          {/* Live Tab - Full browser with categories */}
          {tab === 'live' && (
            <CategoryContentBrowser
              title="Live TV"
              items={content.channels}
              categories={content.liveCategories}
              type="channel"
              onPlay={handlePlay}
            />
          )}

          {/* Movies Tab - Full browser with categories */}
          {tab === 'movies' && (
            <CategoryContentBrowser
              title="Movies"
              items={content.movies}
              categories={content.vodCategories}
              type="movie"
              onItemPress={(item) => { setSelectedItem(item); setSelectedType('movie'); }}
            />
          )}

          {/* Series Tab - Full browser with categories */}
          {tab === 'series' && (
            <CategoryContentBrowser
              title="TV Series"
              items={content.series}
              categories={content.seriesCategories}
              type="series"
              onItemPress={(item) => { setSelectedItem(item); setSelectedType('series'); }}
            />
          )}

          {tab === 'favorites' && (
            <View style={styles.tvFavoritesContainer}>
              <Text style={styles.tvFavoritesTitle}>My List</Text>
              {favorites.length === 0 ? (
                <Text style={styles.tvFavoritesEmpty}>No items in your list yet.</Text>
              ) : (
                <TVContentRow
                  title=""
                  items={[...content.movies, ...content.series].filter(i => favorites.includes(i.id))}
                  type="poster"
                  onItemPress={(item) => { setSelectedItem(item); setSelectedType(item.seasons ? 'series' : 'movie'); }}
                />
              )}
            </View>
          )}

          <View style={{ height: 100 }} />
        </ScrollView>
      </View>

      {selectedItem && (
        <TVDetailModal
          item={selectedItem}
          type={selectedType}
          category={selectedType === 'movie' ? 'vod' : 'series'}
          onClose={() => setSelectedItem(null)}
          onPlay={handlePlay}
          isFavorite={favorites.includes(selectedItem.id)}
          toggleFavorite={toggleFavorite}
        />
      )}
    </View>
  );
}

// --- Styles ---
const styles = StyleSheet.create({
  // Base
  container: { flex: 1, flexDirection: 'row', backgroundColor: '#08080a' },
  focused: { transform: [{ scale: 1.05 }], borderWidth: 2, borderColor: '#e50914', shadowColor: '#e50914', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 15 },

  // Login - Clean, centered design
  tvLoginLayout: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 120 },
  tvLoginBranding: { flex: 1, paddingRight: 100 },
  tvBrandTitle: { color: '#e50914', fontSize: 80, fontWeight: '800', letterSpacing: -2 },
  tvBrandSubtitle: { color: '#ffffff', fontSize: 32, fontWeight: '300', marginTop: 8, letterSpacing: 1 },
  tvBrandDesc: { color: 'rgba(255,255,255,0.5)', fontSize: 18, marginTop: 24, lineHeight: 28, maxWidth: 400 },
  tvLoginCard: { width: 480, backgroundColor: 'rgba(20,20,24,0.98)', padding: 48, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  tvLoginTitle: { color: '#ffffff', fontSize: 28, fontWeight: '600', marginBottom: 36, textAlign: 'center' },
  tvInputContainer: { marginBottom: 20, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.03)', overflow: 'hidden' },
  tvInputFocused: { borderColor: '#e50914', backgroundColor: 'rgba(229,9,20,0.05)' },
  tvInputLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 12, fontWeight: '500', paddingHorizontal: 20, paddingTop: 14, textTransform: 'uppercase', letterSpacing: 1 },
  tvInput: { color: '#ffffff', fontSize: 18, padding: 20, paddingTop: 8 },
  tvButton: { backgroundColor: '#e50914', padding: 20, borderRadius: 12, alignItems: 'center', marginTop: 24 },
  tvButtonFocused: { backgroundColor: '#ff2020', transform: [{ scale: 1.02 }], shadowColor: '#e50914', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 16 },
  tvButtonText: { color: '#ffffff', fontSize: 18, fontWeight: '700', letterSpacing: 0.5 },

  // Sidebar - Minimal, elegant
  tvSidebar: { width: SIDEBAR_WIDTH, backgroundColor: 'rgba(12,12,14,0.98)', paddingVertical: 40, paddingHorizontal: 8, borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.05)' },
  tvSidebarExpanded: { width: SIDEBAR_EXPANDED },
  tvSidebarItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 24, borderRadius: 14, marginBottom: 4 },
  tvSidebarItemActive: { backgroundColor: 'rgba(229,9,20,0.12)' },
  tvSidebarLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 16, marginLeft: 16, fontWeight: '500' },
  tvSidebarLabelActive: { color: '#e50914', fontWeight: '600' },

  // Main content area
  tvMain: { flex: 1 },
  tvMainShifted: { marginLeft: SIDEBAR_EXPANDED - SIDEBAR_WIDTH },

  // Hero - Cinematic, immersive
  tvHero: { position: 'relative' },
  tvHeroGradient: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', paddingHorizontal: 80, paddingBottom: 60 },
  tvHeroContent: { maxWidth: 680 },
  tvHeroTitle: { color: '#ffffff', fontSize: 64, fontWeight: '800', marginBottom: 16, letterSpacing: -1, textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 8 },
  tvHeroDesc: { color: 'rgba(255,255,255,0.75)', fontSize: 18, lineHeight: 28, marginBottom: 20 },
  tvHeroMeta: { flexDirection: 'row', alignItems: 'center', marginBottom: 28 },
  tvHeroRating: { color: '#4ade80', fontSize: 16, fontWeight: '700', marginRight: 24, backgroundColor: 'rgba(74,222,128,0.12)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  tvHeroYear: { color: 'rgba(255,255,255,0.6)', fontSize: 16, marginRight: 24, fontWeight: '500' },
  tvHeroGenre: { color: 'rgba(255,255,255,0.6)', fontSize: 16, fontWeight: '500' },
  tvHeroActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  tvHeroPlayBtn: { flexDirection: 'row', backgroundColor: '#ffffff', paddingHorizontal: 32, paddingVertical: 16, borderRadius: 10, alignItems: 'center' },
  tvHeroPlayBtnFocused: { transform: [{ scale: 1.05 }], backgroundColor: '#e50914', shadowColor: '#e50914', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 20 },
  tvHeroPlayText: { color: '#000000', fontSize: 18, fontWeight: '700', marginLeft: 10 },
  tvHeroInfoBtn: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.15)', paddingHorizontal: 28, paddingVertical: 16, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  tvHeroInfoText: { color: '#ffffff', fontSize: 18, fontWeight: '600', marginLeft: 10 },

  // Content Rows - Clean, consistent spacing
  tvRow: { marginTop: 40, paddingLeft: 80 },
  tvRowTitle: { color: '#ffffff', fontSize: 24, fontWeight: '700', marginBottom: 24, letterSpacing: -0.5 },
  tvRowContent: { paddingRight: 80 },
  tvCard: { marginRight: 16, borderRadius: 12, overflow: 'hidden', backgroundColor: '#141416' },
  tvCardImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  tvCardGradient: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 16, paddingTop: 60 },
  tvCardTitle: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  tvCardMeta: { color: 'rgba(255,255,255,0.5)', fontSize: 13, marginTop: 4, fontWeight: '500' },

  // Channel Cards - Sleek, modern
  tvChannelCard: { height: CHANNEL_ROW_HEIGHT, marginRight: 16, borderRadius: 14, backgroundColor: '#141416', overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  tvChannelContent: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: 16 },
  tvChannelLogo: { width: 72, height: 72, resizeMode: 'contain', borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.95)' },
  tvChannelInfo: { flex: 1, marginLeft: 16 },
  tvChannelName: { color: '#ffffff', fontSize: 18, fontWeight: '600' },
  tvChannelProgram: { color: 'rgba(255,255,255,0.5)', fontSize: 14, marginTop: 4, fontWeight: '400' },
  tvLiveBadge: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  tvLiveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#e50914', marginRight: 6 },
  tvLiveText: { color: '#e50914', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },

  // Favorites
  tvFavoritesContainer: { padding: 80 },
  tvFavoritesTitle: { color: '#ffffff', fontSize: 40, fontWeight: '700', marginBottom: 40, letterSpacing: -1 },
  tvFavoritesEmpty: { color: 'rgba(255,255,255,0.3)', fontSize: 20, textAlign: 'center', marginTop: 100, fontWeight: '400' },

  // Video Player - Minimal, immersive
  tvPlayerContainer: { flex: 1, backgroundColor: '#000000' },
  tvPlayerOverlay: { ...StyleSheet.absoluteFillObject },
  tvPlayerTop: { flexDirection: 'row', alignItems: 'center', padding: 40 },
  tvPlayerBackBtn: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)' },
  tvPlayerBtnText: { color: '#ffffff', fontSize: 16, marginLeft: 8, fontWeight: '500' },
  tvPlayerTitle: { color: '#ffffff', fontSize: 22, marginLeft: 24, fontWeight: '600' },
  tvPlayerCenter: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  tvPlayerPlayBtn: { width: 88, height: 88, borderRadius: 44, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)' },
  tvPlayerListBtn: { padding: 16, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)' },

  // Detail Modal - Premium feel
  tvModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center', alignItems: 'center' },
  tvModalContent: { borderRadius: 24, overflow: 'hidden', backgroundColor: '#0c0c0e', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  tvModalBg: { ...StyleSheet.absoluteFillObject, opacity: 0.2 },
  tvModalInner: { flex: 1, padding: 48 },
  tvModalClose: { position: 'absolute', top: 24, right: 24, padding: 14, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.1)', zIndex: 10 },
  tvModalLayout: { flex: 1, flexDirection: 'row' },
  tvModalPoster: { width: 300, height: 450, borderRadius: 16, resizeMode: 'cover', backgroundColor: '#1a1a1e' },
  tvModalDetails: { flex: 1, marginLeft: 48, justifyContent: 'center' },
  tvModalTitle: { color: '#ffffff', fontSize: 44, fontWeight: '700', marginBottom: 16, letterSpacing: -1 },
  tvModalMeta: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  tvModalRating: { color: '#4ade80', fontSize: 18, fontWeight: '700', marginRight: 24, backgroundColor: 'rgba(74,222,128,0.12)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  tvModalYear: { color: 'rgba(255,255,255,0.6)', fontSize: 18, marginRight: 24, fontWeight: '500' },
  tvModalGenre: { color: 'rgba(255,255,255,0.6)', fontSize: 18, fontWeight: '500' },
  tvModalDesc: { color: 'rgba(255,255,255,0.7)', fontSize: 17, lineHeight: 28, marginBottom: 36 },
  tvModalActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  tvModalPlayBtn: { flexDirection: 'row', backgroundColor: '#ffffff', paddingHorizontal: 36, paddingVertical: 18, borderRadius: 10, alignItems: 'center' },
  tvModalPlayBtnFocused: { backgroundColor: '#e50914', transform: [{ scale: 1.03 }], shadowColor: '#e50914', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 16 },
  tvModalPlayText: { color: '#000000', fontSize: 18, fontWeight: '700', marginLeft: 10 },
  tvModalFavBtn: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: 28, paddingVertical: 18, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  tvModalFavText: { color: '#ffffff', fontSize: 16, fontWeight: '600', marginLeft: 10 },
  tvModalEpisodes: { marginTop: 48 },
  tvModalEpisodesTitle: { color: '#ffffff', fontSize: 20, fontWeight: '600', marginBottom: 20, letterSpacing: -0.5 },
  tvEpisodeCard: { width: 180, padding: 20, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, marginRight: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  tvEpisodeNum: { color: 'rgba(255,255,255,0.4)', fontSize: 13, marginBottom: 6, fontWeight: '500' },
  tvEpisodeTitle: { color: '#ffffff', fontSize: 15, fontWeight: '600' },

  // Channel Surfing - Sleek overlay
  channelInfoOverlay: { position: 'absolute', top: 0, left: 0, right: 0, height: 160 },
  channelInfoGradient: { flex: 1, justifyContent: 'flex-start', paddingTop: 48, paddingHorizontal: 48 },
  channelInfoContent: { flexDirection: 'row', alignItems: 'center' },
  channelInfoLogo: { width: 72, height: 72, borderRadius: 14, marginRight: 20, backgroundColor: '#1a1a1e' },
  channelInfoText: { flex: 1 },
  channelInfoNumber: { color: 'rgba(255,255,255,0.5)', fontSize: 14, fontWeight: '500' },
  channelInfoName: { color: '#ffffff', fontSize: 28, fontWeight: '700', marginTop: 4 },
  channelInfoCategory: { color: '#e50914', fontSize: 13, fontWeight: '600', marginTop: 6, textTransform: 'uppercase', letterSpacing: 1 },

  channelListSidebar: { position: 'absolute', right: 0, top: 0, width: 420, backgroundColor: 'rgba(8,8,10,0.98)', paddingTop: 48, borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.08)' },
  channelListHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingBottom: 24, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  channelListTitle: { color: '#ffffff', fontSize: 22, fontWeight: '700' },
  channelListItem: { flexDirection: 'row', alignItems: 'center', padding: 16, marginHorizontal: 12, marginVertical: 4, borderRadius: 12 },
  channelListItemActive: { backgroundColor: 'rgba(229,9,20,0.15)' },
  channelListItemLogo: { width: 48, height: 48, borderRadius: 10, marginRight: 14, backgroundColor: '#1a1a1e' },
  channelListItemInfo: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  channelListItemNum: { color: 'rgba(255,255,255,0.4)', fontSize: 15, width: 40, fontWeight: '500' },
  channelListItemName: { color: '#ffffff', fontSize: 16, flex: 1, fontWeight: '500' },

  channelControls: { position: 'absolute', right: 48, top: '50%', marginTop: -100, alignItems: 'center' },
  channelBtn: { alignItems: 'center', padding: 16, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 14, marginVertical: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  channelBtnText: { color: '#ffffff', fontSize: 13, marginTop: 6, fontWeight: '600' },
  channelIndicator: { alignItems: 'center', marginVertical: 12 },
  channelIndicatorText: { color: '#ffffff', fontSize: 32, fontWeight: '700' },
  channelIndicatorTotal: { color: 'rgba(255,255,255,0.4)', fontSize: 14, fontWeight: '500' },

  // Category Surfer - Modern grid
  surferContainer: { flex: 1, backgroundColor: '#08080a' },
  surferHeader: { paddingTop: 48, paddingHorizontal: 48 },
  surferCloseBtn: { position: 'absolute', top: 48, right: 48, zIndex: 10, padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)' },
  surferTitle: { color: '#ffffff', fontSize: 36, fontWeight: '700', marginBottom: 28, letterSpacing: -1 },
  surferCategories: { flexDirection: 'row', gap: 12 },
  surferCategoryTab: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 24, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'transparent' },
  surferCategoryTabActive: { backgroundColor: 'rgba(229,9,20,0.12)', borderColor: 'rgba(229,9,20,0.3)' },
  surferCategoryText: { color: 'rgba(255,255,255,0.5)', fontSize: 16, marginLeft: 10, fontWeight: '500' },
  surferCategoryTextActive: { color: '#ffffff', fontWeight: '600' },
  surferCategoryCount: { color: 'rgba(255,255,255,0.3)', fontSize: 13, marginLeft: 8, fontWeight: '500' },

  surferContent: { flex: 1, paddingHorizontal: 48 },
  surferPreview: { marginTop: 24, borderRadius: 20, overflow: 'hidden', backgroundColor: '#141416' },
  surferPreviewImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  surferPreviewGradient: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 180, justifyContent: 'flex-end', padding: 28 },
  surferPreviewInfo: { flexDirection: 'row', alignItems: 'center' },
  surferPreviewNumber: { color: '#e50914', fontSize: 22, fontWeight: '700', marginRight: 24 },
  surferPreviewName: { color: '#ffffff', fontSize: 26, fontWeight: '700', flex: 1 },
  surferPreviewDesc: { color: 'rgba(255,255,255,0.7)', fontSize: 15, marginTop: 8, maxWidth: 500 },
  surferPlayBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ffffff', paddingVertical: 14, paddingHorizontal: 28, borderRadius: 10, marginLeft: 24 },
  surferPlayText: { color: '#000000', fontSize: 16, fontWeight: '700', marginLeft: 8 },

  surferGrid: { flex: 1, marginTop: 24 },
  surferGridItem: { flex: 1, margin: 8, borderRadius: 14, overflow: 'hidden', backgroundColor: '#141416', maxWidth: '18%' },
  surferGridItemActive: { borderWidth: 2, borderColor: '#e50914', shadowColor: '#e50914', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.4, shadowRadius: 12 },
  surferGridImage: { width: '100%', aspectRatio: 1.5, resizeMode: 'cover' },
  surferGridInfo: { flexDirection: 'row', alignItems: 'center', padding: 12 },
  surferGridNum: { color: '#e50914', fontSize: 13, fontWeight: '700', marginRight: 8 },
  surferGridName: { color: '#ffffff', fontSize: 13, flex: 1, fontWeight: '500' },

  // Search Browser - Clean, functional
  searchContainer: { flex: 1, backgroundColor: '#08080a' },
  searchHeader: { paddingTop: 48, paddingHorizontal: 48 },
  searchCloseBtn: { position: 'absolute', top: 48, right: 48, zIndex: 10, padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)' },
  
  searchInputContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 14, paddingHorizontal: 24, paddingVertical: 18, marginBottom: 28, maxWidth: 560, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  searchInput: { flex: 1, color: '#ffffff', fontSize: 20, marginLeft: 16 },
  
  searchTabs: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  searchTab: { paddingVertical: 14, paddingHorizontal: 28, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', flexDirection: 'row', alignItems: 'center' },
  searchTabActive: { backgroundColor: 'rgba(229,9,20,0.12)' },
  searchTabText: { color: 'rgba(255,255,255,0.5)', fontSize: 16, fontWeight: '500' },
  searchTabTextActive: { color: '#ffffff', fontWeight: '600' },
  searchTabCount: { color: 'rgba(255,255,255,0.3)', fontSize: 13, marginLeft: 8, fontWeight: '500' },

  categoryPillsContainer: { paddingHorizontal: 48, marginBottom: 20 },
  categoryPills: { flexDirection: 'row', gap: 10 },
  categoryPill: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'transparent' },
  categoryPillActive: { backgroundColor: 'rgba(229,9,20,0.12)', borderColor: 'rgba(229,9,20,0.4)' },
  categoryPillText: { color: 'rgba(255,255,255,0.5)', fontSize: 14, fontWeight: '500' },
  categoryPillTextActive: { color: '#ffffff', fontWeight: '600' },

  searchResultsHeader: { paddingHorizontal: 48, marginBottom: 16 },
  searchResultsCount: { color: 'rgba(255,255,255,0.4)', fontSize: 15, fontWeight: '500' },

  searchResultsGrid: { flex: 1, paddingHorizontal: 40 },
  searchGridContent: { paddingBottom: 48 },
  searchResultItem: { flex: 1, margin: 8, borderRadius: 14, overflow: 'hidden', backgroundColor: '#141416', maxWidth: '15%', aspectRatio: 0.7 },
  searchResultImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  searchResultGradient: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 12 },
  searchResultName: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  searchResultRating: { color: '#4ade80', fontSize: 12, marginTop: 4, fontWeight: '600' },
  searchResultGroup: { color: 'rgba(255,255,255,0.4)', fontSize: 11, marginTop: 2, fontWeight: '500' },
  
  searchLiveBadge: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(229,9,20,0.95)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  searchLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#ffffff', marginRight: 5 },
  searchLiveText: { color: '#ffffff', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },

  searchEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 120 },
  searchEmptyText: { color: 'rgba(255,255,255,0.4)', fontSize: 22, marginTop: 24, fontWeight: '500' },
  searchEmptySubtext: { color: 'rgba(255,255,255,0.25)', fontSize: 16, marginTop: 8 },

  // Category Browser - Consistent with search
  categoryBrowserContainer: { marginTop: 32, paddingBottom: 24 },
  categoryBrowserHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 80, marginBottom: 20 },
  categoryBrowserTitle: { color: '#ffffff', fontSize: 28, fontWeight: '700', marginRight: 32, letterSpacing: -0.5 },
  categoryBrowserSearch: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, width: 280, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  categoryBrowserInput: { flex: 1, color: '#ffffff', fontSize: 15, marginLeft: 10 },
  categoryBrowserCount: { color: 'rgba(255,255,255,0.4)', fontSize: 14, marginLeft: 'auto', fontWeight: '500' },

  categoryBrowserPillsScroll: { marginBottom: 20 },
  categoryBrowserPills: { paddingHorizontal: 80, gap: 10 },
  categoryBrowserPill: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'transparent' },
  categoryBrowserPillActive: { backgroundColor: 'rgba(229,9,20,0.12)', borderColor: 'rgba(229,9,20,0.4)' },
  categoryBrowserPillText: { color: 'rgba(255,255,255,0.5)', fontSize: 14, fontWeight: '500' },
  categoryBrowserPillTextActive: { color: '#ffffff', fontWeight: '600' },

  categoryBrowserContent: { paddingHorizontal: 72 },
  categoryBrowserItem: { width: 200, height: 300, marginHorizontal: 8, borderRadius: 14, overflow: 'hidden', backgroundColor: '#141416' },
  categoryBrowserImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  categoryBrowserGradient: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 14 },
  categoryBrowserItemName: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  categoryBrowserItemRating: { color: '#4ade80', fontSize: 12, marginTop: 4, fontWeight: '600' },
  categoryBrowserItemGroup: { color: 'rgba(255,255,255,0.4)', fontSize: 11, marginTop: 2, fontWeight: '500' },
  
  categoryBrowserLiveBadge: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(229,9,20,0.95)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  categoryBrowserLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#ffffff', marginRight: 5 },
  categoryBrowserLiveText: { color: '#ffffff', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },

  categoryBrowserEmpty: { padding: 48, alignItems: 'center' },
  categoryBrowserEmptyText: { color: 'rgba(255,255,255,0.3)', fontSize: 15, fontWeight: '500' },

});