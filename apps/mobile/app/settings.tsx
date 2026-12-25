import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useLoopTheme, type LoopTheme, type ThemePreference } from '../src/theme';
import {
  clearAuthToken,
  getServerConfig,
  hasStoredAuthToken,
  saveServerConfig,
  checkHostHealth,
  flushOfflineOutbox,
} from '../src/api/client';
import {
  listDeadLetterMutations,
  listOfflineMutations,
  purgeDeadLetterMutations,
  retryDeadLetterMutation,
} from '../src/db/offlineQueue';
import { registerDeviceForPushNotifications } from '../src/notifications/push';

const THEME_OPTIONS: ReadonlyArray<{ key: ThemePreference; label: string }> = [
  { key: 'system', label: '跟随系统' },
  { key: 'light', label: '纸感浅色' },
  { key: 'dark', label: '夜间深色' },
];

export default function SettingsScreen() {
  const { theme, preference, setPreference } = useLoopTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const [hostUrl, setHostUrl] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [statusText, setStatusText] = useState('未检测');
  const [pushStatus, setPushStatus] = useState('未注册');
  const [pendingCount, setPendingCount] = useState(0);
  const [deadLetterCount, setDeadLetterCount] = useState(0);

  const loadMeta = useCallback(async () => {
    const [cfg, stored, pending, dead] = await Promise.all([
      getServerConfig(),
      hasStoredAuthToken(),
      listOfflineMutations({ includeDeadLetter: false }),
      listDeadLetterMutations(),
    ]);
    setHostUrl(cfg.hostUrl);
    setHasToken(stored);
    setPendingCount(pending.length);
    setDeadLetterCount(dead.length);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadMeta();
    }, [loadMeta])
  );

  const handleSaveAndTest = async () => {
    const nextToken = tokenInput.trim() ? tokenInput.trim() : undefined;
    await saveServerConfig(hostUrl, nextToken);
    if (nextToken) {
      setTokenInput('');
      setHasToken(true);
    }
    const res = await checkHostHealth();
    if (res.ok) {
      setStatusText(`连接成功！版本 ${res.version || 'v3.6'} · 延迟 ${res.latencyMs}ms`);
    } else {
      setStatusText(`无法连接主机（耗时 ${res.latencyMs}ms），请检查 Tailscale 组网或端口`);
    }
  };

  const handleClearToken = async () => {
    await clearAuthToken();
    setHasToken(false);
    setTokenInput('');
    Alert.alert('已清除访问令牌', '已从系统 SecureStore 安全删除保存的令牌。');
  };

  const handleRegisterPush = async () => {
    const res = await registerDeviceForPushNotifications();
    if (res.ok) {
      setPushStatus(`已注册：${res.pushToken}`);
      Alert.alert('推送注册成功', '家里主机产生待审批提案或哨兵预警时将直接推送到本机。');
    } else {
      setPushStatus(`未启用：${res.reason}`);
      Alert.alert('推送提示', res.reason || '注册未完成');
    }
  };

  const handleFlushQueue = async () => {
    const res = await flushOfflineOutbox({ ignoreBackoff: true });
    await loadMeta();
    Alert.alert(
      '离线队列同步完成',
      `成功补传 ${res.flushed} 条，剩余待重试 ${res.remaining} 条，新增死信 ${res.deadLettered} 条。`
    );
  };

  const handleRetryDeadLetter = async () => {
    const count = await retryDeadLetterMutation();
    if (count > 0) {
      await flushOfflineOutbox({ ignoreBackoff: true });
    }
    await loadMeta();
    Alert.alert('死信重试已执行', `已将 ${count} 条死信重新入队并尝试同步。`);
  };

  const handlePurgeDeadLetter = () => {
    if (deadLetterCount === 0) return;
    Alert.alert('清空死信队列', `确认永久删除 ${deadLetterCount} 条失败记录及本地附件副本？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '确认清空',
        style: 'destructive',
        onPress: () => {
          void purgeDeadLetterMutations().then(loadMeta);
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>1. 家里常开主机地址（Tailscale / 局域网）</Text>
        <Text style={styles.hint}>
          推荐填 Tailscale MagicDNS 或分配 IP，例：http://100.x.y.z:3891 或 https://home-pc.tailnet.ts.net
        </Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="http://100.x.y.z:3891"
          placeholderTextColor={theme.ink4}
          value={hostUrl}
          onChangeText={setHostUrl}
        />

        <View style={styles.rowBetween}>
          <Text style={styles.title}>2. 访问令牌（SecureStore 加密存储）</Text>
          <Text style={[styles.badge, { color: hasToken ? theme.ok : theme.ink3 }]}>
            {hasToken ? '已加密保存令牌' : '未设置'}
          </Text>
        </View>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          placeholder={hasToken ? '留空保持不变，输入新令牌将覆盖' : '输入 WORKPLATFORM_AUTH_TOKEN'}
          placeholderTextColor={theme.ink4}
          value={tokenInput}
          onChangeText={setTokenInput}
        />

        <View style={styles.btnRow}>
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: theme.ok, flex: 1 }]}
            onPress={handleSaveAndTest}
          >
            <Text style={styles.btnText}>保存并测试连接</Text>
          </TouchableOpacity>
          {hasToken ? (
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: theme.errSoft }]}
              onPress={handleClearToken}
            >
              <Text style={[styles.btnText, { color: theme.err }]}>清除令牌</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={styles.status}>状态：{statusText}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>3. 外观主题（Loop 设计系统）</Text>
        <View style={styles.themeRow}>
          {THEME_OPTIONS.map((opt) => {
            const active = preference === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                style={[styles.themeChip, active && styles.themeChipActive]}
                onPress={() => void setPreference(opt.key)}
              >
                <Text style={[styles.themeChipText, active && { color: theme.accentInk }]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>4. 审批与主动哨兵推送（Expo Push）</Text>
        <TouchableOpacity
          style={[styles.btn, { backgroundColor: theme.cobalt }]}
          onPress={handleRegisterPush}
        >
          <Text style={styles.btnText}>向家里主机注册本机推送令牌</Text>
        </TouchableOpacity>
        <Text style={styles.status}>{pushStatus}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>5. 本地离线 Outbox 队列</Text>
        <Text style={styles.hint}>
          待补传：{pendingCount} 条 · 死信（超过重试上限或业务 4xx）：{deadLetterCount} 条
        </Text>
        <TouchableOpacity
          style={[styles.btn, { backgroundColor: theme.warn }]}
          onPress={handleFlushQueue}
        >
          <Text style={styles.btnText}>立即重试补传（忽略退避）</Text>
        </TouchableOpacity>
        {deadLetterCount > 0 ? (
          <View style={styles.btnRow}>
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: theme.surface3, flex: 1 }]}
              onPress={handleRetryDeadLetter}
            >
              <Text style={[styles.btnText, { color: theme.ink }]}>重放死信</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: theme.errSoft }]}
              onPress={handlePurgeDeadLetter}
            >
              <Text style={[styles.btnText, { color: theme.err }]}>清空死信</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

function makeStyles(theme: LoopTheme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    content: { padding: 16, gap: 14 },
    card: {
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 12,
      padding: 14,
      gap: 10,
    },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    title: { fontSize: 14, fontWeight: '700', color: theme.ink },
    badge: {
      fontSize: 11,
      fontWeight: '600',
      backgroundColor: theme.surface3,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      overflow: 'hidden',
    },
    hint: { fontSize: 12, color: theme.ink3, lineHeight: 17 },
    input: {
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 8,
      padding: 10,
      fontSize: 13.5,
      color: theme.ink,
      backgroundColor: theme.surface2,
    },
    btnRow: { flexDirection: 'row', gap: 8 },
    btn: { paddingVertical: 11, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center' },
    btnText: { color: theme.white, fontWeight: '700', fontSize: 13 },
    status: { fontSize: 12, color: theme.ink3 },
    themeRow: { flexDirection: 'row', gap: 8 },
    themeChip: {
      flex: 1,
      paddingVertical: 9,
      borderRadius: 8,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: theme.line2,
      backgroundColor: theme.surface2,
    },
    themeChipActive: {
      backgroundColor: theme.accent,
      borderColor: theme.accent,
    },
    themeChipText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: theme.ink,
    },
  });
}
