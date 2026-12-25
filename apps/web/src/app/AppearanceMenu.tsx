import { Layers, MessageCircle, MousePointer2, SlidersHorizontal, Sparkles } from 'lucide-react';
import {
  DropdownMenu,
  MOTION_TIER_LABELS,
  MOTION_TIERS,
  SegmentedControl,
  type MotionTier,
} from '../design-system';
import { useUiStore } from '../stores/ui-store';

export function AppearanceMenu() {
  const motion = useUiStore((state) => state.motion);
  const effects = useUiStore((state) => state.motionEffects);
  const setMotion = useUiStore((state) => state.setMotion);
  const setMotionEffect = useUiStore((state) => state.setMotionEffect);
  const navigateHub = useUiStore((state) => state.navigateHub);

  const segments: MotionTier[] = [...MOTION_TIERS];

  return (
    <DropdownMenu
      label="动效设置"
      triggerLabel="动效设置"
      align="end"
      triggerClassName="loop-icon-btn"
      menuClassName="loop-menu--appearance"
      trigger={<SlidersHorizontal size={17} aria-hidden="true" />}
      content={
        <div className="loop-appearance">
          <span className="loop-appearance__label">动效强度</span>
          <SegmentedControl
            ariaLabel="动效强度"
            value={motion}
            onChange={setMotion}
            options={segments.map((tier) => [tier, MOTION_TIER_LABELS[tier]] as [MotionTier, string])}
          />
          <div className="loop-divider" />
          <button
            type="button"
            className="loop-switch-row"
            role="switch"
            aria-checked={effects.cursor}
            onClick={() => setMotionEffect('cursor', !effects.cursor)}
          >
            <span>
              <MousePointer2 size={15} aria-hidden="true" />
              自定义光标
            </span>
            <span className="loop-switch" aria-hidden="true">
              <span className="loop-switch__thumb" />
            </span>
          </button>
          <button
            type="button"
            className="loop-switch-row"
            role="switch"
            aria-checked={effects.pointerBackground}
            onClick={() => setMotionEffect('pointerBackground', !effects.pointerBackground)}
          >
            <span>
              <Layers size={15} aria-hidden="true" />
              指针响应背景
            </span>
            <span className="loop-switch" aria-hidden="true">
              <span className="loop-switch__thumb" />
            </span>
          </button>
          <button
            type="button"
            className="loop-switch-row"
            role="switch"
            aria-checked={effects.trail}
            onClick={() => setMotionEffect('trail', !effects.trail)}
          >
            <span>
              <MousePointer2 size={15} aria-hidden="true" />
              光标拖尾
            </span>
            <span className="loop-switch" aria-hidden="true">
              <span className="loop-switch__thumb" />
            </span>
          </button>
          <button
            type="button"
            className="loop-switch-row"
            role="switch"
            aria-checked={effects.danmaku}
            onClick={() => setMotionEffect('danmaku', !effects.danmaku)}
          >
            <span>
              <MessageCircle size={15} aria-hidden="true" />
              闪念流星弹幕
            </span>
            <span className="loop-switch" aria-hidden="true">
              <span className="loop-switch__thumb" />
            </span>
          </button>
          <div className="loop-divider" />
          <button
            type="button"
            className="loop-btn loop-btn--ghost loop-btn--sm"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => navigateHub('motion')}
          >
            <Sparkles size={14} aria-hidden="true" />
            动效图谱（设计规范）
          </button>
          <p className="loop-appearance__note">
            系统开启「减少动态效果」时，默认切换到关闭。自定义光标在精细指针设备上跟随鼠标，关闭动效档或关闭该开关时恢复系统光标。
          </p>
        </div>
      }
    />
  );
}
