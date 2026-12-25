import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useLoopTheme, type LoopTheme } from '../../src/theme';
import {
  createPluginTask,
  createWealthLedgerRecord,
  fetchMobileHome,
  fetchPluginWorkspace,
  pushPluginTaskSchedule,
  searchKnowledge,
} from '../../src/api/client';
import { SduiCardView } from '../../src/components/SduiRenderer';
import type {
  KnowledgeSearchHit,
  SduiHubCard,
  SpokeTaskItem,
} from '../../src/types/api';

type ActiveModal =
  | { kind: 'ledger' }
  | { kind: 'knowledge' }
  | { kind: 'task'; pluginId: string; cardTitle: string }
  | null;

export default function PluginsScreen() {
  const router = useRouter();
  const { theme } = useLoopTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const [cards, setCards] = useState<SduiHubCard[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<Record<string, SpokeTaskItem[]>>({});
  const [loadingWorkspaceId, setLoadingWorkspaceId] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [submitting, setSubmitting] = useState(false);

  // Wealth ledger modal fields
  const [ledgerRawText, setLedgerRawText] = useState('');
  const [ledgerAmount, setLedgerAmount] = useState('');
  const [ledgerCategory, setLedgerCategory] = useState('餐饮');
  const [ledgerDirection, setLedgerDirection] = useState<'expense' | 'income'>('expense');

  // Knowledge search modal fields
  const [knowledgeQuery, setKnowledgeQuery] = useState('');
  const [knowledgeHits, setKnowledgeHits] = useState<KnowledgeSearchHit[]>([]);

  // Generic plugin task modal fields
  const [taskTitle, setTaskTitle] = useState('');
  const [taskNote, setTaskNote] = useState('');
  const [taskMinutes, setTaskMinutes] = useState('45');

  const loadCards = useCallback(async () => {
    setRefreshing(true);
    try {
      const home = await fetchMobileHome();
      setCards(home.pluginCards || []);
    } catch (err) {
      Alert.alert('加载工坊卡片失败', (err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadCards();
    }, [loadCards])
  );

  const loadWorkspace = useCallback(async (pluginId: string) => {
    setLoadingWorkspaceId(pluginId);
    try {
      const ws = await fetchPluginWorkspace(pluginId);
      setWorkspaces((prev) => ({ ...prev, [pluginId]: ws.tasks || [] }));
    } catch (err) {
      Alert.alert('加载工坊任务失败', (err as Error).message);
    } finally {
      setLoadingWorkspaceId(null);
    }
  }, []);

  const handleToggleExpand = (pluginId: string) => {
    if (expandedId === pluginId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(pluginId);
    void loadWorkspace(pluginId);
  };

  const handleQuickAction = (route: string, pluginId: string, cardTitle: string) => {
    if (route.startsWith('/capture')) {
      const queryMatch = /[?&]category=([^&]+)/.exec(route);
      const categoryDir = queryMatch ? decodeURIComponent(queryMatch[1]) : undefined;
      router.push({
        pathname: '/(tabs)/capture',
        params: categoryDir ? { categoryDir } : {},
      });
      return;
    }
    if (route.startsWith('/plugins/wealth-ledger/quick-add')) {
      setActiveModal({ kind: 'ledger' });
      return;
    }
    if (route.startsWith('/knowledge/search')) {
      setActiveModal({ kind: 'knowledge' });
      return;
    }
    setTaskTitle('');
    setTaskNote('');
    setTaskMinutes('45');
    setActiveModal({ kind: 'task', pluginId, cardTitle });
  };

  const handlePushSchedule = async (pluginId: string, taskId: string, taskTitleText: string) => {
    try {
      await pushPluginTaskSchedule(pluginId, taskId, 45);
      Alert.alert('已推入日程', `《${taskTitleText}》已自动寻找可用空档并写入排期。`);
      await loadWorkspace(pluginId);
    } catch (err) {
      Alert.alert('推入排期失败', (err as Error).message);
    }
  };

  const handleSubmitLedger = async () => {
    const rawText = ledgerRawText.trim();
    const numericAmount = ledgerAmount.trim() ? Number(ledgerAmount.trim()) : undefined;
    if (!rawText && (!numericAmount || Number.isNaN(numericAmount) || numericAmount <= 0)) {
      Alert.alert('提示', '请输入一句账单描述或有效金额');
      return;
    }
    setSubmitting(true);
    try {
      await createWealthLedgerRecord({
        rawText: rawText || undefined,
        amount: numericAmount,
        category: ledgerCategory.trim() || undefined,
        direction: ledgerDirection,
      });
      setLedgerRawText('');
      setLedgerAmount('');
      setActiveModal(null);
      await loadCards();
      Alert.alert('记账已入库', '已同步至 wealth-ledger 插件账本。');
    } catch (err) {
      Alert.alert('记账失败', (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSearchKnowledge = async () => {
    const q = knowledgeQuery.trim();
    if (!q) return;
    setSubmitting(true);
    try {
      const hits = await searchKnowledge(q, 8);
      setKnowledgeHits(hits || []);
    } catch (err) {
      Alert.alert('检索失败', (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTask = async () => {
    if (!activeModal || activeModal.kind !== 'task') return;
    const cleanTitle = taskTitle.trim();
    if (!cleanTitle) {
      Alert.alert('提示', '请输入任务或选题标题');
      return;
    }
    setSubmitting(true);
    try {
      await createPluginTask(activeModal.pluginId, {
        title: cleanTitle,
        goalNote: taskNote.trim() || undefined,
        estimatedMinutes: Math.max(15, Number(taskMinutes) || 45),
        priority: 2,
      });
      const pid = activeModal.pluginId;
      setActiveModal(null);
      await loadCards();
      if (expandedId === pid) {
        await loadWorkspace(pid);
      }
      Alert.alert('已创建工坊任务', `《${cleanTitle}》已写入 ${activeModal.cardTitle}。`);
    } catch (err) {
      Alert.alert('创建失败', (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadCards} />}
    >
      <Text style={styles.hint}>
        以下所有工坊卡片均由主机通过 SDUI 协议声明式下发，支持真实速记、检索、建任务与一键推入排期。
      </Text>

      {cards.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.hint}>暂无已注册工坊卡片，请检查主机连接。</Text>
        </View>
      ) : (
        cards.map((c) => {
          const isExpanded = expandedId === c.pluginId;
          const wsTasks = workspaces[c.pluginId] || [];
          return (
            <SduiCardView
              key={c.pluginId}
              card={c}
              expanded={isExpanded}
              onToggleExpand={handleToggleExpand}
              onQuickAction={handleQuickAction}
            >
              {loadingWorkspaceId === c.pluginId ? (
                <Text style={styles.hint}>正在加载工坊任务...</Text>
              ) : wsTasks.length === 0 ? (
                <Text style={styles.hint}>当前工坊暂无活跃任务。</Text>
              ) : (
                wsTasks.slice(0, 6).map((item) => (
                  <View key={item.task.id} style={styles.wsTaskRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.wsTaskCode}>{item.task.displayCode}</Text>
                      <Text style={styles.wsTaskTitle} numberOfLines={1}>
                        {item.task.title}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.scheduleBtn}
                      onPress={() => handlePushSchedule(c.pluginId, item.task.id, item.task.title)}
                    >
                      <Text style={styles.scheduleBtnText}>推入排期</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </SduiCardView>
          );
        })
      )}

      {/* Wealth Ledger Quick Add Modal */}
      <Modal
        visible={activeModal?.kind === 'ledger'}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>速记一笔（wealth-ledger）</Text>
            <View style={styles.dirRow}>
              {(['expense', 'income'] as const).map((dir) => (
                <TouchableOpacity
                  key={dir}
                  style={[styles.dirChip, ledgerDirection === dir && styles.dirChipActive]}
                  onPress={() => setLedgerDirection(dir)}
                >
                  <Text
                    style={[
                      styles.dirChipText,
                      ledgerDirection === dir && { color: theme.accentInk },
                    ]}
                  >
                    {dir === 'expense' ? '支出' : '收入'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder="自然语言速记（例：午餐牛肉面 28 元）"
              placeholderTextColor={theme.ink4}
              value={ledgerRawText}
              onChangeText={setLedgerRawText}
            />
            <TextInput
              style={styles.input}
              placeholder="或输入金额（数字）"
              placeholderTextColor={theme.ink4}
              keyboardType="decimal-pad"
              value={ledgerAmount}
              onChangeText={setLedgerAmount}
            />
            <TextInput
              style={styles.input}
              placeholder="分类（默认：餐饮）"
              placeholderTextColor={theme.ink4}
              value={ledgerCategory}
              onChangeText={setLedgerCategory}
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: theme.surface3 }]}
                onPress={() => setActiveModal(null)}
              >
                <Text style={[styles.modalBtnText, { color: theme.ink }]}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: theme.ok, flex: 1 }]}
                disabled={submitting}
                onPress={handleSubmitLedger}
              >
                <Text style={styles.modalBtnText}>保存入账</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Reading Knowledge FTS5 Search Modal */}
      <Modal
        visible={activeModal?.kind === 'knowledge'}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>FTS5 书摘与笔记检索</Text>
            <View style={styles.searchRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="输入关键词..."
                placeholderTextColor={theme.ink4}
                value={knowledgeQuery}
                onChangeText={setKnowledgeQuery}
                onSubmitEditing={handleSearchKnowledge}
              />
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: theme.cobalt }]}
                disabled={submitting}
                onPress={handleSearchKnowledge}
              >
                <Text style={styles.modalBtnText}>检索</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 240 }}>
              {knowledgeHits.length === 0 ? (
                <Text style={styles.hint}>输入关键词后点击检索查看匹配知识切片。</Text>
              ) : (
                knowledgeHits.map((hit) => (
                  <View key={hit.chunkId} style={styles.hitBox}>
                    <Text style={styles.wsTaskCode}>{hit.sourceTitle}</Text>
                    <Text style={styles.wsTaskTitle}>{hit.snippet}</Text>
                  </View>
                ))
              )}
            </ScrollView>
            <TouchableOpacity
              style={[styles.modalBtn, { backgroundColor: theme.surface3 }]}
              onPress={() => setActiveModal(null)}
            >
              <Text style={[styles.modalBtnText, { color: theme.ink }]}>关闭</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Generic Plugin Task Create Modal */}
      <Modal
        visible={activeModal?.kind === 'task'}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              新建任务 · {activeModal?.kind === 'task' ? activeModal.cardTitle : ''}
            </Text>
            <TextInput
              style={styles.input}
              placeholder="标题 / 选题名称"
              placeholderTextColor={theme.ink4}
              value={taskTitle}
              onChangeText={setTaskTitle}
            />
            <TextInput
              style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
              multiline
              placeholder="补充目标说明或背景（可选）"
              placeholderTextColor={theme.ink4}
              value={taskNote}
              onChangeText={setTaskNote}
            />
            <TextInput
              style={styles.input}
              placeholder="预计耗时（分钟，默认 45）"
              placeholderTextColor={theme.ink4}
              keyboardType="number-pad"
              value={taskMinutes}
              onChangeText={setTaskMinutes}
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: theme.surface3 }]}
                onPress={() => setActiveModal(null)}
              >
                <Text style={[styles.modalBtnText, { color: theme.ink }]}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: theme.accent, flex: 1 }]}
                disabled={submitting}
                onPress={handleCreateTask}
              >
                <Text style={[styles.modalBtnText, { color: theme.accentInk }]}>创建并入列</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function makeStyles(theme: LoopTheme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    content: { padding: 16 },
    hint: { fontSize: 12, color: theme.ink3, marginBottom: 10, lineHeight: 17 },
    emptyCard: {
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 10,
      padding: 14,
    },
    wsTaskRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 6,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.line,
    },
    wsTaskCode: { fontSize: 11, fontWeight: '700', color: theme.cobalt },
    wsTaskTitle: { fontSize: 13, color: theme.ink, lineHeight: 18 },
    scheduleBtn: {
      backgroundColor: theme.okSoft,
      borderWidth: 1,
      borderColor: theme.ok,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 6,
    },
    scheduleBtnText: { fontSize: 11.5, fontWeight: '700', color: theme.ok },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.48)',
      justifyContent: 'center',
      padding: 20,
    },
    modalCard: {
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 14,
      padding: 16,
      gap: 10,
    },
    modalTitle: { fontSize: 15.5, fontWeight: '700', color: theme.ink },
    input: {
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 8,
      padding: 10,
      fontSize: 13.5,
      color: theme.ink,
      backgroundColor: theme.surface2,
    },
    dirRow: { flexDirection: 'row', gap: 8 },
    dirChip: {
      flex: 1,
      paddingVertical: 7,
      borderRadius: 8,
      alignItems: 'center',
      backgroundColor: theme.surface2,
      borderWidth: 1,
      borderColor: theme.line2,
    },
    dirChipActive: { backgroundColor: theme.accent, borderColor: theme.accent },
    dirChipText: { fontSize: 12.5, fontWeight: '700', color: theme.ink },
    searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
    hitBox: {
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.line2,
      gap: 3,
    },
    modalBtnRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
    modalBtn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center' },
    modalBtnText: { color: theme.white, fontWeight: '700', fontSize: 13 },
  });
}
