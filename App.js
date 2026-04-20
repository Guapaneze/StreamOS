import React, { useState, useEffect, useMemo } from 'react';
import { 
  StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView, 
  Image, Dimensions, FlatList, StatusBar, Modal, Alert, ActivityIndicator 
} from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Tv, Film, Play, LogOut, Heart, X, Info } from 'lucide-react-native';

// --- Constants ---
const { width, height } = Dimensions.get('window');
const HOUR_WIDTH = 200;
const CHANNEL_HEIGHT = 70;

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
    liveCategories: [{ id: 'sports', name: 'Sports' }, { id: 'news', name: 'News' }, { id: 'entertainment', name: 'Entertainment' }],
    vodCategories: [{ id: 'action', name: 'Action' }, { id: 'drama', name: 'Drama' }, { id: 'comedy', name: 'Comedy' }],
    seriesCategories: [{ id: 'drama', name: 'Drama' }, { id: 'fantasy', name: 'Fantasy' }, { id: 'thriller', name: 'Thriller' }],
    channels: [
      { id: 1, name: "Sky Sports Main Event", logo: "https://upload.wikimedia.org/wikipedia/en/thumb/c/c8/Sky_Sports_Main_Event.svg/1200px-Sky_Sports_Main_Event.svg.png", group: "Sports", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 2, name: "CNN International", logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b1/CNN.svg/1200px-CNN.svg.png", group: "News", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 3, name: "Discovery Channel", logo: "https://upload.wikimedia.org/wikipedia/en/thumb/f/f6/Discovery_Channel_logo.svg/1200px-Discovery_Channel_logo.svg.png", group: "Documentary", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 4, name: "HBO", logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/d/de/HBO_logo.svg/1200px-HBO_logo.svg.png", group: "Movies", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
    ],
    movies: [
      { id: 101, name: "Dune: Part Two", logo: "https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg", group: "Action", rating: "8.5", description: "Paul Atreides unites with Chani and the Fremen while on a warpath of revenge against the conspirators who destroyed his family.", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
      { id: 102, name: "Oppenheimer", logo: "https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg", group: "Drama", rating: "8.9", description: "The story of American scientist J. Robert Oppenheimer and his role in the development of the atomic bomb.", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
    ],
    series: [
      { 
        id: 201, name: "Breaking Bad", logo: "https://image.tmdb.org/t/p/w500/ggFHVNu6YYI5L9pCfOacjizRGt.jpg", group: "Drama", rating: "9.5", description: "A high school chemistry teacher diagnosed with inoperable lung cancer turns to manufacturing and selling methamphetamine.",
        seasons: [
          { name: "Season 1", episodes: [{ name: "Pilot", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" }] }
        ]
      },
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

// --- Components ---

const LoginScreen = ({ onLogin }) => {
  const [server, setServer] = useState('http://line.mytv.com');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!server || !username || !password) return Alert.alert("Error", "Fill all fields");
    setLoading(true);
    const data = await NetworkManager.fetchXtream(server, username, password);
    onLogin(data);
    setLoading(false);
  };

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#1e1b4b', '#000000']} style={StyleSheet.absoluteFill} />
      <View style={styles.loginCard}>
        <Text style={styles.loginTitle}>StreamOS</Text>
        <Text style={styles.loginSubtitle}>Universal IPTV Player</Text>
        
        <TextInput 
          style={styles.input} 
          value={server} 
          onChangeText={setServer} 
          placeholder="Server URL" 
          placeholderTextColor="#888" 
          autoCapitalize="none"
        />
        <TextInput 
          style={styles.input} 
          value={username} 
          onChangeText={setUsername} 
          placeholder="Username" 
          placeholderTextColor="#888" 
          autoCapitalize="none"
        />
        <TextInput 
          style={styles.input} 
          value={password} 
          onChangeText={setPassword} 
          placeholder="Password" 
          placeholderTextColor="#888" 
          secureTextEntry 
        />
        
        <TouchableOpacity style={styles.button} onPress={handleLogin} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Sign In</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const VideoPlayerModal = ({ item, onClose }) => {
  return (
    <Modal visible={true} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'black' }}>
        <Video
          source={{ uri: item.url }}
          style={{ width: '100%', height: '100%' }}
          resizeMode={ResizeMode.CONTAIN}
          shouldPlay
          useNativeControls
        />
        <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
          <X color="white" size={24} />
        </TouchableOpacity>
      </View>
    </Modal>
  );
};

const VodDetailModal = ({ item, type, onClose, toggleFavorite, isFavorite }) => {
  const [play, setPlay] = useState(false);

  if (play) return <VideoPlayerModal item={item} onClose={() => setPlay(false)} />;

  return (
    <Modal visible={true} animationType="fade" transparent onRequestClose={onClose}>
      <BlurView intensity={90} tint="dark" style={styles.modalContainer}>
        <ScrollView>
          <View style={styles.modalContent}>
            <TouchableOpacity style={styles.modalClose} onPress={onClose}>
              <X color="white" size={24} />
            </TouchableOpacity>
            
            <Image source={{ uri: item.logo || 'https://via.placeholder.com/300' }} style={styles.modalImage} />
            
            <Text numberOfLines={2} style={styles.modalTitle}>{item.name}</Text>
            <View style={styles.metaRow}>
              <Text style={styles.matchText}>{item.rating} Match</Text>
              <Text style={styles.groupText}>{item.group}</Text>
            </View>
            
            <Text style={styles.descText}>{item.description}</Text>
            
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.playBtn} onPress={() => setPlay(true)}>
                <Play fill="black" color="black" size={20} />
                <Text style={styles.playBtnText}>Play</Text>
              </TouchableOpacity>
              
              <TouchableOpacity style={styles.favBtn} onPress={() => toggleFavorite(item.id)}>
                <Heart fill={isFavorite ? 'white' : 'transparent'} color="white" size={24} />
                <Text style={styles.favBtnText}>My List</Text>
              </TouchableOpacity>
            </View>

            {type === 'series' && item.seasons && (
              <View style={{ marginTop: 20 }}>
                <Text style={styles.sectionHeader}>Episodes</Text>
                {item.seasons[0].episodes.map((ep, idx) => (
                  <TouchableOpacity key={idx} style={styles.episodeRow} onPress={() => setPlay(true)}>
                    <Text style={styles.episodeNum}>{idx + 1}</Text>
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.episodeTitle}>{ep.name}</Text>
                      <Text style={styles.episodeDur}>45m</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      </BlurView>
    </Modal>
  );
};

const GuideScreen = ({ channels, epg, favorites, toggleFavorite }) => {
  const [selectedChannel, setSelectedChannel] = useState(channels[0]);
  const [play, setPlay] = useState(false);
  
  const currentProgram = epg[selectedChannel?.id]?.find(p => new Date() >= p.start && new Date() < p.end);
  const isFav = selectedChannel ? favorites.includes(selectedChannel.id) : false;

  // Render Time Ruler
  const renderTimeRuler = () => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.timeRuler}>
      <View style={{ width: 80 }} />
      {Array.from({ length: 24 }).map((_, i) => (
        <View key={i} style={styles.timeSlot}>
          <Text style={styles.timeText}>{i}:00</Text>
        </View>
      ))}
    </ScrollView>
  );

  return (
    <View style={{ flex: 1 }}>
      {play && <VideoPlayerModal item={selectedChannel} onClose={() => setPlay(false)} />}
      
      {/* Spotlight Preview */}
      <View style={styles.spotlight}>
        <Video
          source={{ uri: selectedChannel?.url }}
          style={StyleSheet.absoluteFill}
          resizeMode={ResizeMode.COVER}
          shouldPlay
          isMuted
          isLooping
        />
        <LinearGradient colors={['transparent', '#000']} style={styles.spotlightGradient}>
          <Text numberOfLines={1} style={styles.spotlightTitle}>{selectedChannel?.name}</Text>
          <Text numberOfLines={1} style={styles.programTitle}>{currentProgram?.title || "Live Stream"}</Text>
          <Text numberOfLines={2} style={styles.programDesc}>{currentProgram?.description || "Watch live streaming coverage."}</Text>
          
          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.playBtn} onPress={() => setPlay(true)}>
              <Play fill="black" color="black" size={20} />
              <Text style={styles.playBtnText}>Watch Live</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.favBtn} onPress={() => toggleFavorite(selectedChannel.id)}>
              <Heart fill={isFav ? 'white' : 'transparent'} color="white" size={24} />
            </TouchableOpacity>
          </View>
        </LinearGradient>
      </View>

      {/* EPG Grid */}
      <View style={{ flex: 1 }}>
        {renderTimeRuler()}
        <FlatList
          data={channels}
          keyExtractor={item => item.id.toString()}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.channelRow} onPress={() => setSelectedChannel(item)}>
              <View style={styles.channelLogoContainer}>
                <Image source={{ uri: item.logo || 'https://via.placeholder.com/40' }} style={styles.channelLogo} />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {epg[item.id]?.map(prog => (
                  <View key={prog.id} style={[styles.programCell, { width: (prog.duration / 60) * HOUR_WIDTH }]}>
                    <Text numberOfLines={1} style={styles.cellTitle}>{prog.title}</Text>
                    <Text style={styles.cellTime}>
                      {prog.start.getHours()}:{String(prog.start.getMinutes()).padStart(2, '0')}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            </TouchableOpacity>
          )}
        />
      </View>
    </View>
  );
};

const VodGrid = ({ items, type, favorites, toggleFavorite }) => {
  const [selected, setSelected] = useState(null);

  return (
    <View style={{ flex: 1, padding: 10 }}>
      {selected && (
        <VodDetailModal 
          item={selected} 
          type={type} 
          onClose={() => setSelected(null)} 
          favorites={favorites} 
          toggleFavorite={toggleFavorite} 
          isFavorite={favorites.includes(selected.id)}
        />
      )}
      <FlatList
        data={items}
        numColumns={3}
        keyExtractor={item => item.id.toString()}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.vodCard} onPress={() => setSelected(item)}>
            <Image source={{ uri: item.logo || 'https://via.placeholder.com/300' }} style={styles.vodImage} />
            {favorites.includes(item.id) && (
              <View style={styles.cardFavIcon}><Heart fill="red" color="red" size={12} /></View>
            )}
          </TouchableOpacity>
        )}
      />
    </View>
  );
};

