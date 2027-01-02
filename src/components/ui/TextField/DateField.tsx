import { Icon } from '../Icon/Icon';
import { TextField, type TextFieldProps } from './TextField';
import { styles } from './date-field.styles';

type DateFieldProps = Omit<TextFieldProps, 'type' | 'trailingIcon' | 'trailingAction'>;

/**
 * The Text input field (frame fCuqO) over a native date input, with the frames' calendar glyph; a
 * locked date shows a padlock instead. The platform picker stays: its own button is invisible
 * under the glyph.
 */
export function DateField({ locked = false, xstyle, ...props }: DateFieldProps) {
  return (
    <TextField
      {...props}
      type="date"
      locked={locked}
      trailingIcon={<Icon name={locked ? 'lock' : 'calendar'} />}
      xstyle={[styles.input, xstyle]}
    />
  );
}
