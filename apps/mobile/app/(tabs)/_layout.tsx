import React from 'react';
import { TouchableOpacity, Text } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useLoopTheme } from '../../src/theme';

export default function TabLayout() {
  const router = useRouter();
  const { theme } = useLoopTheme();

  const headerRight = () => (
    <TouchableOpacity
      onPress={() => router.push('/settings')}
      style={{
        marginRight: 14,
        paddingHorizontal: 10,
        paddingVertical: 5,
        backgroundColor: theme.surface3,
        borderWidth: 1,
        borderColor: theme.line2,
        borderRadius: 8,
      }}
    >
      <Text style={{ fontSize: 12.5, fontWeight: '600', color: theme.ink }}>主机设置</Text>
    </TouchableOpacity>
  );

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.ink3,
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.line2,
        },
        headerStyle: { backgroundColor: theme.surface },
        headerTintColor: theme.ink,
        headerShadowVisible: false,
        headerRight,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '今日',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="today-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="capture"
        options={{
          title: '秒捕获',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="mic-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="approvals"
        options={{
          title: '审批',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="checkmark-circle-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="plugins"
        options={{
          title: '工坊卡片',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="grid-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
