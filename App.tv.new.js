import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView,
  Image, Dimensions, FlatList, StatusBar, Modal,
  Platform, ActivityIndicator, Pressable, useWindowDimensions
} from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import { LinearGradient } from 'expo-linear-gradient';
import { Tv, Film, Play, LogOut, Heart, X, Search } from 'lucide-react-native';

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
