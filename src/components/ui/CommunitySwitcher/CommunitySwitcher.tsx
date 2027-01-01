import { Select } from '@base-ui/react/select';
import * as stylex from '@stylexjs/stylex';
import { controlStyles } from '../control.styles';
import { Icon } from '../Icon/Icon';
import { styles } from './community-switcher.styles';

// Base UI reads a null value as "nothing selected", so the "all" item needs a value of its own.
const ALL = 'all';

type CommunitySwitcherProps = {
  label: string;
  communities: readonly { id: string; name: string }[];
  value: string | null;
  /** Tightens on narrow screens, for a switcher that shares its row with header controls. */
  compact?: boolean;
  /** `heading` is the page title of `TabPageHead`: a large tile and name without the pill. */
  look?: 'pill' | 'heading';
} & (
  | { allItem?: undefined; onSelect: (communityId: string) => void }
  | {
      /** Offers every community at once; a `value` of null means it is selected. */
      allItem: { label: string };
      onSelect: (communityId: string | null) => void;
    }
);

const initialOf = (name: string) => (Array.from(name.trim())[0] ?? '').toUpperCase();

/** The `heading` look without anything to choose: the same tile and name as plain text. */
export function CommunityHeading({ name }: { name: string }) {
  return (
    <span {...stylex.props(styles.headingContent)}>
      <span aria-hidden="true" {...stylex.props(styles.initial, styles.headingInitial)}>
        {initialOf(name)}
      </span>
      <span {...stylex.props(styles.name)}>{name}</span>
    </span>
  );
}

/** Selecting only changes which community is shown; it never grants access to anything. */
export function CommunitySwitcher(props: CommunitySwitcherProps) {
  const { label, communities, compact = false, look = 'pill', allItem } = props;
  const heading = look === 'heading';
  // Inside an `h1` only phrasing content is allowed.
  const wrapper = heading ? { render: <span /> } : {};
  const value = allItem && props.value === null ? ALL : props.value;
  const items = [
    ...(allItem ? [{ value: ALL, label: allItem.label }] : []),
    ...communities.map((community) => ({ value: community.id, label: community.name }))
  ];
  const selected = items.find((item) => item.value === value);
  const initial = selected ? initialOf(selected.label) : '';
  const Root = heading ? 'span' : 'div';
  return (
    <Select.Root
      items={items}
      value={value}
      onValueChange={(next) => {
        if (typeof next !== 'string' || next === value) return;
        if (props.allItem) props.onSelect(next === ALL ? null : next);
        else props.onSelect(next);
      }}
    >
      <Root {...stylex.props(styles.root)}>
        <Select.Label {...wrapper} {...stylex.props(styles.label)}>
          {label}
        </Select.Label>
        <Select.Trigger
          {...stylex.props(
            styles.trigger,
            compact && styles.compactTrigger,
            heading && styles.headingTrigger,
            controlStyles.focusRing
          )}
        >
          <span
            aria-hidden="true"
            {...stylex.props(
              styles.initial,
              compact && styles.compactInitial,
              heading && styles.headingInitial
            )}
          >
            {allItem && value === ALL ? (
              <span {...stylex.props(styles.allIcon)}>
                <Icon name="users" />
              </span>
            ) : (
              initial
            )}
          </span>
          <span {...stylex.props(heading ? styles.headingName : styles.nameSlot)}>
            <span {...stylex.props(styles.name)}>
              <Select.Value placeholder={label} />
            </span>
            <Select.Icon
              aria-hidden="true"
              {...stylex.props(styles.caret, heading && styles.headingCaret)}
            >
              <Icon name="chevron-down" />
            </Select.Icon>
          </span>
        </Select.Trigger>
      </Root>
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
