import React, { useCallback, useMemo, useState } from 'react';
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
import { useLoopTheme, type LoopTheme } from '../../src/theme';
import {
  fetchMobileHome,
  checkHostHealth,
  flushOfflineOutbox,
  confirmMemory,
} from '../../src/api/client';
import {
  listDeadLetterMutations,
  listOfflineMutations,
} from '../../src/db/offlineQueue';
import type { MobileHomePayload, SentinelAlertItem } from '../../src/types/api';

function severityColor(theme: LoopTheme, sev: SentinelAlertItem['severity']): string {
  if (sev === 'critical') return theme.err;
  if (sev === 'warning') return theme.warn;
  return theme.cobalt;
}

export default function TodayScreen() {
  const router = useRouter();
  const { theme } = useLoopTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const [data, setData] = useState<MobileHomePayload | null>(null);
  const [onlineInfo, setOnlineInfo] = useState<{ ok: boolean; latencyMs: number }>({
    ok: false,
    latencyMs: 0,
  });
  const [offlineCount, setOfflineCount] = useState(0);
  const [deadLetterCount, setDeadLetterCount] = useState(0);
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
      const [queued, dead] = await Promise.all([
        listOfflineMutations({ includeDeadLetter: false }),
        listDeadLetterMutations(),
      ]);
      setOfflineCount(queued.length);
      setDeadLetterCount(dead.length);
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
      await confirmMemory(memoryId, action);
      await loadAll();
    } catch (err) {
      Alert.alert('操作失败', (err as Error).message);
    }
  };

  const pendingProposalCount = Math.max(
    data?.pendingProposals?.length ?? 0,
    data?.counts.pendingApprovals ?? 0
  );
  const topProposalTitle =
    data?.pendingProposals?.[0]?.rationale || data?.pendingApprovals?.[0]?.title || '';
  const alerts = data?.sentinelAlerts ?? [];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadAll} />}
    >
      {/* 连接与离线队列状态栏 */}
      <View style={styles.statusRow}>
        <TouchableOpacity style={styles.pill} onPress={loadAll}>
          <View
            style={[
              styles.dot,
              { backgroundColor: onlineInfo.ok ? theme.ok : theme.err },
            ]}
          />
          <Text style={styles.pillText}>
            {onlineInfo.ok
              ? `家里主机在线 (${onlineInfo.latencyMs}ms)`
              : '主机离线 · 启用本地离线队列'}
          </Text>
        </TouchableOpacity>
        {offlineCount > 0 ? (
          <TouchableOpacity
            style={[styles.pill, { backgroundColor: theme.warnSoft, borderColor: theme.warn }]}
            onPress={() => router.push('/settings')}
          >
            <Text style={[styles.pillText, { color: theme.warn }]}>
              待补传 {offlineCount} 条
            </Text>
          </TouchableOpacity>
        ) : null}
        {deadLetterCount > 0 ? (
          <TouchableOpacity
            style={[styles.pill, { backgroundColor: theme.errSoft, borderColor: theme.err }]}
            onPress={() => router.push('/settings')}
          >
            <Text style={[styles.pillText, { color: theme.err }]}>
              死信 {deadLetterCount} 条 · 去处理
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* 待审批提案提醒横幅 */}
      {pendingProposalCount > 0 ? (
        <TouchableOpacity
          style={styles.approvalBanner}
          onPress={() => router.push('/(tabs)/approvals')}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerTitle}>
              你有 {pendingProposalCount} 项 AI 提案等待拍板
            </Text>
            {topProposalTitle ? (
              <Text style={styles.bannerSub} numberOfLines={1}>
                {topProposalTitle}
              </Text>
            ) : null}
          </View>
          <Text style={styles.bannerAction}>去审批 →</Text>
        </TouchableOpacity>
      ) : null}

      {/* 主动哨兵预警 */}
      {alerts.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>主动哨兵预警 ({alerts.length})</Text>
          {alerts.slice(0, 4).map((alt) => (
            <TouchableOpacity
              key={alt.dedupeKey}
              style={[
                styles.card,
                { borderLeftWidth: 4, borderLeftColor: severityColor(theme, alt.severity) },
              ]}
              onPress={() => router.push('/(tabs)/approvals')}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.badge, { color: severityColor(theme, alt.severity) }]}>
                  {alt.rule}
                </Text>
                {alt.displayCode ? <Text style={styles.code}>{alt.displayCode}</Text> : null}
              </View>
              <Text style={styles.cardTitle}>{alt.title}</Text>
              <Text style={styles.muted}>{alt.summary}</Text>
              <Text style={[styles.actionHint, { color: theme.accent }]}>
                建议：{alt.suggestedAction}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {/* 运行中重任务 */}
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
            <Text style={styles.muted}>暂无进行中任务，去「秒捕获」记录新灵感或推进收集箱。</Text>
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
          <Text style={styles.sectionTitle}>
            AI 沉淀经验待确认 ({data?.pendingMemories.length})
          </Text>
          {data?.pendingMemories.map((m) => (
            <View
              key={m.id}
              style={[styles.card, { borderLeftWidth: 4, borderLeftColor: theme.warn }]}
            >
              <Text style={styles.badge}>{m.scope}</Text>
              <Text style={styles.cardTitle}>{m.content}</Text>
              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: theme.ok }]}
                  onPress={() => handleConfirmMemory(m.id, 'confirm')}
                >
                  <Text style={styles.btnText}>确认记住</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: theme.surface3 }]}
                  onPress={() => handleConfirmMemory(m.id, 'reject')}
                >
                  <Text style={[styles.btnText, { color: theme.ink }]}>忽略</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

function makeStyles(theme: LoopTheme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    content: { padding: 16, gap: 14 },
    statusRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 99,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.line2,
    },
    dot: { width: 8, height: 8, borderRadius: 4 },
    pillText: { fontSize: 12, color: theme.ink, fontWeight: '600' },
    approvalBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.accent,
      padding: 14,
      borderRadius: 12,
      gap: 10,
    },
    bannerTitle: { color: theme.accentInk, fontSize: 15, fontWeight: '700' },
    bannerSub: { color: theme.accentInk, opacity: 0.88, fontSize: 12.5, marginTop: 3 },
    bannerAction: { color: theme.accentInk, fontWeight: '700', fontSize: 13 },
    section: { gap: 8 },
    sectionTitle: { fontSize: 12.5, fontWeight: '700', color: theme.ink3 },
    card: {
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 12,
      padding: 12,
      gap: 6,
    },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    code: { fontSize: 12, fontWeight: '700', color: theme.cobalt },
    badge: {
      fontSize: 11,
      color: theme.ink3,
      backgroundColor: theme.surface3,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 5,
      overflow: 'hidden',
    },
    cardTitle: { fontSize: 14, fontWeight: '600', color: theme.ink, lineHeight: 20 },
    muted: { fontSize: 12.5, color: theme.ink3, lineHeight: 18 },
    actionHint: { fontSize: 12, fontWeight: '600' },
    progressTrack: {
      height: 6,
      backgroundColor: theme.surface3,
      borderRadius: 99,
      overflow: 'hidden',
    },
    progressFill: { height: '100%', backgroundColor: theme.cobalt },
    btnRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
    btn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
    btnText: { color: theme.white, fontSize: 12, fontWeight: '600' },
  });
}
