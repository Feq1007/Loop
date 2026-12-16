import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  RefreshControl,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Colors } from '../../src/theme';
import {
  fetchMobileHome,
  checkHostHealth,
  flushOfflineOutbox,
  apiPost,
} from '../../src/api/client';
import { listOfflineMutations } from '../../src/db/offlineQueue';
import type { MobileHomePayload } from '../../src/types/api';

export default function TodayScreen() {
  const router = useRouter();
  const [data, setData] = useState<MobileHomePayload | null>(null);
  const [onlineInfo, setOnlineInfo] = useState<{ ok: boolean; latencyMs: number }>({
    ok: false,
    latencyMs: 0,
  });
  const [offlineCount, setOfflineCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const h = await checkHostHealth();
      setOnlineInfo({ ok: h.ok, latencyMs: h.latencyMs });
      if (h.ok) {
        await flushOfflineOutbox().catch(() => {});
        const home = await fetchMobileHome();
        setData(home);
      }
      const queued = await listOfflineMutations();
      setOfflineCount(queued.length);
    } catch (err) {
      Alert.alert('连接家里主机失败', (err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll])
  );

  const handleConfirmMemory = async (memoryId: string, action: 'confirm' | 'reject') => {
    try {
      await apiPost(`/api/v1/memories/${memoryId}/confirm`, { action });
      await loadAll();
    } catch (err) {
      Alert.alert('操作失败', (err as Error).message);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadAll} />}
    >
      {/* 连接与离线队列状态栏 */}
      <View style={styles.statusRow}>
        <View style={styles.pill}>
          <View style={[styles.dot, { backgroundColor: onlineInfo.ok ? Colors.pine : Colors.accent }]} />
          <Text style={styles.pillText}>
            {onlineInfo.ok ? `家里主机在线 (${onlineInfo.latencyMs}ms)` : '主机离线 · 启用本地离线队列'}
          </Text>
        </View>
        {offlineCount > 0 ? (
          <TouchableOpacity style={[styles.pill, { backgroundColor: Colors.pendingBg }]} onPress={loadAll}>
            <Text style={[styles.pillText, { color: Colors.ochre }]}>待补传 {offlineCount} 条</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* 待审批提醒横幅 */}
      {(data?.counts.pendingApprovals ?? 0) > 0 ? (
        <TouchableOpacity
          style={styles.approvalBanner}
          onPress={() => router.push('/(tabs)/approvals')}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerTitle}>
              你有 {data?.counts.pendingApprovals} 项 AI 提案等待拍板
            </Text>
            <Text style={styles.bannerSub} numberOfLines={1}>
              {data?.pendingApprovals[0]?.title}
            </Text>
          </View>
          <Text style={styles.bannerAction}>去审批 →</Text>
        </TouchableOpacity>
      ) : null}

      {/* 运行中重任务（下载/拉片/ASR） */}
      {(data?.runningJobs?.length ?? 0) > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>后台算力队列 ({data?.runningJobs.length})</Text>
          {data?.runningJobs.map((j) => (
            <View key={j.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{j.jobType}</Text>
                <Text style={styles.badge}>{j.progress}%</Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${j.progress}%` }]} />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {/* 今日焦点任务 */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>今日焦点任务 ({data?.todayFocus.length ?? 0})</Text>
        {!data?.todayFocus.length ? (
          <View style={styles.card}>
            <Text style={styles.muted}>暂无进行中任务，去「秒捕获」记录新灵感或转化收集箱。</Text>
          </View>
        ) : (
          data.todayFocus.map((t) => (
            <View key={t.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.code}>{t.displayCode}</Text>
                <Text style={styles.badge}>{t.categoryDir}</Text>
              </View>
              <Text style={styles.cardTitle}>{t.title}</Text>
              {t.progress ? <Text style={styles.muted}>{t.progress}</Text> : null}
            </View>
          ))
        )}
      </View>

      {/* 待确认候选记忆 */}
      {(data?.pendingMemories?.length ?? 0) > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>AI 沉淀经验待确认 ({data?.pendingMemories.length})</Text>
          {data?.pendingMemories.map((m) => (
            <View key={m.id} style={[styles.card, { borderLeftWidth: 4, borderLeftColor: Colors.ochre }]}>
              <Text style={styles.badge}>{m.scope}</Text>
              <Text style={styles.cardTitle}>{m.content}</Text>
              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: Colors.pine }]}
                  onPress={() => handleConfirmMemory(m.id, 'confirm')}
                >
                  <Text style={styles.btnText}>确认记住</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: Colors.surfaceWarm }]}
                  onPress={() => handleConfirmMemory(m.id, 'reject')}
                >
                  <Text style={[styles.btnText, { color: Colors.ink }]}>忽略</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: 16, gap: 14 },
  statusRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { fontSize: 12, color: Colors.ink, fontWeight: '600' },
  approvalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.accent,
    padding: 14,
    borderRadius: 12,
    gap: 10,
  },
  bannerTitle: { color: Colors.white, fontSize: 15, fontWeight: '700' },
  bannerSub: { color: '#ffece8', fontSize: 12.5, marginTop: 3 },
  bannerAction: { color: Colors.white, fontWeight: '700', fontSize: 13 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: Colors.muted, textTransform: 'uppercase' },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 12,
    gap: 6,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: { fontSize: 12, fontWeight: '700', color: Colors.cobalt },
  badge: { fontSize: 11, color: Colors.muted, backgroundColor: Colors.surfaceWarm, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4 },
  cardTitle: { fontSize: 14, fontWeight: '600', color: Colors.ink, lineHeight: 20 },
  muted: { fontSize: 12.5, color: Colors.muted },
  progressTrack: { height: 6, backgroundColor: Colors.surfaceWarm, borderRadius: 99, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: Colors.cobalt },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  btn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  btnText: { color: Colors.white, fontSize: 12, fontWeight: '600' },
});
