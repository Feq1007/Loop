import React, { useState } from 'react';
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
import * as FileSystem from 'expo-file-system';
import { useRouter } from 'expo-router';
import { Colors } from '../../src/theme';
import { submitWithOfflineFallback, apiPost, apiGet } from '../../src/api/client';

interface ChatBubble {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export default function CaptureScreen() {
  const router = useRouter();
  const [text, setText] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [busy, setBusy] = useState(false);

  // 方式 A：极速单条落库（支持断网离线 SQLite 队列）
  const handleQuickSave = async () => {
    const clean = text.trim();
    if (!clean) return Alert.alert('提示', '请输入灵感内容或语音转写文本');
    setBusy(true);
    try {
      const res = await submitWithOfflineFallback(
        '/api/v1/tasks/idea',
        {
          title: clean.slice(0, 36),
          goalNote: clean,
          referenceUrl: refUrl.trim() || undefined,
          tags: ['移动端秒捕获'],
        },
        'idea'
      );
      setText('');
      setRefUrl('');
      if (res.synced) {
        Alert.alert('已同步至家里工作台', '灵感卡片已创建，可在「今日」或网页端随时查看。');
      } else {
        Alert.alert('已存入本地离线队列', '当前网络不可达，恢复联网后将自动幂等补传。');
      }
    } catch (err) {
      Alert.alert('保存失败', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // 方式 B：拍照/相册图片秒捕获
  const handlePickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('权限不足', '需要相册访问权限以捕获截图/参考图');

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
    });
    if (picked.canceled || !picked.assets?.[0]) return;

    const asset = picked.assets[0];
    setBusy(true);
    try {
      const base64Data = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const fileName = asset.fileName || `capture_${Date.now()}.jpg`;
      const res = await submitWithOfflineFallback(
        '/api/v1/mobile/attachments',
        {
          fileName,
          mimeType: asset.mimeType || 'image/jpeg',
          base64Data,
          createIdeaTitle: text.trim() || `移动端图片灵感：${fileName}`,
          goalNote: text.trim() || '来自手机相册捕获',
        },
        'att'
      );
      setText('');
      Alert.alert(
        res.synced ? '图片已上传并创建灵感' : '图片已入离线队列',
        res.synced ? '已存入主机 01_idea记录 目录。' : '联网后将自动补传。'
      );
    } catch (err) {
      Alert.alert('上传失败', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // 方式 C：弹性对话深聊（Fast Lane -> Deep Worker 自动升维）
  const handleSendChat = async (forceDeep: boolean) => {
    const clean = text.trim();
    if (!clean) return;
    setBusy(true);
    setText('');
    try {
      let sid = sessionId;
      if (!sid) {
        const ses = await apiPost<{ id: string }>('/api/v1/sessions', {}, 'ses');
        sid = ses.id;
        setSessionId(sid);
      }

      const fullContent = refUrl.trim() ? `${clean} ${refUrl.trim()}` : clean;
      setRefUrl('');

      const turn = await apiPost<{
        mode: string;
        taskId: string;
      }>(`/api/v1/sessions/${sid}/messages`, { content: fullContent, forceDeep }, 'msg');

      setLinkedTaskId(turn.taskId);

      // 轮询拉取最新会话消息（包含 Deep Worker 异步回写）
      const refreshMessages = async () => {
        const d = await apiGet<{ messages: ChatBubble[] }>(`/api/v1/sessions/${sid}`);
        setMessages(d.messages);
      };
      await refreshMessages();
      if (turn.mode === 'deep_worker') {
        setTimeout(() => void refreshMessages().catch(() => {}), 3500);
        setTimeout(() => void refreshMessages().catch(() => {}), 8000);
      }
    } catch (err) {
      Alert.alert('对话失败（离线请用上方「直接记下」）', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePromoteToVideo = async () => {
    if (!sessionId) return;
    setBusy(true);
    try {
      await apiPost(`/api/v1/sessions/${sessionId}/promote`, {
        targetCategoryDir: '03_视频制作',
      });
      Alert.alert(
        '已转为视频制作任务',
        '家里主机已自动启动参考片拉片与选题筹备，完成后将推送审批卡片到手机！',
        [{ text: '去审批页查看', onPress: () => router.push('/(tabs)/approvals') }]
      );
      setSessionId(null);
      setLinkedTaskId(null);
      setMessages([]);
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
          value={text}
          onChangeText={setText}
        />
        <TextInput
          style={styles.input}
          placeholder="附带参考视频/文章链接（可选）"
          autoCapitalize="none"
          value={refUrl}
          onChangeText={setRefUrl}
        />

        <View style={styles.btnRow}>
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: Colors.accent }]}
            disabled={busy}
            onPress={handleQuickSave}
          >
            <Text style={styles.btnText}>没时间 · 直接记下</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: Colors.cobalt }]}
            disabled={busy}
            onPress={() => handleSendChat(true)}
          >
            <Text style={styles.btnText}>有时间 · 深度探讨</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: Colors.surfaceWarm }]}
            disabled={busy}
            onPress={handlePickPhoto}
          >
            <Text style={[styles.btnText, { color: Colors.ink }]}>+ 截图/图片</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 弹性对话区 */}
      {messages.length > 0 ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>AI 深度发散对话</Text>
            {linkedTaskId ? (
              <TouchableOpacity
                style={[styles.btn, { backgroundColor: Colors.pine, paddingVertical: 5 }]}
                onPress={handlePromoteToVideo}
              >
                <Text style={styles.btnText}>转为视频任务 →</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {messages.map((m) => (
            <View
              key={m.id}
              style={[
                styles.bubble,
                m.role === 'user' ? styles.userBubble : styles.assistantBubble,
              ]}
            >
              <Text style={{ color: m.role === 'user' ? Colors.white : Colors.ink, fontSize: 13 }}>
                {m.content}
              </Text>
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
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: Colors.ink },
  textArea: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    padding: 10,
    minHeight: 88,
    fontSize: 14,
    backgroundColor: Colors.white,
    textAlignVertical: 'top',
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    backgroundColor: Colors.white,
  },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  btn: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 8 },
  btnText: { color: Colors.white, fontSize: 13, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bubble: { padding: 10, borderRadius: 10 },
  userBubble: { backgroundColor: Colors.cobalt, alignSelf: 'flex-end', maxWidth: '88%' },
  assistantBubble: { backgroundColor: Colors.surfaceWarm, alignSelf: 'flex-start', maxWidth: '94%' },
});
