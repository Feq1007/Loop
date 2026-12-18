import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  Alert,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Colors } from '../../src/theme';
import { fetchApprovals, apiPost } from '../../src/api/client';
import type { ApprovalItem } from '../../src/types/api';

export default function ApprovalsScreen() {
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);

  const loadApprovals = useCallback(async () => {
    setRefreshing(true);
    try {
      const list = await fetchApprovals();
      setItems(list);
      const defaults: Record<string, string> = {};
      for (const a of list) {
        const opts = a.cardSchemaJson?.options || [];
        if (opts.length > 0 && !selectedOptions[a.id]) {
          defaults[a.id] = opts[0].id;
        }
      }
      if (Object.keys(defaults).length > 0) {
        setSelectedOptions((prev) => ({ ...defaults, ...prev }));
      }
    } catch (err) {
      Alert.alert('加载审批列表失败', (err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, [selectedOptions]);

  useFocusEffect(
    useCallback(() => {
      void loadApprovals();
    }, [loadApprovals])
  );

  const handleDecide = async (approvalId: string, decision: 'approved' | 'rejected') => {
    try {
      await apiPost(`/api/v1/approvals/${approvalId}/decide`, {
        decision,
        selectedOption: selectedOptions[approvalId],
        comment: comments[approvalId] || '',
      });
      Alert.alert(
        decision === 'approved' ? '已批准并唤醒 AI 继续执行' : '已驳回提案',
        decision === 'approved'
          ? '家里主机的 Python Worker 已从 Checkpointer 原地恢复，正在生成后续产物。'
          : '任务已暂停等待重新调整。'
      );
      await loadApprovals();
    } catch (err) {
      Alert.alert('提交失败', (err as Error).message);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadApprovals} />}
    >
      {items.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.muted}>暂无审批记录。AI 完成拉片或排期规划后会自动推送决策卡片到这里。</Text>
        </View>
      ) : (
        items.map((a) => {
          const isPending = a.status === 'pending';
          const options = a.cardSchemaJson?.options || [];
          return (
            <View
              key={a.id}
              style={[
                styles.card,
                { borderLeftWidth: 4, borderLeftColor: isPending ? Colors.ochre : Colors.pine },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.title}>{a.title}</Text>
                <Text style={styles.badge}>
                  {a.riskLevel} · {a.status}
                </Text>
              </View>

              {a.cardSchemaJson?.summary ? (
                <Text style={styles.muted}>{a.cardSchemaJson.summary}</Text>
              ) : null}

              {isPending ? (
                <>
                  {options.map((opt) => {
                    const checked = selectedOptions[a.id] === opt.id;
                    return (
                      <TouchableOpacity
                        key={opt.id}
                        style={[styles.optionBox, checked && styles.optionBoxChecked]}
                        onPress={() => setSelectedOptions((p) => ({ ...p, [a.id]: opt.id }))}
                      >
                        <Text style={styles.optionTitle}>
                          {checked ? '● ' : '○ '}
                          {opt.title}
                        </Text>
                        <Text style={styles.muted}>{opt.desc}</Text>
                      </TouchableOpacity>
                    );
                  })}

                  <TextInput
                    style={styles.input}
                    placeholder="补充修改意见（例：前 15 秒节奏再紧凑一点）"
                    value={comments[a.id] ?? ''}
                    onChangeText={(txt) => setComments((p) => ({ ...p, [a.id]: txt }))}
                  />

                  <View style={styles.btnRow}>
                    <TouchableOpacity
                      style={[styles.btn, { backgroundColor: Colors.pine, flex: 1 }]}
                      onPress={() => handleDecide(a.id, 'approved')}
                    >
                      <Text style={styles.btnText}>批准并恢复执行</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.btn, { backgroundColor: Colors.surfaceWarm }]}
                      onPress={() => handleDecide(a.id, 'rejected')}
                    >
                      <Text style={[styles.btnText, { color: Colors.ink }]}>驳回</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <Text style={styles.muted}>
                  已决策：{JSON.stringify(a.userDecisionJson || {})}
                </Text>
              )}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: 16, gap: 12 },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.ink },
  badge: { fontSize: 11, color: Colors.muted, backgroundColor: Colors.surfaceWarm, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5 },
  muted: { fontSize: 12.5, color: Colors.muted, lineHeight: 18 },
  optionBox: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    padding: 10,
    backgroundColor: Colors.white,
    gap: 4,
  },
  optionBoxChecked: {
    borderColor: Colors.cobalt,
    backgroundColor: '#f3f7fc',
  },
  optionTitle: { fontSize: 13.5, fontWeight: '700', color: Colors.ink },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    padding: 9,
    fontSize: 13,
    backgroundColor: Colors.white,
  },
  btnRow: { flexDirection: 'row', gap: 8 },
  btn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center' },
  btnText: { color: Colors.white, fontWeight: '700', fontSize: 13 },
});
