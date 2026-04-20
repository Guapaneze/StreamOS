import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Tv, Smartphone } from 'lucide-react-native';
import MobileApp from '../App';
import TVApp from '../App.tv';

const { width } = Dimensions.get('window');

// Auto-detect TV and go straight to TV mode
const isTV = Platform.isTV || Platform.OS === 'android';

export default function Index() {
  // On TV devices, skip selection and go directly to TV mode
  const [mode, setMode] = useState(isTV ? 'tv' : null); // null = selection, 'mobile', 'tv'

  if (mode === 'mobile') return <MobileApp />;
  if (mode === 'tv') return <TVApp />;

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#1e1b4b', '#000000']} style={StyleSheet.absoluteFill} />
      
      <Text style={styles.title}>StreamOS</Text>
      <Text style={styles.subtitle}>Choose your experience</Text>
      
      <View style={styles.options}>
        <TouchableOpacity style={styles.option} onPress={() => setMode('mobile')}>
          <View style={styles.iconContainer}>
            <Smartphone color="#fff" size={48} />
          </View>
          <Text style={styles.optionTitle}>Mobile</Text>
          <Text style={styles.optionDesc}>Optimized for phones & tablets</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.option} onPress={() => setMode('tv')}>
          <View style={[styles.iconContainer, styles.iconContainerTV]}>
            <Tv color="#fff" size={48} />
          </View>
          <Text style={styles.optionTitle}>TV</Text>
          <Text style={styles.optionDesc}>Optimized for big screens</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  title: {
    color: '#e50914',
    fontSize: 56,
    fontWeight: '800',
    marginBottom: 12,
    letterSpacing: -2,
  },
  subtitle: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 18,
    marginBottom: 72,
    letterSpacing: -0.3,
    fontWeight: '400',
  },
  options: {
    flexDirection: width > 500 ? 'row' : 'column',
    gap: 24,
  },
  option: {
    backgroundColor: 'rgba(28,28,35,0.85)',
    padding: 44,
    borderRadius: 28,
    alignItems: 'center',
    width: 240,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.4,
    shadowRadius: 32,
  },
  iconContainer: {
    width: 100,
    height: 100,
    borderRadius: 28,
    backgroundColor: '#e50914',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
    shadowColor: '#e50914',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
  },
  iconContainerTV: {
    backgroundColor: '#3b82f6',
    shadowColor: '#3b82f6',
  },
  optionTitle: {
    color: '#fff',
    fontSize: 26,
    fontWeight: '700',
    marginBottom: 10,
    letterSpacing: -0.5,
  },
  optionDesc: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 14,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
});
