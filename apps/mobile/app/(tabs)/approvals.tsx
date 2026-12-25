import React, { useCallback, useMemo, useState } from 'react';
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
import { useLoopTheme, type LoopTheme } from '../../src/theme';
import {
  approveProposal,
  confirmMemory,
  fetchMobileHome,
  fetchProposals,
  rejectProposal,
} from '../../src/api/client';
import type { ApprovalOption, MemoryItem, ProposalItem } from '../../src/types/api';

type SegmentKey = 'pending' | 'memories' | 'history';

const SEGMENTS: ReadonlyArray<{ key: SegmentKey; label: string }> = [
  { key: 'pending', label: '待审批提案' },
  { key: 'memories', label: '待确认记忆' },
  { key: 'history', label: '历史记录' },
];

function extractOptions(proposal: ProposalItem): ApprovalOption[] {
  const payload = (proposal.payloadJson || {}) as Record<string, unknown>;
  const card = (payload.cardSchema || {}) as Record<string, unknown>;
  return Array.isArray(card.options) ? (card.options as ApprovalOption[]) : [];
}

function extractTitle(proposal: ProposalItem): string {
  const payload = (proposal.payloadJson || {}) as Record<string, unknown>;
  return typeof payload.title === 'string' && payload.title ? payload.title : proposal.rationale;
}

function extractSummary(proposal: ProposalItem): string | null {
  const payload = (proposal.payloadJson || {}) as Record<string, unknown>;
  const card = (payload.cardSchema || {}) as Record<string, unknown>;
  if (typeof card.summary === 'string' && card.summary) return card.summary;
  if (proposal.rationale && proposal.rationale !== extractTitle(proposal)) return proposal.rationale;
  return null;
}