export default function App() {
  const [content, setContent] = useState(null);
  const [epg, setEpg] = useState({});
  const [tab, setTab] = useState('live');
  const [favorites, setFavorites] = useState([]);

  useEffect(() => {
    if (content?.channels) {
      setEpg(NetworkManager.generateMockEPG(content.channels));
    }
  }, [content]);

  const toggleFavorite = (id) => {
    setFavorites(prev => prev.includes(id) ? prev.filter(f => f !== id) : [...prev, id]);
  };

  if (!content) return <LoginScreen onLogin={setContent} />;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <View style={{ flex: 1 }}>
        {tab === 'live' && <GuideScreen channels={content.channels} epg={epg} favorites={favorites} toggleFavorite={toggleFavorite} />}
        {tab === 'movies' && <VodGrid items={content.movies} type="movie" favorites={favorites} toggleFavorite={toggleFavorite} />}
        {tab === 'series' && <VodGrid items={content.series} type="series" favorites={favorites} toggleFavorite={toggleFavorite} />}
        {tab === 'favorites' && (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ color: 'white', fontSize: 18 }}>My List ({favorites.length})</Text>
          </View>
        )}
      </View>

      {/* Tab Bar */}
      <View style={styles.tabBar}>
        {[
          { key: 'live', icon: Tv, label: 'Live TV' },
          { key: 'movies', icon: Film, label: 'Movies' },
          { key: 'series', icon: Play, label: 'Series' },
          { key: 'favorites', icon: Heart, label: 'My List' },
          { key: 'logout', icon: LogOut, label: 'Exit' }
        ].map(t => (
          <TouchableOpacity 
            key={t.key} 
            style={styles.tabItem} 
            onPress={() => t.key === 'logout' ? setContent(null) : setTab(t.key)}
          >
            <t.icon color={tab === t.key ? '#e50914' : '#71717a'} size={24} />
            <Text style={[styles.tabLabel, tab === t.key && styles.tabLabelActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  // Login
  loginCard: { width: '88%', alignSelf: 'center', marginTop: height * 0.22, backgroundColor: 'rgba(22,22,26,0.92)', padding: 32, borderRadius: 28, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', shadowColor: '#000', shadowOffset: { width: 0, height: 20 }, shadowOpacity: 0.5, shadowRadius: 40 },
  loginTitle: { color: 'white', fontSize: 36, fontWeight: '700', textAlign: 'center', letterSpacing: -1 },
  loginSubtitle: { color: 'rgba(255,255,255,0.5)', textAlign: 'center', marginBottom: 32, marginTop: 8, fontSize: 16, letterSpacing: -0.2 },
  input: { backgroundColor: 'rgba(255,255,255,0.08)', color: 'white', padding: 18, borderRadius: 14, marginBottom: 14, fontSize: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  button: { backgroundColor: '#e50914', padding: 18, borderRadius: 14, alignItems: 'center', shadowColor: '#e50914', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 16 },
  buttonText: { color: 'white', fontWeight: '700', fontSize: 17, letterSpacing: -0.3 },
  
  // Spotlight
  spotlight: { height: height * 0.42, width: '100%', position: 'relative' },
  spotlightGradient: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 24, paddingTop: 120 },
  spotlightTitle: { color: 'white', fontSize: 34, fontWeight: '700', letterSpacing: -0.8 },
  programTitle: { color: 'rgba(255,255,255,0.85)', fontSize: 18, marginBottom: 6, marginTop: 6, fontWeight: '500' },
  programDesc: { color: 'rgba(255,255,255,0.55)', fontSize: 13, marginBottom: 18, lineHeight: 18 },
  actionRow: { flexDirection: 'row', alignItems: 'center' },
  playBtn: { flexDirection: 'row', backgroundColor: 'white', paddingHorizontal: 24, paddingVertical: 14, borderRadius: 12, alignItems: 'center', marginRight: 16, shadowColor: '#fff', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 12 },
  playBtnText: { color: 'black', fontWeight: '700', marginLeft: 8, fontSize: 16, letterSpacing: -0.3 },
  favBtn: { padding: 14, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  
  // Guide
  timeRuler: { height: 44, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)', backgroundColor: 'rgba(18,18,22,0.95)' },
  timeSlot: { width: HOUR_WIDTH, paddingLeft: 14, justifyContent: 'center' },
  timeText: { color: 'rgba(255,255,255,0.4)', fontSize: 12, fontWeight: '500' },
  channelRow: { flexDirection: 'row', height: CHANNEL_HEIGHT, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' },
  channelLogoContainer: { width: 80, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(18,18,22,0.98)', borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.08)' },
  channelLogo: { width: 48, height: 48, resizeMode: 'contain', borderRadius: 10 },
  programCell: { justifyContent: 'center', padding: 12, borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.06)', backgroundColor: 'rgba(28,28,35,0.8)' },
  cellTitle: { color: '#fff', fontSize: 14, fontWeight: '600', letterSpacing: -0.2 },
  cellTime: { color: 'rgba(255,255,255,0.4)', fontSize: 11, marginTop: 2, fontWeight: '500' },
  
  // VOD
  vodCard: { flex: 1/3, aspectRatio: 2/3, margin: 6, borderRadius: 14, overflow: 'hidden', shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 16 },
  vodImage: { width: '100%', height: '100%', borderRadius: 14, backgroundColor: 'rgba(28,28,35,0.9)' },
  cardFavIcon: { position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 14, padding: 6 },
  
  // Modal
  modalContainer: { flex: 1, paddingTop: 50 },
  modalContent: { padding: 24 },
  modalClose: { position: 'absolute', top: 0, right: 24, zIndex: 10, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 24, padding: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  modalImage: { width: '100%', aspectRatio: 16/9, borderRadius: 18, backgroundColor: 'rgba(28,28,35,0.9)' },
  modalTitle: { color: 'white', fontSize: 30, fontWeight: '700', marginTop: 20, letterSpacing: -0.8 },
  metaRow: { flexDirection: 'row', marginVertical: 12, alignItems: 'center' },
  matchText: { color: '#34d399', fontWeight: '700', marginRight: 14, fontSize: 15, backgroundColor: 'rgba(52,211,153,0.12)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  groupText: { color: 'rgba(255,255,255,0.5)', fontSize: 15 },
  descText: { color: 'rgba(255,255,255,0.65)', lineHeight: 24, marginBottom: 24, fontSize: 15 },
  favBtnText: { color: 'white', marginLeft: 8, fontWeight: '600', fontSize: 15 },
  sectionHeader: { color: 'white', fontSize: 20, fontWeight: '700', marginBottom: 14, letterSpacing: -0.3 },
  episodeRow: { flexDirection: 'row', paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)', alignItems: 'center' },
  episodeNum: { color: 'rgba(255,255,255,0.4)', width: 36, fontSize: 17, fontWeight: '600' },
  episodeTitle: { color: 'white', fontWeight: '600', fontSize: 16, letterSpacing: -0.2 },
  episodeDur: { color: 'rgba(255,255,255,0.4)', fontSize: 13, marginTop: 2 },
  
  // Player
  closeBtn: { position: 'absolute', top: 48, left: 24, padding: 12, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 24 },
  
  // Tab Bar
  tabBar: { flexDirection: 'row', backgroundColor: 'rgba(18,18,22,0.98)', paddingBottom: 28, paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)', shadowColor: '#000', shadowOffset: { width: 0, height: -8 }, shadowOpacity: 0.2, shadowRadius: 16 },
  tabItem: { flex: 1, alignItems: 'center' },
  tabLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 10, marginTop: 6, fontWeight: '500' },
  tabLabelActive: { color: '#e50914', fontWeight: '600' },
});