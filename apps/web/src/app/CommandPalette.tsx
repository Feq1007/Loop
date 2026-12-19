import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  Brain,
  ListTodo,
  MessageSquare,
  Moon,
  Search,
  Sun,
  Target,
} from 'lucide-react';
import { Dialog, Skeleton } from '../design-system';
import { HUB_ROUTE_META, HUB_ROUTES, type HubRoute } from './routes';
import { HUB_ROUTE_ICONS } from './hub-icons';
import {
  SEARCH_MIN_LENGTH,
  SEARCH_SOURCE_LABELS,
  SEARCH_SOURCE_ORDER,
  searchGlobal,
  type SearchSource,
} from './search';
import { useDebouncedValue } from './useDebouncedValue';
import { errorMessage } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface PaletteAction {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  onSelect: () => void;
}

function sourceIcon(source: SearchSource): ReactNode {
  if (source === 'goal') return <Target size={15} aria-hidden="true" />;
  if (source === 'memory') return <Brain size={15} aria-hidden="true" />;
  if (source === 'session') return <MessageSquare size={15} aria-hidden="true" />;
  if (source === 'knowledge') return <BookOpen size={15} aria-hidden="true" />;
  return <ListTodo size={15} aria-hidden="true" />;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const cycleTheme = useUiStore((state) => state.cycleTheme);
  const theme = useUiStore((state) => state.theme);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
  }, [open]);

  const navigationActions = useMemo<PaletteAction[]>(() => {
    const navigation = HUB_ROUTES.map<PaletteAction>((route: HubRoute) => {
      const meta = HUB_ROUTE_META[route];
      const Icon = HUB_ROUTE_ICONS[route];
      return {
        id: `nav-${route}`,
        group: '跳转与动作',
        title: meta.index ? `${meta.index} ${meta.label}` : meta.label,
        subtitle: meta.description,
        icon: <Icon size={15} aria-hidden="true" />,
        onSelect: () => navigateHub(route),
      };
    });
    navigation.push({
      id: 'toggle-theme',
      group: '跳转与动作',
      title: theme === 'light' ? '切换到夜间工作室' : '切换到纸感浅色',
      subtitle: '切换明暗主题',
      icon:
        theme === 'light' ? (
          <Moon size={15} aria-hidden="true" />
        ) : (
          <Sun size={15} aria-hidden="true" />
        ),
      onSelect: cycleTheme,
    });
    return navigation;
  }, [navigateHub, cycleTheme, theme]);

  const trimmedQuery = query.trim();
  const keyword = trimmedQuery.toLocaleLowerCase();
  const debouncedQuery = useDebouncedValue(trimmedQuery, 200);
  const searchEnabled = open && debouncedQuery.length >= SEARCH_MIN_LENGTH;
  const searchQuery = useQuery({
    queryKey: ['global-search', debouncedQuery],
    queryFn: () => searchGlobal(debouncedQuery),
    enabled: searchEnabled,
    staleTime: 10_000,
  });

  const navigationMatches = useMemo(() => {
    if (!keyword) return navigationActions;
    return navigationActions.filter((action) =>
      `${action.title} ${action.subtitle}`.toLocaleLowerCase().includes(keyword)
    );
  }, [keyword, navigationActions]);

  const searchActions = useMemo<PaletteAction[]>(() => {
    if (!searchQuery.data) return [];
    const actions: PaletteAction[] = [];
    for (const source of SEARCH_SOURCE_ORDER) {
      for (const result of searchQuery.data.results.filter((item) => item.source === source)) {
        actions.push({
          id: `search-${source}-${result.id}`,
          group: `全库搜索 · ${SEARCH_SOURCE_LABELS[source]}`,
          title: result.title,
          subtitle: result.subtitle,
          icon: sourceIcon(source),
          onSelect: () => navigateHub(result.route),
        });
      }
    }
    return actions;
  }, [navigateHub, searchQuery.data]);

  const actions = useMemo(
    () => [...navigationMatches, ...searchActions],
    [navigationMatches, searchActions]
  );

  const searchTooShort = trimmedQuery.length > 0 && trimmedQuery.length < SEARCH_MIN_LENGTH;
  const searchLoading =
    trimmedQuery.length >= SEARCH_MIN_LENGTH &&
    (debouncedQuery.length < SEARCH_MIN_LENGTH || searchQuery.isPending);

  useEffect(() => {
    if (activeIndex >= actions.length) setActiveIndex(0);
  }, [activeIndex, actions.length]);

  const runActive = () => {
    const action = actions[activeIndex];
    if (!action) return;
    action.onSelect();
    onClose();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (actions.length > 0) setActiveIndex((index) => (index + 1) % actions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (actions.length > 0) {
        setActiveIndex((index) => (index - 1 + actions.length) % actions.length);
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runActive();
    }
  };

  const searchFailures = searchQuery.data?.errors ?? [];
  const hasSearchFailure = searchQuery.isError || searchFailures.length > 0;
  const noActions = actions.length === 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="搜索与跳转"
      description="跳转主控台模块，或搜索真实任务、目标、记忆、会话与知识库。"
      size="md"
    >
      <div className="loop-command">
        <label className="loop-command__field">
          <Search size={16} aria-hidden="true" />
          <input
            className="loop-command__input"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="搜索任务、目标、记忆、会话、知识库…"
            aria-label="搜索与筛选命令"
            aria-controls={listId}
            aria-activedescendant={
              actions[activeIndex] ? `${listId}-${actions[activeIndex].id}` : undefined
            }
            data-autofocus
          />
          <kbd className="loop-kbd">Esc</kbd>
        </label>

        <div className="loop-command__list" id={listId} role="listbox" aria-label="搜索结果与命令">
          {actions.map((action, index) => {
            const previousAction = actions[index - 1];
            const showGroup = previousAction?.group !== action.group;
            return (
              <Fragment key={action.id}>
                {showGroup ? (
                  <div className="loop-command__group" role="presentation">
                    {action.group}
                  </div>
                ) : null}
                <button
                  id={`${listId}-${action.id}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  className={`loop-command__item ${index === activeIndex ? 'is-active' : ''}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => {
                    action.onSelect();
                    onClose();
                  }}
                >
                  <span className="loop-command__icon">{action.icon}</span>
                  <span className="loop-command__copy">
                    <strong>{action.title}</strong>
                    <small>{action.subtitle}</small>
                  </span>
                </button>
              </Fragment>
            );
          })}

          {noActions && !searchLoading && !hasSearchFailure ? (
            <p className="loop-command__empty">
              {searchTooShort
                ? '输入至少 2 个字符开始全库搜索。'
                : '没有匹配的命令或结果。'}
            </p>
          ) : null}

          {searchTooShort && actions.length > 0 ? (
            <div className="loop-command__status">
              <span>输入至少 2 个字符开始全库搜索。</span>
            </div>
          ) : null}

          {searchLoading ? (
            <div className="loop-command__status" aria-live="polite">
              <Skeleton width="72%" height={12} />
              <span>正在搜索真实数据…</span>
            </div>
          ) : null}

          {searchFailures.map((failure) => (
            <p key={failure.source} className="loop-command__error" role="alert">
              {SEARCH_SOURCE_LABELS[failure.source]}搜索失败：{failure.message}
            </p>
          ))}
          {searchQuery.isError ? (
            <p className="loop-command__error" role="alert">
              全库搜索失败：{errorMessage(searchQuery.error)}
            </p>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
