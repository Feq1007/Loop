import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useLoopTheme, type LoopTheme } from '../theme';
import type { SduiBlock, SduiHubCard } from '../types/api';

interface Props {
  card: SduiHubCard;
  expanded?: boolean;
  onToggleExpand?: (pluginId: string) => void;
  onQuickAction?: (route: string, pluginId: string, cardTitle: string) => void;
  children?: React.ReactNode;
}

export function SduiCardView({
  card,
  expanded = false,
  onToggleExpand,
  onQuickAction,
  children,
}: Props) {
  const { theme } = useLoopTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const renderBlock = (block: SduiBlock, idx: number) => {
    if (block.type === 'MetricRow' && Array.isArray(block.items)) {
      return (
        <View key={idx} style={styles.metricRow}>
          {block.items.map((it, mIdx) => (
            <View key={mIdx} style={styles.metricBox}>
              <Text style={styles.metricVal}>{String(it.value ?? '-')}</Text>
              <Text style={styles.metricLabel}>{String(it.label ?? '')}</Text>
            </View>
          ))}
        </View>
      );
    }

    if (
      (block.type === 'TaskList' ||
        block.type === 'RecordList' ||
        block.type === 'SourceList') &&
      Array.isArray(block.items)
    ) {
      return (
        <View key={idx} style={styles.listSection}>
          {block.title ? <Text style={styles.blockTitle}>{block.title}</Text> : null}
          {block.items.length === 0 ? (
            <Text style={styles.mutedText}>暂无数据</Text>
          ) : (
            block.items.map((item, iIdx) => (
              <View key={iIdx} style={styles.listItem}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {item.code ? `[${item.code}] ` : ''}
                  {item.title || item.note || item.category || JSON.stringify(item).slice(0, 48)}
                </Text>
                {item.status || item.amount !== undefined ? (
                  <Text style={styles.badge}>
                    {item.amount !== undefined ? `¥${item.amount}` : String(item.status)}
                  </Text>
                ) : null}
              </View>
            ))
          )}
        </View>
      );
    }

    return (
      <View key={idx} style={styles.listSection}>
        <Text style={styles.mutedText}>{block.content || ''}</Text>
      </View>
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>{card.title}</Text>
        <Text style={styles.badge}>{card.categoryDir || card.pluginId}</Text>
      </View>

      {card.blocks.map(renderBlock)}

      <View style={styles.actionsRow}>
        {Array.isArray(card.quickActions)
          ? card.quickActions.map((act) => (
              <TouchableOpacity
                key={act.id}
                style={styles.actionBtn}
                onPress={() => onQuickAction?.(act.route, card.pluginId, card.title)}
              >
                <Text style={styles.actionBtnText}>{act.label}</Text>
              </TouchableOpacity>
            ))
          : null}
        {onToggleExpand ? (
          <TouchableOpacity
            style={styles.expandBtn}
            onPress={() => onToggleExpand(card.pluginId)}
          >
            <Text style={styles.expandBtnText}>{expanded ? '收起任务' : '查看任务/排期'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {expanded && children ? <View style={styles.expandedWrap}>{children}</View> : null}
    </View>
  );
}

function makeStyles(theme: LoopTheme) {
  return StyleSheet.create({
    card: {
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.line2,
      borderRadius: 12,
      padding: 14,
      marginBottom: 12,
      gap: 10,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
    },
    title: {
      flex: 1,
      fontSize: 16,
      fontWeight: '700',
      color: theme.ink,
    },
    badge: {
      fontSize: 11,
      color: theme.ink3,
      backgroundColor: theme.surface3,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      overflow: 'hidden',
    },
    metricRow: {
      flexDirection: 'row',
      gap: 8,
    },
    metricBox: {
      flex: 1,
      backgroundColor: theme.surface2,
      borderWidth: 1,
      borderColor: theme.line,
      borderRadius: 8,
      paddingVertical: 8,
      paddingHorizontal: 6,
      alignItems: 'center',
    },
    metricVal: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.ink,
    },
    metricLabel: {
      fontSize: 11,
      color: theme.ink3,
      marginTop: 2,
    },
    listSection: {
      gap: 6,
    },
    blockTitle: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.ink3,
    },
    listItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 4,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.line2,
      gap: 8,
    },
    itemTitle: {
      flex: 1,
      fontSize: 13,
      color: theme.ink,
    },
    mutedText: {
      fontSize: 12.5,
      color: theme.ink3,
    },
    actionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 2,
    },
    actionBtn: {
      backgroundColor: theme.accent,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 8,
    },
    actionBtnText: {
      color: theme.accentInk,
      fontSize: 12.5,
      fontWeight: '600',
    },
    expandBtn: {
      backgroundColor: theme.surface3,
      borderWidth: 1,
      borderColor: theme.line2,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 8,
    },
    expandBtnText: {
      color: theme.ink,
      fontSize: 12,
      fontWeight: '600',
    },
    expandedWrap: {
      marginTop: 4,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.line2,
      gap: 8,
    },
  });
}
