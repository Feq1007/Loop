import React, { useCallback, useState } from 'react';
import { ScrollView, RefreshControl, StyleSheet, Text, View, Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Colors } from '../../src/theme';
import { fetchMobileHome } from '../../src/api/client';
import { SduiCardView } from '../../src/components/SduiRenderer';
import type { SduiHubCard } from '../../src/types/api';

export default function PluginsScreen() {
  const router = useRouter();
  const [cards, setCards] = useState<SduiHubCard[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadCards = useCallback(async () => {
    setRefreshing(true);
    try {
      const home = await fetchMobileHome();
      setCards(home.pluginCards || []);
    } catch (err) {
      Alert.alert('加载插件卡片失败', (err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadCards();
    }, [loadCards])
  );

  const handleQuickAction = (route: string, pluginId: string) => {
    if (route.startsWith('/capture')) {
      router.push('/(tabs)/capture');
      return;
    }
    Alert.alert(`插件快捷动作 (${pluginId})`, `目标路由：${route}`);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadCards} />}
    >
      <Text style={styles.hint}>
        以下所有插件界面均由家里主机通过 Server-Driven UI (SDUI v1.0) 协议动态下发渲染，App 零硬编码。
      </Text>
      {cards.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.hint}>暂无已注册插件卡片，请检查主机连接。</Text>
        </View>
      ) : (
        cards.map((c) => (
          <SduiCardView key={c.pluginId} card={c} onQuickAction={handleQuickAction} />
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: 16 },
  hint: { fontSize: 12, color: Colors.muted, marginBottom: 12, lineHeight: 17 },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 14,
  },
});
