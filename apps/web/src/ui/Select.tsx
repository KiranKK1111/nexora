'use client';

import { Select as Primitive } from 'radix-ui';
import { CheckIcon, ChevronDown } from '@/features/shell/icons';

export interface SelectOption {
  value: string;
  label: string;
}

/**
 * The app's dropdown. Radix supplies the behaviour — arrow keys, type-ahead,
 * Escape, focus return, staying inside the window — and the control kit
 * supplies the look, so it matches every other control in both themes.
 */
export function Select({ value, options, onChange, label, disabled }: { value: string; options: SelectOption[]; onChange: (value: string) => void; label: string; disabled?: boolean }) {
  return (
    <div className="select">
      <Primitive.Root value={value} onValueChange={onChange} disabled={disabled}>
        <Primitive.Trigger className="select-button" aria-label={label}>
          <Primitive.Value />
          <Primitive.Icon className="select-chevron">
            <ChevronDown size={15} />
          </Primitive.Icon>
        </Primitive.Trigger>
        <Primitive.Portal>
          <Primitive.Content className="select-list" position="popper" sideOffset={6} align="end" collisionPadding={8}>
            <Primitive.Viewport>
              {options.map((o) => (
                <Primitive.Item key={o.value} value={o.value} className="select-option">
                  <Primitive.ItemText>{o.label}</Primitive.ItemText>
                  <Primitive.ItemIndicator>
                    <CheckIcon size={15} />
                  </Primitive.ItemIndicator>
                </Primitive.Item>
              ))}
            </Primitive.Viewport>
          </Primitive.Content>
        </Primitive.Portal>
      </Primitive.Root>
    </div>
  );
}
