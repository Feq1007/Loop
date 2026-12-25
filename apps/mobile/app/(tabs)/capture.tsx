import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLoopTheme, type LoopTheme } from '../../src/theme';
import {
  confirmIdeaFromSession,
  createSession,
  fetchSessionDetail,
  promoteSession,
  sendSessionMessage,
  submitWithOfflineFallback,
  uploadAttachmentWithOfflineFallback,
} from '../../src/api/client';
import type { ChatBubble } from '../../src/types/api';

const TARGET_CATEGORIES: ReadonlyArray<{ dir: string; label: string }> = [
  { dir: '01_idea记录', label: '灵感立项' },
  { dir: '03_视频制作', label: '视频工坊' },
  { dir: '05_开发计划', label: '开发工坊' },
  { dir: '07_公众号写作', label: '公众号' },
  { dir: '02_阅读学习', label: '阅读学习' },
  { dir: '04_理财投资', label: '理财记账' },
  { dir: '06_个人成长', label: '个人成长' },
];

const MAX_POLL_ATTEMPTS = 5;
const POLL_INTERVAL_MS = 2500;

export default function CaptureScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ categoryDir?: string; category?: string }>();
  const { theme } = useLoopTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const [text, setText] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [targetDir, setTargetDir] = useState('01_idea记录');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [pollCount, setPollCount] = useState(0);
  const [polling, setPolling] = useState(false);
  const [busy, setBusy] = useState(false);

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (mountedRef.current) {
      setPolling(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const incoming = params.categoryDir || params.category;
    if (typeof incoming === 'string' && incoming.trim()) {
      setTargetDir(incoming.trim());
    }
  }, [params.category, params.categoryDir]);

  const refreshMessages = useCallback(async (sid: string) => {
    const detail = await fetchSessionDetail(sid);
    if (!mountedRef.current) return detail.messages || [];
    setMessages(detail.messages || []);
    return detail.messages || [];
  }, []);

  const scheduleBoundedPoll = useCallback(
    (sid: string, attempt = 1) => {
      if (!mountedRef.current || attempt > MAX_POLL_ATTEMPTS) {
        clearPollTimer();
        return;
      }
      setPolling(true);
      setPollCount(attempt);
      pollTimerRef.current = setTimeout(() => {
        void refreshMessages(sid)
          .catch(() => {})
          .finally(() => {
            if (!mountedRef.current) return;
            if (attempt < MAX_POLL_ATTEMPTS) {
              scheduleBoundedPoll(sid, attempt + 1);
            } else {
              clearPollTimer();
            }
          });
      }, POLL_INTERVAL_MS);
    },
    [clearPollTimer, refreshMessages]
  );

  // 方式 A：极速单条落库（严格使用 referenceUrl 字段，支持离线 SQLite 队列）
  const handleQuickSave = async () => {
    const clean = text.trim();
    if (!clean) {
      Alert.alert('提示', '请输入灵感内容或语音转写文本');
      return;
    }
    setBusy(true);
    try {
      const res = await submitWithOfflineFallback(
        '/api/v1/tasks/idea',
        {
          title: clean.slice(0, 36),
          goalNote: clean,
          referenceUrl: refUrl.trim() || undefined,
          tags: ['移动端秒捕获', targetDir],
        },
        'idea'
      );
      setText('');
      setRefUrl('');
      Alert.alert(
        res.synced ? '已同步至家里工作台' : '已存入本地离线队列',
        res.synced
          ? '灵感卡片已写入 01_idea记录，可在「今日」或网页端继续孵化。'
          : '当前网络不可达或主机繁忙，恢复联网后将自动退避补传。'
      );
    } catch (err) {
      Alert.alert('保存失败', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // 方式 B：相册截图捕获（文件 URI 离线兜底 + 自动触发 content.parse 解析）
  const handlePickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('权限不足', '需要相册访问权限以选择截图或参考图');
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
    });
    if (picked.canceled || !picked.assets?.[0]) return;

    const asset = picked.assets[0];
    const fileName = asset.fileName || `capture_${Date.now()}.jpg`;
    setBusy(true);
    try {
      const res = await uploadAttachmentWithOfflineFallback({
        sourceUri: asset.uri,
        fileName,
        mimeType: asset.mimeType || 'image/jpeg',
        createIdeaTitle: text.trim().slice(0, 36) || `移动端图片灵感：${fileName}`,
        goalNote: text.trim() || '来自手机相册捕获',
        triggerParse: true,
      });
      setText('');
      Alert.alert(
        res.synced ? '图片已上传并启动解析' : '图片已存入本地离线队列',
        res.synced
          ? res.parseJobId
            ? `已创建灵感并提交解析任务（${res.parseJobId}）。`
            : '已存入主机 01_idea记录 目录。'
          : '已安全复制至本地持久化目录（未塞入 SQLite base64），联网后自动补传。'
      );
    } catch (err) {
      Alert.alert('上传失败', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // 方式 C：AI 深度对话（有界轮询最多 5 次 + 卸载清理 + 手动刷新）
  const handleSendChat = async () => {
    const clean = text.trim();
    if (!clean) return;
    setBusy(true);
    setText('');
    clearPollTimer();
    try {
      let sid = sessionId;
      if (!sid) {
        const ses = await createSession();
        sid = ses.id;
        setSessionId(sid);
      }
      const fullContent = refUrl.trim() ? `${clean} ${refUrl.trim()}` : clean;
      setRefUrl('');

      const turn = await sendSessionMessage(sid, fullContent, true);
      await refreshMessages(sid);
      if (turn.mode === 'deep_worker') {
        scheduleBoundedPoll(sid, 1);
      }
    } catch (err) {
      Alert.alert('对话失败（离线请用上方「直接记下」）', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleManualRefresh = async () => {
    if (!sessionId) return;
    try {
      await refreshMessages(sessionId);
    } catch (err) {
      Alert.alert('刷新失败', (err as Error).message);
    }
  };

  const handleCommitSession = async () => {
    if (!sessionId) return;
    setBusy(true);
    clearPollTimer();
    try {
      if (targetDir === '01_idea记录') {
        const out = await confirmIdeaFromSession(sessionId, {
          categoryDir: '01_idea记录',
          createGoal: false,
        });
        Alert.alert('已确认生成灵感任务', `编号：${out.task.displayCode}`);
      } else {
        await promoteSession(sessionId, targetDir);
        Alert.alert(
          `已转入 ${targetDir}`,
          '家里主机已接收任务并关联本会话资料，如需拍板将推送至审批页。',
          [{ text: '去审批页查看', onPress: () => router.push('/(tabs)/approvals') }]
        );
      }
      setSessionId(null);
      setMessages([]);
      setPollCount(0);
    } catch (err) {
      Alert.alert('转化失败', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>随时捕获灵感（支持系统输入法语音听写）</Text>
        <TextInput
          style={styles.textArea}
          multiline
          placeholder="点击键盘麦克风直接语音输入，或写下想法..."
          placeholderTextColor={theme.ink4}
          value={text}
          onChangeText={setText}
        />
        <TextInput
          style={styles.input}
          placeholder="附带参考视频/文章链接（可选）"
          placeholderTextColor={theme.ink4}
          autoCapitalize="none"
          value={refUrl}
          onChangeText={setRefUrl}
        />

        <Text style={styles.label}>目标分类 / 归属工坊</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.chipRow}>
            {TARGET_CATEGORIES.map((cat) => {
              const active = targetDir === cat.dir;
              return (
                <TouchableOpacity
                  key={cat.dir}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setTargetDir(cat.dir)}
                >
                  <Text style={[styles.chipText, active && { color: theme.accentInk }]}>
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        <View style={styles.btnRow}>
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: theme.accent }]}
            disabled={busy}
            onPress={handleQuickSave}
          >
            <Text style={[styles.btnText, { color: theme.accentInk }]}>没时间 · 直接记下</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: theme.cobalt }]}
            disabled={busy}
            onPress={handleSendChat}
          >
            <Text style={styles.btnText}>有时间 · 深度探讨</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: theme.surface3, borderWidth: 1, borderColor: theme.line2 }]}
            disabled={busy}
            onPress={handlePickPhoto}
          >
            <Text style={[styles.btnText, { color: theme.ink }]}>+ 截图/解析</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* AI 对话区 */}
      {messages.length > 0 ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>
              AI 深度探讨{polling ? `（自动刷新 ${pollCount}/${MAX_POLL_ATTEMPTS}）` : ''}
            </Text>
            <TouchableOpacity style={styles.refreshBtn} onPress={handleManualRefresh}>
              <Text style={styles.refreshText}>手动刷新</Text>
            </TouchableOpacity>
          </View>

          {messages.map((m) => (
            <View
              key={m.id}
              style={[
                styles.bubble,
                m.role === 'user' ? styles.userBubble : styles.assistantBubble,
              ]}
            >
              <Text
                style={{
                  color: m.role === 'user' ? theme.white : theme.ink,
                  fontSize: 13,
                  lineHeight: 19,
                }}
              >
                {m.content}
              </Text>
            </View>
          ))}

          {sessionId ? (
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: theme.ok, alignItems: 'center' }]}
              disabled={busy}
              onPress={handleCommitSession}
            >
              <Text style={styles.btnText}>
                {targetDir === '01_idea记录'
                  ? '确认沉淀为灵感任务 →'
                  : `转化为 ${TARGET_CATEGORIES.find((c) => c.dir === targetDir)?.label || targetDir} →`}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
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
    cardTitle: { fontSize: 14.5, fontWeight: '700', color: theme.ink, flexShrink: 1 },
    label: { fontSize: 12, fontWeight: '600', color: theme.ink3 },
    textArea: {
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 8,
      padding: 10,
      minHeight: 92,
      fontSize: 14,
      color: theme.ink,
      backgroundColor: theme.surface2,
      textAlignVertical: 'top',
    },
    input: {
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 8,
      padding: 10,
      fontSize: 13,
      color: theme.ink,
      backgroundColor: theme.surface2,
    },
    chipRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
    chip: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 99,
      borderWidth: 1,
      borderColor: theme.line2,
      backgroundColor: theme.surface2,
    },
    chipActive: {
      backgroundColor: theme.accent,
      borderColor: theme.accent,
    },
    chipText: { fontSize: 12, fontWeight: '600', color: theme.ink },
    btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    btn: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 8 },
    btnText: { color: theme.white, fontSize: 13, fontWeight: '600' },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    refreshBtn: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: theme.surface3,
    },
    refreshText: { fontSize: 12, fontWeight: '600', color: theme.ink },
    bubble: { padding: 10, borderRadius: 10 },
    userBubble: { backgroundColor: theme.cobalt, alignSelf: 'flex-end', maxWidth: '88%' },
    assistantBubble: { backgroundColor: theme.surface3, alignSelf: 'flex-start', maxWidth: '94%' },
  });
}