export default function ApprovalsScreen() {
  const { theme } = useLoopTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const [segment, setSegment] = useState<SegmentKey>('pending');
  const [proposals, setProposals] = useState<ProposalItem[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);

  // Empty dependency array fixes the previous infinite refetch loop.
  const loadData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [allProposals, home] = await Promise.all([fetchProposals(), fetchMobileHome()]);
      setProposals(allProposals);
      setMemories(home.pendingMemories || []);
      setSelectedOptions((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const p of allProposals) {
          const opts = extractOptions(p);
          if (opts.length > 0 && !next[p.id]) {
            next[p.id] = opts[0].id;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    } catch (err) {
      Alert.alert('加载审批列表失败', (err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const handleProposalDecision = async (
    proposal: ProposalItem,
    decision: 'approved' | 'rejected'
  ) => {
    const selectedOpt = selectedOptions[proposal.id];
    const customNote = (notes[proposal.id] || '').trim();
    const decisionNote = [
      selectedOpt ? `option:${selectedOpt}` : '',
      customNote,
    ]
      .filter(Boolean)
      .join(' | ');

    try {
      if (decision === 'approved') {
        await approveProposal(proposal.id, decisionNote || 'Approved on mobile');
        Alert.alert('已批准并执行', '家里主机已通过统一提案网关完成落库或锁定排期。');
      } else {
        await rejectProposal(proposal.id, decisionNote || 'Rejected on mobile');
        Alert.alert('已驳回提案', '该建议已记录驳回原因，不会改动你的日程或任务。');
      }
      await loadData();
    } catch (err) {
      Alert.alert('提交失败', (err as Error).message);
    }
  };

  const handleMemoryDecision = async (memoryId: string, action: 'confirm' | 'reject') => {
    try {
      await confirmMemory(memoryId, action);
      await loadData();
    } catch (err) {
      Alert.alert('处理记忆失败', (err as Error).message);
    }
  };

  const pendingProposals = proposals.filter((p) => p.status === 'pending_approval');
  const historyProposals = proposals.filter((p) => p.status !== 'pending_approval');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
    >
      {/* 分段切换 */}
      <View style={styles.segmentRow}>
        {SEGMENTS.map((seg) => {
          const active = segment === seg.key;
          const count =
            seg.key === 'pending'
              ? pendingProposals.length
              : seg.key === 'memories'
                ? memories.length
                : historyProposals.length;
          return (
            <TouchableOpacity
              key={seg.key}
              style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              onPress={() => setSegment(seg.key)}
            >
              <Text style={[styles.segmentText, active && { color: theme.accentInk }]}>
                {seg.label} ({count})
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {segment === 'pending' ? (
        pendingProposals.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>暂无待审批提案。主动哨兵或 AI 规划后会自动出现在这里。</Text>
          </View>
        ) : (
          pendingProposals.map((p) => {
            const options = extractOptions(p);
            const summary = extractSummary(p);
            return (
              <View
                key={p.id}
                style={[styles.card, { borderLeftWidth: 4, borderLeftColor: theme.warn }]}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.title}>{extractTitle(p)}</Text>
                  <Text style={styles.badge}>
                    {p.riskLevel} · {p.operation}
                  </Text>
                </View>

                {summary ? <Text style={styles.muted}>{summary}</Text> : null}

                {options.map((opt) => {
                  const checked = selectedOptions[p.id] === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[styles.optionBox, checked && styles.optionBoxChecked]}
                      onPress={() => setSelectedOptions((prev) => ({ ...prev, [p.id]: opt.id }))}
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
                  placeholder="补充批注意见（可选）"
                  placeholderTextColor={theme.ink4}
                  value={notes[p.id] ?? ''}
                  onChangeText={(txt) => setNotes((prev) => ({ ...prev, [p.id]: txt }))}
                />

                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={[styles.btn, { backgroundColor: theme.ok, flex: 1 }]}
                    onPress={() => handleProposalDecision(p, 'approved')}
                  >
                    <Text style={styles.btnText}>批准执行</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btn, { backgroundColor: theme.surface3 }]}
                    onPress={() => handleProposalDecision(p, 'rejected')}
                  >
                    <Text style={[styles.btnText, { color: theme.ink }]}>驳回</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )
      ) : null}

      {segment === 'memories' ? (
        memories.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>暂无待确认的候选经验记忆。</Text>
          </View>
        ) : (
          memories.map((m) => (
            <View
              key={m.id}
              style={[styles.card, { borderLeftWidth: 4, borderLeftColor: theme.cobalt }]}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.badge}>{m.scope}</Text>
                <Text style={styles.muted}>置信度 {Math.round(m.confidence * 100)}%</Text>
              </View>
              <Text style={styles.title}>{m.content}</Text>
              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: theme.ok, flex: 1 }]}
                  onPress={() => handleMemoryDecision(m.id, 'confirm')}
                >
                  <Text style={styles.btnText}>确认记住</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: theme.surface3 }]}
                  onPress={() => handleMemoryDecision(m.id, 'reject')}
                >
                  <Text style={[styles.btnText, { color: theme.ink }]}>忽略</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )
      ) : null}

      {segment === 'history' ? (
        historyProposals.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>暂无历史提案记录。</Text>
          </View>
        ) : (
          historyProposals.slice(0, 30).map((p) => (
            <View
              key={p.id}
              style={[
                styles.card,
                {
                  borderLeftWidth: 4,
                  borderLeftColor: p.status === 'executed' ? theme.ok : theme.line2,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.title}>{extractTitle(p)}</Text>
                <Text style={styles.badge}>{p.status}</Text>
              </View>
              {p.decisionNote ? <Text style={styles.muted}>批注：{p.decisionNote}</Text> : null}
              <Text style={styles.muted}>{p.updatedAt.slice(0, 16).replace('T', ' ')}</Text>
            </View>
          ))
        )
      ) : null}
    </ScrollView>
  );
}

function makeStyles(theme: LoopTheme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.bg },
    content: { padding: 16, gap: 12 },
    segmentRow: { flexDirection: 'row', gap: 6 },
    segmentBtn: {
      flex: 1,
      paddingVertical: 8,
      paddingHorizontal: 6,
      borderRadius: 9,
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.line2,
    },
    segmentBtnActive: {
      backgroundColor: theme.accent,
      borderColor: theme.accent,
    },
    segmentText: { fontSize: 11.5, fontWeight: '700', color: theme.ink },
    card: {
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 12,
      padding: 14,
      gap: 10,
    },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    title: { flex: 1, fontSize: 14.5, fontWeight: '700', color: theme.ink },
    badge: {
      fontSize: 10.5,
      color: theme.ink3,
      backgroundColor: theme.surface3,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 5,
      overflow: 'hidden',
    },
    muted: { fontSize: 12.5, color: theme.ink3, lineHeight: 18 },
    optionBox: {
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 8,
      padding: 10,
      backgroundColor: theme.surface2,
      gap: 4,
    },
    optionBoxChecked: {
      borderColor: theme.accent,
      backgroundColor: theme.accentSoft,
    },
    optionTitle: { fontSize: 13.5, fontWeight: '700', color: theme.ink },
    input: {
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 8,
      padding: 9,
      fontSize: 13,
      color: theme.ink,
      backgroundColor: theme.surface2,
    },
    btnRow: { flexDirection: 'row', gap: 8 },
    btn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center' },
    btnText: { color: theme.white, fontWeight: '700', fontSize: 13 },
  });
}
