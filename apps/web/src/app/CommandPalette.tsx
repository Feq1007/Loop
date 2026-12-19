import {
  useEffect,
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Moon, Search, Sun } from 'lucide-react';
import { Dialog } from '../design-system';
import { HUB_ROUTE_META, HUB_ROUTES, type HubRoute } from './routes';
import { HUB_ROUTE_ICONS } from './hub-icons';
import { useUiStore } from '../stores/ui-store';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  run: () => void;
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

  const commands = useMemo<CommandItem[]>(() => {
    const navigation = HUB_ROUTES.map<CommandItem>((route: HubRoute) => {
      const meta = HUB_ROUTE_META[route];
      const Icon = HUB_ROUTE_ICONS[route];
      return {
        id: `route-${route}`,
        title: meta.index ? `${meta.index} ${meta.label}` : meta.label,
        subtitle: meta.description,
        icon: <Icon size={15} aria-hidden="true" />,
        run: () => navigateHub(route),
      };
    });
    return [
      ...navigation,
      {
        id: 'toggle-theme',
        title: theme === 'light' ? '切换到夜间工作室' : '切换到纸感浅色',
        subtitle: '切换明暗主题',
        icon:
          theme === 'light' ? (
            <Moon size={15} aria-hidden="true" />
          ) : (
            <Sun size={15} aria-hidden="true" />
          ),
        run: cycleTheme,
      },
    ];
  }, [navigateHub, cycleTheme, theme]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return commands;
    return commands.filter((command) =>
      `${command.title} ${command.subtitle}`.toLowerCase().includes(keyword)
    );
  }, [commands, query]);

  useEffect(() => {
    if (activeIndex >= filtered.length) setActiveIndex(0);
  }, [activeIndex, filtered.length]);

  const runActive = () => {
    const command = filtered[activeIndex];
    if (!command) return;
    command.run();
    onClose();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filtered.length > 0) setActiveIndex((index) => (index + 1) % filtered.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((index) => (index - 1 + filtered.length) % filtered.length);
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runActive();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="命令面板"
      description="跳转主控台模块或执行快速动作。全库数据搜索将在下一次迭代接入。"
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
            placeholder="输入页面名称或动作…"
            aria-label="筛选命令"
            aria-controls={listId}
            aria-activedescendant={
              filtered[activeIndex] ? `${listId}-${filtered[activeIndex].id}` : undefined
            }
            data-autofocus
          />
          <kbd className="loop-kbd">Esc</kbd>
        </label>

        <div className="loop-command__list" id={listId} role="listbox" aria-label="命令列表">
          {filtered.length === 0 ? (
            <p className="loop-command__empty">没有匹配的命令。</p>
          ) : (
            filtered.map((command, index) => (
              <button
                key={command.id}
                id={`${listId}-${command.id}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className={`loop-command__item ${index === activeIndex ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => {
                  command.run();
                  onClose();
                }}
              >
                <span className="loop-command__icon">{command.icon}</span>
                <span className="loop-command__copy">
                  <strong>{command.title}</strong>
                  <small>{command.subtitle}</small>
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </Dialog>
  );
}
