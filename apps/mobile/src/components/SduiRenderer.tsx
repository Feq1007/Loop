import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Colors } from '../theme';
import type { SduiHubCard, SduiBlock } from '../types/api';

interface Props {
  card: SduiHubCard;
  onQuickAction?: (route: string, pluginId: string) => void;
}

export function SduiCardView({ card, onQuickAction }: Props) {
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
      (block.type === 'TaskList' || block.type === 'RecordList' || block.type === 'SourceList') &&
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

      {Array.isArray(card.quickActions) && card.quickActions.length > 0 ? (
        <View style={styles.actionsRow}>
          {card.quickActions.map((act) => (
            <TouchableOpacity
              key={act.id}
              style={styles.actionBtn}
              onPress={() => onQuickAction?.(act.route, card.pluginId)}
            >
              <Text style={styles.actionBtnText}>{act.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.ink,
  },
  badge: {
    fontSize: 11,
    color: Colors.muted,
    backgroundColor: Colors.surfaceWarm,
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
    backgroundColor: Colors.surfaceWarm,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  metricVal: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.ink,
  },
  metricLabel: {
    fontSize: 11,
    color: Colors.muted,
    marginTop: 2,
  },
  listSection: {
    gap: 6,
  },
  blockTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.muted,
  },
  listItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    gap: 8,
  },
  itemTitle: {
    flex: 1,
    fontSize: 13,
    color: Colors.ink,
  },
  mutedText: {
    fontSize: 12.5,
    color: Colors.muted,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  actionBtn: {
    backgroundColor: Colors.cobalt,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  actionBtnText: {
    color: Colors.white,
    fontSize: 12.5,
    fontWeight: '600',
  },
});
