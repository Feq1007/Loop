import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
} from 'react';

export interface AutoGrowTextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows'> {
  value: string;
  onSubmit?: () => void;
  minHeight?: number;
  maxHeight?: number;
}

/**
 * 自适应多行输入框：
 * - Enter 直接触发发送（忽略 IME 组合态）
 * - Shift + Enter 插入换行
 * - 内容增多时自动按 scrollHeight 撑高，超过 maxHeight 后内部滚动
 */
export const AutoGrowTextarea = forwardRef<HTMLTextAreaElement, AutoGrowTextareaProps>(
  function AutoGrowTextarea(
    {
      value,
      onSubmit,
      onKeyDown,
      minHeight = 26,
      maxHeight = 180,
      style,
      ...rest
    },
    ref
  ) {
    const innerRef = useRef<HTMLTextAreaElement>(null);
    useImperativeHandle(ref, () => innerRef.current as HTMLTextAreaElement);

    useLayoutEffect(() => {
      const el = innerRef.current;
      if (!el) return;
      el.style.height = 'auto';
      const next = Math.min(Math.max(el.scrollHeight, minHeight), maxHeight);
      el.style.height = `${next}px`;
      el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
    }, [value, minHeight, maxHeight]);

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (
        event.key === 'Enter' &&
        !event.shiftKey &&
        !event.nativeEvent.isComposing &&
        event.keyCode !== 229
      ) {
        if (onSubmit) {
          event.preventDefault();
          onSubmit();
          return;
        }
      }
      onKeyDown?.(event);
    };

    return (
      <textarea
        ref={innerRef}
        rows={1}
        value={value}
        onKeyDown={handleKeyDown}
        style={{
          minHeight,
          maxHeight,
          resize: 'none',
          ...style,
        }}
        {...rest}
      />
    );
  }
);
