import { Select } from '@base-ui/react/select';
import * as stylex from '@stylexjs/stylex';
import { controlStyles } from '../control.styles';
import { Icon } from '../Icon/Icon';
import { styles } from './community-switcher.styles';

/** Selecting only changes which community is shown; it never grants access to anything. */
export function CommunitySwitcher({
  label,
  communities,
  value,
  onSelect,
  compact = false
}: {
  label: string;
  communities: readonly { id: string; name: string }[];
  value: string | null;
  onSelect: (communityId: string) => void;
  /** Tightens on narrow screens, for a switcher that shares its row with header controls. */
  compact?: boolean;
}) {
  const items = communities.map((community) => ({ value: community.id, label: community.name }));
  const selected = items.find((item) => item.value === value);
  const initial = selected ? (Array.from(selected.label.trim())[0] ?? '').toUpperCase() : '';
  return (
    <Select.Root
      items={items}
      value={value}
      onValueChange={(next) => {
        if (typeof next === 'string' && next !== value) onSelect(next);
      }}
    >
      <div {...stylex.props(styles.root)}>
        <Select.Label {...stylex.props(styles.label)}>{label}</Select.Label>
        <Select.Trigger
          {...stylex.props(
            styles.trigger,
            compact && styles.compactTrigger,
            controlStyles.focusRing
          )}
        >
          <span
            aria-hidden="true"
            {...stylex.props(styles.initial, compact && styles.compactInitial)}
          >
            {initial}
          </span>
          <span {...stylex.props(styles.name)}>
            <Select.Value placeholder={label} />
          </span>
          <Select.Icon aria-hidden="true" {...stylex.props(styles.caret)}>
            <Icon name="chevron-down" />
          </Select.Icon>
        </Select.Trigger>
      </div>
      <Select.Portal>
        <Select.Positioner sideOffset={4} {...stylex.props(styles.positioner)}>
          <Select.Popup {...stylex.props(styles.popup)}>
            <Select.List>
              {items.map((item) => (
                <Select.Item
                  key={item.value}
                  value={item.value}
                  {...stylex.props(styles.item, controlStyles.focusRing)}
                >
                  <Select.ItemText>{item.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
