import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
} from 'react-native';
import { Colors } from '../src/theme';
import {
  getServerConfig,
  saveServerConfig,
  checkHostHealth,
  flushOfflineOutbox,
} from '../src/api/client';
import { listOfflineMutations } from '../src/db/offlineQueue';
import { registerDeviceForPushNotifications } from '../src/notifications/push';

export default function SettingsScreen() {
  const [hostUrl, setHostUrl] = useState('');
  const [authToken, setAuthToken] = useState('');
  const [statusText, setStatusText] = useState('未检测');
  const [pushStatus, setPushStatus] = useState('未注册');
  const [queueCount, setQueueCount] = useState(0);

  useEffect(() => {
    void (async () => {
      const cfg = await getServerConfig();
      setHostUrl(cfg.hostUrl);
      setAuthToken(cfg.authToken);
      const q = await listOfflineMutations();
      setQueueCount(q.length);
    })();
  }, []);

  const handleSaveAndTest = async () => {
    await saveServerConfig(hostUrl, authToken);
    const res = await checkHostHealth();
    if (res.ok) {
      setStatusText(`连接成功！版本 ${res.version || 'v3'} · 延迟 ${res.latencyMs}ms`);
    } else {
      setStatusText(`无法连接主机（耗时 ${res.latencyMs}ms），请检查 Tailscale 组网或端口`);
    }
  };

  const handleRegisterPush = async () => {
    const res = await registerDeviceForPushNotifications();
    if (res.ok) {
      setPushStatus(`已注册：${res.pushToken}`);
      Alert.alert('推送注册成功', '家里主机产生待审批任务时将直接推送到本机锁屏。');
    } else {
      setPushStatus(`未启用：${res.reason}`);
      Alert.alert('推送提示', res.reason || '注册未完成');
    }
  };

  const handleFlushQueue = async () => {
    const res = await flushOfflineOutbox();
    setQueueCount(res.remaining);
    Alert.alert('离线队列同步完成', `成功补传 ${res.flushed} 条，剩余 ${res.remaining} 条。`);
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
          value={hostUrl}
          onChangeText={setHostUrl}
        />

        <Text style={styles.title}>2. 远程访问令牌（WORKPLATFORM_AUTH_TOKEN）</Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          secureTextEntry
          placeholder="若服务端未设置 Token 可留空"
          value={authToken}
          onChangeText={setAuthToken}
        />

        <TouchableOpacity style={[styles.btn, { backgroundColor: Colors.pine }]} onPress={handleSaveAndTest}>
          <Text style={styles.btnText}>保存并测试连接</Text>
        </TouchableOpacity>
        <Text style={styles.status}>状态：{statusText}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>3. 审批与阻塞主动推送（Expo Push）</Text>
        <TouchableOpacity style={[styles.btn, { backgroundColor: Colors.cobalt }]} onPress={handleRegisterPush}>
          <Text style={styles.btnText}>向家里主机注册本机推送令牌</Text>
        </TouchableOpacity>
        <Text style={styles.status}>{pushStatus}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>4. 本地离线 Outbox 队列（当前积压：{queueCount} 条）</Text>
        <TouchableOpacity style={[styles.btn, { backgroundColor: Colors.ochre }]} onPress={handleFlushQueue}>
          <Text style={styles.btnText}>立即手动重试补传</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: 16, gap: 14 },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  title: { fontSize: 14.5, fontWeight: '700', color: Colors.ink },
  hint: { fontSize: 12, color: Colors.muted, lineHeight: 17 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    padding: 10,
    fontSize: 13.5,
    backgroundColor: Colors.white,
  },
  btn: { paddingVertical: 11, borderRadius: 8, alignItems: 'center' },
  btnText: { color: Colors.white, fontWeight: '700', fontSize: 13.5 },
  status: { fontSize: 12, color: Colors.muted },
});
