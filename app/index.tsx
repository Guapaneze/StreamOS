import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Tv, Smartphone } from 'lucide-react-native';
import MobileApp from '../App';
import TVApp from '../App.tv';

const { width } = Dimensions.get('window');

export default function Index() {
  const [mode, setMode] = useState(null); // null = selection, 'mobile', 'tv'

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
    fontSize: 48,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  subtitle: {
    color: '#888',
    fontSize: 18,
    marginBottom: 60,
  },
  options: {
    flexDirection: width > 500 ? 'row' : 'column',
    gap: 30,
  },
  option: {
    backgroundColor: 'rgba(30,30,30,0.9)',
    padding: 40,
    borderRadius: 20,
    alignItems: 'center',
    width: 220,
  },
  iconContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#e50914',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  iconContainerTV: {
    backgroundColor: '#3b82f6',
  },
  optionTitle: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  optionDesc: {
    color: '#888',
    fontSize: 14,
    textAlign: 'center',
  },
});
